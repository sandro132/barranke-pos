import { z } from "zod";

export const registrarConsumoInternoSchema = z.object({
  productoId: z.string().min(1, "El producto es requerido"),
  cantidad: z.number().positive("La cantidad debe ser mayor a 0"),
  motivo: z.string().optional(),
});

export const listarConsumoInternoQuerySchema = z.object({
  desde: z.string().optional(),
  hasta: z.string().optional(),
});

export type RegistrarConsumoInternoInput = z.infer<typeof registrarConsumoInternoSchema>;
