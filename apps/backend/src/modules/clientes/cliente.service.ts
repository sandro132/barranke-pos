import { Prisma } from "@prisma/client";
import { prisma } from "../../lib/prisma";
import { AppError } from "../../middlewares/errorHandler";
import { TipoMovimientoCuentaCliente } from "@barranke/shared";
import {
  ActualizarClienteInput,
  CrearClienteInput,
  RegistrarAbonoInput,
} from "./cliente.schema";

/**
 * El "fiado" ahora sí está conectado al flujo real: cerrar una mesa con
 * método FIADO genera un CARGO aquí (ver cuenta.service.ts). Este módulo
 * expone el saldo resultante y permite registrar abonos para saldarlo.
 * El resto (nombre, teléfono, cumpleaños) sigue siendo CRUD simple.
 */
export async function listarClientes() {
  // Los archivados (con historial, "eliminados") no aparecen en la lista.
  const clientes = await prisma.cliente.findMany({
    where: { activo: true },
    orderBy: { nombre: "asc" },
  });
  const movimientos = await prisma.movimientoCuentaCliente.findMany();

  const saldos = new Map<string, number>();
  for (const m of movimientos) {
    const actual = saldos.get(m.clienteId) ?? 0;
    const signo = m.tipo === TipoMovimientoCuentaCliente.CARGO ? 1 : -1;
    saldos.set(m.clienteId, actual + signo * Number(m.monto));
  }

  return clientes.map((c) => ({ ...c, saldo: saldos.get(c.id) ?? 0 }));
}

export async function obtenerCliente(id: string) {
  const cliente = await prisma.cliente.findUnique({ where: { id } });
  if (!cliente) {
    throw new AppError("Cliente no encontrado", 404);
  }
  return cliente;
}

export async function crearCliente(data: CrearClienteInput) {
  try {
    return await prisma.cliente.create({
      data: {
        nombre: data.nombre,
        // Un teléfono vacío se guarda como "sin teléfono" (null): el teléfono es único.
        telefono: data.telefono?.trim() || undefined,
        cumpleanos: data.cumpleanos ? new Date(`${data.cumpleanos}T00:00:00`) : undefined,
      },
    });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      throw new AppError("Ya existe un cliente con ese teléfono", 409);
    }
    throw error;
  }
}

export async function actualizarCliente(id: string, data: ActualizarClienteInput) {
  await obtenerCliente(id);
  return prisma.cliente.update({
    where: { id },
    data: {
      nombre: data.nombre,
      telefono: data.telefono,
      cumpleanos: data.cumpleanos ? new Date(`${data.cumpleanos}T00:00:00`) : undefined,
    },
  });
}

/**
 * Elimina un cliente. Reglas:
 *  - Si todavía debe plata (o tiene saldo a favor) NO se puede: primero hay
 *    que saldar la cuenta con un abono.
 *  - Si nunca tuvo ventas ni movimientos, se borra de verdad.
 *  - Si ya tiene historial (ventas, fiados pagados), se archiva: deja de
 *    aparecer en las listas pero sus ventas y tickets viejos siguen intactos.
 */
export async function eliminarCliente(id: string) {
  await obtenerCliente(id);

  const { saldo } = await obtenerCuenta(id);
  if (saldo !== 0) {
    throw new AppError(
      saldo > 0
        ? "No se puede eliminar: este cliente todavía debe plata. Registra el abono para saldar su cuenta primero."
        : "No se puede eliminar: este cliente tiene saldo a favor. Ajusta su cuenta primero.",
      400
    );
  }

  const [ventas, movimientos] = await Promise.all([
    prisma.venta.count({ where: { clienteId: id } }),
    prisma.movimientoCuentaCliente.count({ where: { clienteId: id } }),
  ]);

  if (ventas + movimientos > 0) {
    await prisma.cliente.update({ where: { id }, data: { activo: false } });
    return { accion: "archivado" as const };
  }

  await prisma.cliente.delete({ where: { id } });
  return { accion: "eliminado" as const };
}

/**
 * Saldo actual = suma de CARGO - suma de ABONO. Nunca se guarda como un
 * número aparte: siempre se calcula del historial, para que jamás se
 * desincronice de la realidad.
 */
export async function obtenerCuenta(clienteId: string) {
  await obtenerCliente(clienteId);

  const movimientos = await prisma.movimientoCuentaCliente.findMany({
    where: { clienteId },
    orderBy: { fecha: "desc" },
  });

  const saldo = movimientos.reduce((total, m) => {
    const signo = m.tipo === TipoMovimientoCuentaCliente.CARGO ? 1 : -1;
    return total + signo * Number(m.monto);
  }, 0);

  return { saldo, movimientos };
}

/**
 * Registra un pago del cliente para bajar su deuda. Si hay una caja abierta,
 * también entra como ingreso real a la caja del día (el dinero sí llega
 * físicamente en el momento del abono, a diferencia del cargo original).
 */
export async function registrarAbono(clienteId: string, usuarioId: string, data: RegistrarAbonoInput) {
  const cliente = await obtenerCliente(clienteId);

  return prisma.$transaction(async (tx) => {
    await tx.movimientoCuentaCliente.create({
      data: {
        clienteId,
        tipo: TipoMovimientoCuentaCliente.ABONO,
        monto: data.monto,
        descripcion: data.descripcion ?? `Abono de ${cliente.nombre}`,
      },
    });

    const cajaAbierta = await tx.caja.findFirst({ where: { abierta: true } });
    if (cajaAbierta) {
      await tx.movimientoCaja.create({
        data: {
          cajaId: cajaAbierta.id,
          tipo: "INGRESO",
          monto: data.monto,
          metodoPago: data.metodoPago,
          descripcion: `Abono de ${cliente.nombre} (${data.metodoPago})`,
          usuarioId,
        },
      });
    }

    return obtenerCuenta(clienteId);
  });
}
