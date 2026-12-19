import { Prisma } from "@prisma/client";
import { prisma } from "../../lib/prisma";
import { AppError } from "../../middlewares/errorHandler";
import { TipoMovimientoInventario } from "@barranke/shared";

/**
 * DESCUENTO AUTOMÁTICO DE STOCK.
 *
 * Al vender `cantidad` unidades de un producto se descuenta su stock, SALVO que
 * el producto tenga "controlaStock" apagado (comidas, cócteles...): esos no
 * llevan conteo en el sistema (el inventario fino se maneja en Excel) y se
 * pueden vender siempre.
 *
 * El descuento vive en `ejecutarDescuentoVenta`, que recibe el cliente de
 * transacción (`tx`) para que Pedidos lo ejecute dentro de SU transacción: si
 * algo falla no queda un pedido a medias con el stock ya descontado.
 */
export async function descontarInventarioPorVenta(productoId: string, cantidad: number) {
  return prisma.$transaction((tx) => ejecutarDescuentoVenta(tx, productoId, cantidad));
}

export async function ejecutarDescuentoVenta(
  tx: Prisma.TransactionClient,
  productoId: string,
  cantidad: number
) {
  const producto = await tx.producto.findUnique({ where: { id: productoId } });

  if (!producto) {
    throw new AppError("Producto no encontrado", 404);
  }

  if (!producto.activo) {
    throw new AppError("El producto está inactivo, no se puede vender", 400);
  }

  if (!producto.controlaStock) {
    return {
      producto: { id: producto.id, nombre: producto.nombre },
      tipoDescuento: "sin_control" as const,
      movimientos: [],
    };
  }

  return descontarStockDirecto(tx, producto, cantidad);
}

/**
 * El espejo de ejecutarDescuentoVenta: cuando se cancela un ítem de un pedido
 * que todavía no se ha pagado (o se anula una venta), le devuelve al producto
 * el stock que se le había quitado.
 */
export async function revertirDescuentoVenta(
  tx: Prisma.TransactionClient,
  productoId: string,
  cantidad: number,
  motivo: string
) {
  const producto = await tx.producto.findUnique({ where: { id: productoId } });

  if (!producto) {
    throw new AppError("Producto no encontrado", 404);
  }

  if (!producto.controlaStock) return;

  await tx.producto.update({
    where: { id: productoId },
    data: { stock: { increment: cantidad } },
  });
  await tx.movimientoInventario.create({
    data: {
      tipo: TipoMovimientoInventario.AJUSTE,
      cantidad,
      motivo,
      productoId,
    },
  });
}

async function descontarStockDirecto(
  tx: Prisma.TransactionClient,
  producto: { id: string; nombre: string; stock: Prisma.Decimal },
  cantidadVendida: number
) {
  const disponible = Number(producto.stock);

  if (disponible < cantidadVendida) {
    throw new AppError(
      `Stock insuficiente de "${producto.nombre}". Requerido: ${cantidadVendida}, disponible: ${disponible}.`,
      400
    );
  }

  await tx.producto.update({
    where: { id: producto.id },
    data: { stock: { decrement: cantidadVendida } },
  });

  const movimiento = await tx.movimientoInventario.create({
    data: {
      tipo: TipoMovimientoInventario.VENTA,
      cantidad: cantidadVendida,
      motivo: `Venta directa de ${producto.nombre}`,
      productoId: producto.id,
    },
  });

  return {
    producto: { id: producto.id, nombre: producto.nombre },
    tipoDescuento: "stock_directo" as const,
    movimientos: [movimiento],
  };
}

export async function listarMovimientos(limite = 100) {
  return prisma.movimientoInventario.findMany({
    orderBy: { fecha: "desc" },
    take: limite,
    include: { producto: true },
  });
}
