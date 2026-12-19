import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Modal } from "../../components/ui/Modal";
import { Input } from "../../components/ui/Input";
import { Button } from "../../components/ui/Button";
import { ProductoDTO } from "../../services/productoService";
import { listarCategorias } from "../../services/categoriaService";

export interface OpcionFormValues {
  nombre: string;
  recargo: string;
}

export interface ProductoFormValues {
  nombre: string;
  categoriaId: string;
  precio: string;
  costo: string;
  stock: string;
  stockMinimo: string;
  unidad: string;
  controlaStock: boolean;
  opciones: OpcionFormValues[];
}

const VALORES_VACIOS: ProductoFormValues = {
  nombre: "",
  categoriaId: "",
  precio: "",
  costo: "",
  stock: "0",
  stockMinimo: "0",
  unidad: "unidad",
  controlaStock: true,
  opciones: [],
};

export function ProductoFormModal({
  open,
  onClose,
  onSubmit,
  productoEditando,
  guardando,
  error,
}: {
  open: boolean;
  onClose: () => void;
  onSubmit: (valores: ProductoFormValues) => void;
  productoEditando: ProductoDTO | null;
  guardando: boolean;
  error: string | null;
}) {
  const [valores, setValores] = useState<ProductoFormValues>(VALORES_VACIOS);

  const categoriasQuery = useQuery({
    queryKey: ["categorias"],
    queryFn: listarCategorias,
    enabled: open,
  });

  // Cada vez que se abre el modal, precarga los datos si es edición, o limpia si es creación.
  useEffect(() => {
    if (!open) return;
    if (productoEditando) {
      setValores({
        nombre: productoEditando.nombre,
        categoriaId: productoEditando.categoriaId,
        precio: String(productoEditando.precio),
        costo: String(productoEditando.costo),
        stock: String(productoEditando.stock),
        stockMinimo: String(productoEditando.stockMinimo),
        unidad: productoEditando.unidad,
        controlaStock: productoEditando.controlaStock,
        opciones: (productoEditando.opciones ?? []).map((o) => ({
          nombre: o.nombre,
          recargo: String(o.recargo),
        })),
      });
    } else {
      setValores(VALORES_VACIOS);
    }
  }, [open, productoEditando]);

  // Si es un producto nuevo y todavía no hay categoría elegida, preselecciona
  // la primera de la lista en cuanto llega — para no dejar el select vacío.
  useEffect(() => {
    if (!productoEditando && !valores.categoriaId && categoriasQuery.data?.length) {
      setValores((prev) => ({ ...prev, categoriaId: categoriasQuery.data[0].id }));
    }
  }, [categoriasQuery.data, productoEditando, valores.categoriaId]);

  function actualizar<K extends keyof ProductoFormValues>(campo: K, valor: ProductoFormValues[K]) {
    setValores((prev) => ({ ...prev, [campo]: valor }));
  }

  function agregarOpcion() {
    setValores((prev) => ({ ...prev, opciones: [...prev.opciones, { nombre: "", recargo: "0" }] }));
  }

  function actualizarOpcion(indice: number, campo: keyof OpcionFormValues, valor: string) {
    setValores((prev) => ({
      ...prev,
      opciones: prev.opciones.map((o, i) => (i === indice ? { ...o, [campo]: valor } : o)),
    }));
  }

  function quitarOpcion(indice: number) {
    setValores((prev) => ({ ...prev, opciones: prev.opciones.filter((_, i) => i !== indice) }));
  }

  const nombresOpciones = valores.opciones.map((o) => o.nombre.trim().toLowerCase());
  const opcionesValidas =
    valores.opciones.every((o) => o.nombre.trim() !== "" && Number(o.recargo) >= 0) &&
    new Set(nombresOpciones).size === nombresOpciones.length &&
    !nombresOpciones.includes("normal");

  const esValido =
    valores.nombre.trim() !== "" &&
    valores.categoriaId !== "" &&
    valores.unidad.trim() !== "" &&
    Number(valores.precio) > 0 &&
    Number(valores.costo) >= 0 &&
    Number(valores.stock) >= 0 &&
    opcionesValidas;

  const categoriaSeleccionada = categoriasQuery.data?.find((c) => c.id === valores.categoriaId);

  return (
    <Modal open={open} onClose={onClose} title={productoEditando ? "Editar producto" : "Nuevo producto"}>
      <div className="flex flex-col gap-4">
        <Input
          label="Nombre"
          placeholder="Ej: Gin"
          value={valores.nombre}
          onChange={(e) => actualizar("nombre", e.target.value)}
        />

        <div className="flex flex-col gap-1.5">
          <label className="text-sm font-medium text-ink-muted">Categoría</label>
          {categoriasQuery.data?.length === 0 ? (
            <p className="text-xs text-rock-bright">
              No hay categorías creadas todavía. Usa el botón "Categorías" en la pantalla anterior para
              crear una primero.
            </p>
          ) : (
            <select
              value={valores.categoriaId}
              onChange={(e) => actualizar("categoriaId", e.target.value)}
              className="bg-surface border border-border rounded-md px-4 py-3 text-ink focus:border-rock transition-colors"
            >
              {categoriasQuery.data?.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.nombre}
                </option>
              ))}
            </select>
          )}
        </div>

        <div className="grid grid-cols-2 gap-3">
          <Input
            type="number"
            min={0}
            label="Precio de venta"
            placeholder="8000"
            value={valores.precio}
            onChange={(e) => actualizar("precio", e.target.value)}
          />
          <Input
            type="number"
            min={0}
            label="Costo"
            placeholder="4000"
            value={valores.costo}
            onChange={(e) => actualizar("costo", e.target.value)}
          />
        </div>

        <label className="flex items-center gap-2 text-sm text-ink cursor-pointer">
          <input
            type="checkbox"
            checked={valores.controlaStock}
            onChange={(e) => actualizar("controlaStock", e.target.checked)}
            className="w-4 h-4 accent-rock"
          />
          Llevar el conteo de stock de este producto
        </label>

        {valores.controlaStock ? (
          <>
            <div className="grid grid-cols-2 gap-3">
              <Input
                type="number"
                min={0}
                label="Stock inicial"
                placeholder="0"
                value={valores.stock}
                onChange={(e) => actualizar("stock", e.target.value)}
              />
              <Input
                label="Unidad"
                placeholder="botella, unidad..."
                value={valores.unidad}
                onChange={(e) => actualizar("unidad", e.target.value)}
              />
            </div>

            <Input
              type="number"
              min={0}
              label="Stock mínimo (alerta cuando baje de aquí — deja en 0 para no alertar)"
              placeholder="0"
              value={valores.stockMinimo}
              onChange={(e) => actualizar("stockMinimo", e.target.value)}
            />
          </>
        ) : (
          <>
            <Input
              label="Unidad"
              placeholder="botella, unidad..."
              value={valores.unidad}
              onChange={(e) => actualizar("unidad", e.target.value)}
            />
            <p className="text-xs text-ink-muted">
              Sin conteo: este producto siempre se puede vender y no descuenta nada (ej. comidas y
              cócteles, cuyo inventario llevas en Excel).
            </p>
          </>
        )}

        <div className="flex flex-col gap-3 rounded-md border border-border bg-surface-raised p-3">
          <div className="flex items-center justify-between">
            <p className="text-sm font-medium text-ink">Opciones (ej. Michelada)</p>
            <button type="button" onClick={agregarOpcion} className="text-xs text-rock-bright underline">
              + Agregar opción
            </button>
          </div>

          {valores.opciones.length === 0 ? (
            <p className="text-xs text-ink-muted">
              Sin opciones: el producto se pide siempre normal. Agrega una (ej. "Michelada" con su recargo)
              para que al pedir se pueda elegir entre Normal y esa opción, sin crear otro producto.
            </p>
          ) : (
            <>
              {valores.opciones.map((o, i) => (
                <div key={i} className="flex items-end gap-2">
                  <div className="flex-1">
                    <Input
                      label={i === 0 ? "Nombre" : undefined}
                      placeholder="Michelada"
                      value={o.nombre}
                      onChange={(e) => actualizarOpcion(i, "nombre", e.target.value)}
                    />
                  </div>
                  <div className="w-28">
                    <Input
                      type="number"
                      min={0}
                      label={i === 0 ? "Recargo" : undefined}
                      placeholder="0"
                      value={o.recargo}
                      onChange={(e) => actualizarOpcion(i, "recargo", e.target.value)}
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => quitarOpcion(i)}
                    className="h-12 px-2 text-ink-muted hover:text-rock-bright text-lg leading-none"
                    aria-label={`Quitar la opción ${o.nombre || i + 1}`}
                  >
                    ×
                  </button>
                </div>
              ))}
              <p className="text-xs text-ink-muted">
                Recargo = lo que se suma al precio (0 = mismo precio). Todas las opciones descuentan del mismo
                stock del producto.
              </p>
              {!opcionesValidas && (
                <p className="text-xs text-rock-bright">
                  Cada opción necesita un nombre distinto (y no puede llamarse "Normal").
                </p>
              )}
            </>
          )}
        </div>

        <p className="text-xs text-ink-muted">
          {categoriaSeleccionada?.areaPreparacion === "COCINA" ||
          categoriaSeleccionada?.areaPreparacion === "BARRA"
            ? `Los pedidos de esta categoría van a la pantalla de ${
                categoriaSeleccionada.areaPreparacion === "COCINA" ? "Cocina" : "Barra"
              }.`
            : "Esta categoría se sirve directo (no pasa por cocina/barra)."}
        </p>

        {error && <p className="text-sm text-rock-bright">{error}</p>}

        <Button fullWidth disabled={!esValido || guardando} onClick={() => onSubmit(valores)}>
          {guardando ? "Guardando..." : productoEditando ? "Guardar cambios" : "Crear producto"}
        </Button>
      </div>
    </Modal>
  );
}
