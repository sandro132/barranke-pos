/**
 * Reinicio de fin de año (31 de diciembre).
 *
 * BORRA el movimiento del año: ventas, pedidos, cuentas, caja, gastos,
 * compras, movimientos de inventario e historial de fiado.
 *
 * CONSERVA: usuarios, categorías, productos (con sus opciones y su stock actual),
 * promociones, espacios (mesas/barras), proveedores y clientes.
 *
 * DEUDAS DE FIADO: cada cliente que deba plata queda con un único movimiento
 * "Saldo inicial <año>" por el monto que debía, así su deuda sigue viva.
 *
 * ANTES de borrar nada, guarda un respaldo completo en la carpeta `backups/`
 * (JSON + Excel). Si el respaldo falla, no borra nada.
 *
 * Uso (desde apps/backend):   npm run reset:anual
 *   --forzar   continúa aunque haya caja o cuentas abiertas (las borra también)
 */
import fs from "fs";
import path from "path";
import readline from "readline";
import ExcelJS from "exceljs";
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();
const FORZAR = process.argv.includes("--forzar");

function preguntar(pregunta: string): Promise<string> {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  return new Promise((resolve) =>
    rl.question(pregunta, (r) => {
      rl.close();
      resolve(r.trim());
    })
  );
}

// Tablas a respaldar (todas las del sistema). Cada una se lee con su delegate de Prisma.
const TABLAS: { nombre: string; leer: () => Promise<any[]> }[] = [
  { nombre: "Usuario", leer: () => prisma.usuario.findMany({ select: { id: true, nombre: true, email: true, rol: true } }) },
  { nombre: "Espacio", leer: () => prisma.espacio.findMany() },
  { nombre: "Cuenta", leer: () => prisma.cuenta.findMany() },
  { nombre: "Categoria", leer: () => prisma.categoria.findMany() },
  { nombre: "Producto", leer: () => prisma.producto.findMany() },
  { nombre: "ProductoOpcion", leer: () => prisma.productoOpcion.findMany() },
  { nombre: "MovimientoInventario", leer: () => prisma.movimientoInventario.findMany() },
  { nombre: "Pedido", leer: () => prisma.pedido.findMany() },
  { nombre: "ItemPedido", leer: () => prisma.itemPedido.findMany() },
  { nombre: "Venta", leer: () => prisma.venta.findMany() },
  { nombre: "Caja", leer: () => prisma.caja.findMany() },
  { nombre: "MovimientoCaja", leer: () => prisma.movimientoCaja.findMany() },
  { nombre: "Proveedor", leer: () => prisma.proveedor.findMany() },
  { nombre: "Compra", leer: () => prisma.compra.findMany() },
  { nombre: "ItemCompra", leer: () => prisma.itemCompra.findMany() },
  { nombre: "Promocion", leer: () => prisma.promocion.findMany() },
  { nombre: "Cliente", leer: () => prisma.cliente.findMany() },
  { nombre: "MovimientoCuentaCliente", leer: () => prisma.movimientoCuentaCliente.findMany() },
  { nombre: "Gasto", leer: () => prisma.gasto.findMany() },
];

function aCelda(v: unknown): string | number | boolean | null {
  if (v === null || v === undefined) return null;
  if (v instanceof Date) return v.toISOString();
  if (typeof v === "object") {
    // Decimal de Prisma
    const s = String((v as any).toString?.() ?? v);
    const n = Number(s);
    return Number.isFinite(n) && s.trim() !== "" ? n : s;
  }
  return v as any;
}

async function respaldar(): Promise<string> {
  const dir = path.resolve(__dirname, "..", "backups");
  fs.mkdirSync(dir, { recursive: true });
  const sello = new Date().toISOString().replace(/[:.]/g, "-");

  const datos: Record<string, any[]> = {};
  for (const t of TABLAS) datos[t.nombre] = await t.leer();

  const rutaJson = path.join(dir, `respaldo-${sello}.json`);
  fs.writeFileSync(rutaJson, JSON.stringify(datos, null, 2));

  const wb = new ExcelJS.Workbook();
  for (const [nombre, filas] of Object.entries(datos)) {
    const ws = wb.addWorksheet(nombre);
    if (filas.length === 0) continue;
    const columnas = Object.keys(filas[0]);
    ws.addRow(columnas);
    ws.getRow(1).font = { bold: true };
    for (const f of filas) ws.addRow(columnas.map((c) => aCelda(f[c])));
  }
  const rutaXlsx = path.join(dir, `respaldo-${sello}.xlsx`);
  await wb.xlsx.writeFile(rutaXlsx);

  console.log(`✔ Respaldo guardado en:\n   ${rutaJson}\n   ${rutaXlsx}`);
  return rutaJson;
}

async function main() {
  const anioNuevo = new Date().getFullYear() + (new Date().getMonth() === 11 ? 1 : 0);

  const cajasAbiertas = await prisma.caja.count({ where: { abierta: true } });
  const cuentasAbiertas = await prisma.cuenta.count({ where: { estado: "ABIERTA" } });

  console.log("⚠️  REINICIO DE FIN DE AÑO");
  console.log("");
  console.log("   Se BORRAN: ventas, pedidos, cuentas, caja, gastos, compras,");
  console.log("              movimientos de inventario e historial de fiado.");
  console.log("   Se CONSERVAN: usuarios, categorías, productos (y su stock actual),");
  console.log("                 opciones, promociones, mesas/barras, proveedores y clientes.");
  console.log(`   Las deudas de fiado pasan como "Saldo inicial ${anioNuevo}".`);
  console.log("");

  if ((cajasAbiertas > 0 || cuentasAbiertas > 0) && !FORZAR) {
    console.log(`❌ Hay ${cajasAbiertas} caja(s) abierta(s) y ${cuentasAbiertas} cuenta(s) abierta(s).`);
    console.log("   Cierra la caja y cobra o cancela las cuentas primero (o usa --forzar).");
    process.exit(1);
  }

  const respuesta = await preguntar('Escribe exactamente "REINICIAR" para confirmar: ');
  if (respuesta !== "REINICIAR") {
    console.log("Cancelado. No se borró nada.");
    return;
  }

  await respaldar();

  // Saldos de fiado ANTES de borrar el historial
  const movimientos = await prisma.movimientoCuentaCliente.findMany({
    select: { clienteId: true, tipo: true, monto: true },
  });
  const saldos = new Map<string, number>();
  for (const m of movimientos) {
    const monto = Number(m.monto);
    saldos.set(m.clienteId, (saldos.get(m.clienteId) ?? 0) + (m.tipo === "CARGO" ? monto : -monto));
  }
  const deudores = [...saldos.entries()].filter(([, s]) => s > 0);

  await prisma.$transaction(
    async (tx) => {
      await tx.movimientoCuentaCliente.deleteMany();
      await tx.itemPedido.deleteMany();
      await tx.pedido.deleteMany();
      await tx.movimientoInventario.deleteMany();
      await tx.itemCompra.deleteMany();
      await tx.compra.deleteMany();
      await tx.venta.deleteMany();
      await tx.movimientoCaja.deleteMany();
      await tx.caja.deleteMany();
      await tx.gasto.deleteMany();
      await tx.cuenta.deleteMany();

      for (const [clienteId, saldo] of deudores) {
        await tx.movimientoCuentaCliente.create({
          data: {
            clienteId,
            tipo: "CARGO",
            monto: saldo,
            descripcion: `Saldo inicial ${anioNuevo}`,
          },
        });
      }
    },
    { timeout: 60_000 }
  );

  const total = deudores.reduce((s, [, v]) => s + v, 0);
  console.log("");
  console.log("✅ Reinicio completado.");
  console.log(`   Deudas de fiado conservadas: ${deudores.length} cliente(s), total $${total.toLocaleString("es-CO")}.`);
  console.log("   Guarda la carpeta backups/ en un lugar seguro (Drive, USB).");
}

main()
  .catch((e) => {
    console.error("❌ Error:", e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
