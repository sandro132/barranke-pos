-- AlterTable
ALTER TABLE "ItemPedido" ADD COLUMN     "michelada" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "Producto" ADD COLUMN     "permiteMichelada" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "recargoMichelada" DECIMAL(65,30) NOT NULL DEFAULT 0;
