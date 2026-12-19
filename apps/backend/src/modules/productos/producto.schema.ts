import { z } from "zod";

const opcionSchema = z.object({
  nombre: z.string().trim().min(1, "La opción necesita un nombre").max(40, "Nombre muy largo"),
  recargo: z.number().nonnegative("El recargo no puede ser negativo").default(0),
});

export const crearProductoSchema = z.object({
  nombre: z.string().min(1, "El nombre es requerido"),
  categoriaId: z.string().min(1, "La categoría es requerida"),
  precio: z.number().positive("El precio debe ser mayor a 0"),
  costo: z.number().nonnegative("El costo no puede ser negativo"),
  // stock inicial (solo cuenta si el producto controla stock). Opcional.
  stock: z.number().nonnegative().default(0),
  stockMinimo: z.number().nonnegative().default(0),
  unidad: z.string().min(1, "La unidad es requerida"),
  imagenUrl: z.string().url().optional().nullable(),
  // false = no se cuenta el stock de este producto (comidas, cócteles...)
  controlaStock: z.boolean().default(true),
  // Opciones/variantes que se eligen al pedir (ej. "Michelada" +1000). Todas
  // descuentan del mismo stock del producto. "Normal" siempre existe, no se crea.
  opciones: z
    .array(opcionSchema)
    .default([])
    .refine(
      (ops) =>
        new Set(ops.map((o) => o.nombre.toLowerCase())).size === ops.length &&
        !ops.some((o) => o.nombre.toLowerCase() === "normal"),
      { message: 'Las opciones no pueden repetirse ni llamarse "Normal" (esa es la opción base)' }
    ),
});

export const actualizarProductoSchema = crearProductoSchema.partial().extend({
  activo: z.boolean().optional(),
});

export const listarProductosQuerySchema = z.object({
  categoriaId: z.string().optional(),
  activo: z
    .enum(["true", "false"])
    .optional()
    .transform((v) => (v === undefined ? undefined : v === "true")),
  busqueda: z.string().optional(),
});

export type CrearProductoInput = z.infer<typeof crearProductoSchema>;
export type ActualizarProductoInput = z.infer<typeof actualizarProductoSchema>;
