-- =====================================================================
-- Cambios de diciembre 2026:
--   1) Solo Efectivo, Transferencia y Fiado como métodos de pago
--   2) Opciones por producto (reemplaza la casilla "michelada")
--   3) Se quitan ingredientes y recetas (el inventario fino va en Excel)
--   4) Clientes archivables (activo)
-- =====================================================================

-- 1) Métodos de pago: lo que antes era Nequi/Daviplata/Bancolombia/Tarjeta/Otro
--    pasa a ser "TRANSFERENCIA".
UPDATE "Venta" SET "metodoPago" = 'TRANSFERENCIA'
  WHERE "metodoPago" IN ('TRANSFERENCIA_BANCOLOMBIA', 'NEQUI', 'DAVIPLATA', 'TARJETA', 'OTRO');
UPDATE "MovimientoCaja" SET "metodoPago" = 'TRANSFERENCIA'
  WHERE "metodoPago" IN ('TRANSFERENCIA_BANCOLOMBIA', 'NEQUI', 'DAVIPLATA', 'TARJETA', 'OTRO');

-- 2) Opciones por producto
CREATE TABLE "ProductoOpcion" (
    "id" TEXT NOT NULL,
    "productoId" TEXT NOT NULL,
    "nombre" TEXT NOT NULL,
    "recargo" DECIMAL(65,30) NOT NULL DEFAULT 0,
    "orden" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "ProductoOpcion_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "ProductoOpcion_productoId_nombre_key" ON "ProductoOpcion"("productoId", "nombre");

ALTER TABLE "ProductoOpcion" ADD CONSTRAINT "ProductoOpcion_productoId_fkey"
  FOREIGN KEY ("productoId") REFERENCES "Producto"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "ItemPedido" ADD COLUMN "opcion" TEXT;

-- Lo que ya estaba marcado como michelada se conserva como opción "Michelada".
INSERT INTO "ProductoOpcion" ("id", "productoId", "nombre", "recargo", "orden")
  SELECT 'mic_' || "id", "id", 'Michelada', "recargoMichelada", 0
  FROM "Producto" WHERE "permiteMichelada" = true;

UPDATE "ItemPedido" SET "opcion" = 'Michelada' WHERE "michelada" = true;

ALTER TABLE "ItemPedido" DROP COLUMN "michelada";
ALTER TABLE "Producto" DROP COLUMN "permiteMichelada", DROP COLUMN "recargoMichelada";

-- 3) Ingredientes y recetas
--    Los renglones de compras/movimientos que eran solo de ingredientes se
--    borran (los totales de cada compra se conservan). Descarga antes el Excel
--    de inventario si quieres guardar el detalle de los ingredientes.
DELETE FROM "ItemCompra" WHERE "productoId" IS NULL;
DELETE FROM "MovimientoInventario" WHERE "productoId" IS NULL;

ALTER TABLE "ItemCompra" DROP CONSTRAINT "ItemCompra_ingredienteId_fkey";
ALTER TABLE "MovimientoInventario" DROP CONSTRAINT "MovimientoInventario_ingredienteId_fkey";
ALTER TABLE "RecetaItem" DROP CONSTRAINT "RecetaItem_ingredienteId_fkey";
ALTER TABLE "RecetaItem" DROP CONSTRAINT "RecetaItem_productoId_fkey";

ALTER TABLE "ItemCompra" DROP COLUMN "ingredienteId";
ALTER TABLE "MovimientoInventario" DROP COLUMN "ingredienteId";

-- Los productos que vendían descontando ingredientes (tenían receta) no llevan
-- stock propio: se marcan "sin control de stock" para que sigan vendiéndose igual.
ALTER TABLE "Producto" ADD COLUMN "controlaStock" BOOLEAN NOT NULL DEFAULT true;
UPDATE "Producto" SET "controlaStock" = false
  WHERE "id" IN (SELECT DISTINCT "productoId" FROM "RecetaItem");

DROP TABLE "RecetaItem";
DROP TABLE "Ingrediente";

-- 4) Clientes archivables
ALTER TABLE "Cliente" ADD COLUMN "activo" BOOLEAN NOT NULL DEFAULT true;
