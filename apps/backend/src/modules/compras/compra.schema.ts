import { z } from "zod";

const itemCompraInputSchema = z.object({
  productoId: z.string().min(1, "El producto es requerido"),
  cantidad: z.number().positive("La cantidad debe ser mayor a 0"),
  costoUnitario: z.number().nonnegative("El costo no puede ser negativo"),
});

export const crearCompraSchema = z.object({
  proveedorId: z.string().min(1, "El proveedor es requerido"),
  factura: z.string().optional(),
  items: z.array(itemCompraInputSchema).min(1, "La compra debe tener al menos un ítem"),
});

export const actualizarCompraSchema = z.object({
  proveedorId: z.string().min(1).optional(),
  factura: z.string().optional(),
});

export type CrearCompraInput = z.infer<typeof crearCompraSchema>;
export type ActualizarCompraInput = z.infer<typeof actualizarCompraSchema>;
