import { useEffect, useMemo, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Button } from "../../components/ui/Button";
import { Input } from "../../components/ui/Input";
import { obtenerCuenta } from "../../services/cuentaService";
import { crearPedido } from "../../services/pedidoService";
import { listarProductos, ProductoDTO } from "../../services/productoService";
import { listarPromociones } from "../../services/promocionService";
import { ApiError, esErrorDeRed } from "../../services/api";
import { formatoMoneda } from "../../utils/format";

interface ItemCarrito {
  producto: ProductoDTO;
  cantidad: number;
  // Opción elegida (ej. "Michelada"); null = normal
  opcion: string | null;
}

// Normal y cada opción del mismo producto son líneas distintas del carrito
// (precio distinto) pero descuentan del mismo stock en el servidor.
function claveCarrito(productoId: string, opcion: string | null) {
  return `${productoId}:${opcion ?? ""}`;
}

function recargoDeOpcion(producto: ProductoDTO, opcion: string | null): number {
  if (!opcion) return 0;
  return producto.opciones.find((o) => o.nombre === opcion)?.recargo ?? 0;
}

function ControlCantidad({ cantidad, etiqueta, onSumar, onRestar }: {
  cantidad: number;
  etiqueta: string;
  onSumar: () => void;
  onRestar: () => void;
}) {
  return (
    <div className="flex items-center justify-between">
      <button
        onClick={onRestar}
        className="w-8 h-8 rounded-md bg-surface border border-border text-ink font-bold flex items-center justify-center hover:border-rock"
        aria-label={`Quitar una unidad de ${etiqueta}`}
      >
        −
      </button>
      <span className="font-display font-bold text-ink text-lg">{cantidad}</span>
      <button
        onClick={onSumar}
        className="w-8 h-8 rounded-md bg-rock text-ink font-bold flex items-center justify-center hover:bg-rock-bright"
        aria-label={`Agregar una unidad de ${etiqueta}`}
      >
        +
      </button>
    </div>
  );
}

function ProductoBoton({ producto, cantidades, combo, onSumar, onRestar }: {
  producto: ProductoDTO;
  // cantidad en el carrito por opción ("" = normal)
  cantidades: Map<string, number>;
  combo?: { cantidadRequerida: number; precioCombo: number };
  onSumar: (opcion: string | null) => void;
  onRestar: (opcion: string | null) => void;
}) {
  const enCarrito = Array.from(cantidades.values()).some((n) => n > 0);

  // Con opciones (ej. cerveza: Normal / Michelada): un toque en la que se pida.
  if (producto.opciones.length > 0) {
    const variantes = [
      { opcion: null as string | null, etiqueta: "Normal", precio: producto.precio },
      ...producto.opciones.map((o) => ({
        opcion: o.nombre as string | null,
        etiqueta: o.nombre,
        precio: producto.precio + o.recargo,
      })),
    ];

    return (
      <div
        className={`rounded-lg border p-3 flex flex-col gap-2 transition-colors ${
          enCarrito ? "border-rock bg-rock-dim/15" : "border-border bg-surface-raised"
        }`}
      >
        <p className="text-sm font-medium text-ink leading-tight">{producto.nombre}</p>
        {combo && (
          <p className="text-xs text-rock-bright font-medium">
            Promo (solo normal): {combo.cantidadRequerida}× por {formatoMoneda(combo.precioCombo)}
          </p>
        )}
        <div className="grid grid-cols-2 gap-2">
          {variantes.map((v) => {
            const cantidad = cantidades.get(v.opcion ?? "") ?? 0;
            return (
              <div key={v.etiqueta} className="flex flex-col gap-2">
                <button
                  onClick={() => onSumar(v.opcion)}
                  className={`rounded-md border px-2 py-2 text-left hover:border-rock transition-colors ${
                    cantidad > 0 ? "border-rock bg-rock-dim/15" : "border-border bg-surface"
                  }`}
                >
                  <p className="text-xs font-semibold text-ink">{v.etiqueta}</p>
                  <p className="text-xs text-ink-muted">{formatoMoneda(v.precio)}</p>
                </button>
                {cantidad > 0 && (
                  <ControlCantidad
                    cantidad={cantidad}
                    etiqueta={v.opcion ? `${producto.nombre} (${v.opcion})` : producto.nombre}
                    onSumar={() => onSumar(v.opcion)}
                    onRestar={() => onRestar(v.opcion)}
                  />
                )}
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  const cantidad = cantidades.get("") ?? 0;
  return (
    <div
      className={`rounded-lg border p-3 flex flex-col gap-2 transition-colors ${
        cantidad > 0 ? "border-rock bg-rock-dim/15" : "border-border bg-surface-raised"
      }`}
    >
      <button onClick={() => onSumar(null)} className="text-left flex-1">
        <p className="text-sm font-medium text-ink leading-tight">{producto.nombre}</p>
        <p className="text-xs text-ink-muted mt-1">{formatoMoneda(producto.precio)}</p>
        {combo && (
          <p className="text-xs text-rock-bright mt-0.5 font-medium">
            Promo: {combo.cantidadRequerida}× por {formatoMoneda(combo.precioCombo)}
          </p>
        )}
      </button>

      {cantidad > 0 && (
        <ControlCantidad
          cantidad={cantidad}
          etiqueta={producto.nombre}
          onSumar={() => onSumar(null)}
          onRestar={() => onRestar(null)}
        />
      )}
    </div>
  );
}

export function NuevoPedidoPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const [categoriaActiva, setCategoriaActiva] = useState("");
  const [busqueda, setBusqueda] = useState("");
  const [carrito, setCarrito] = useState<Record<string, ItemCarrito>>({});
  const [error, setError] = useState<string | null>(null);

  const cuentaQuery = useQuery({
    queryKey: ["cuenta", id],
    queryFn: () => obtenerCuenta(id!),
    enabled: !!id,
  });

  const productosQuery = useQuery({
    queryKey: ["productos", "activos"],
    queryFn: () => listarProductos({ activo: true }),
  });

  const promocionesQuery = useQuery({
    queryKey: ["promociones"],
    queryFn: listarPromociones,
  });

  const combosPorProducto = useMemo(() => {
    const mapa = new Map<string, { cantidadRequerida: number; precioCombo: number }>();
    for (const promo of promocionesQuery.data ?? []) {
      if (promo.tipo === "COMBO" && promo.activa && promo.productoId && promo.cantidadRequerida && promo.precioCombo) {
        mapa.set(promo.productoId, {
          cantidadRequerida: promo.cantidadRequerida,
          precioCombo: promo.precioCombo,
        });
      }
    }
    return mapa;
  }, [promocionesQuery.data]);

  // Las categorías salen directo de los productos que ya trajimos — no hay
  // una lista fija que mantener: si agregas una categoría nueva y le pones
  // productos, aparece sola aquí.
  const categoriasConProductos = useMemo(() => {
    if (!productosQuery.data) return [];
    const mapa = new Map<string, string>();
    for (const p of productosQuery.data) {
      mapa.set(p.categoriaId, p.categoria.nombre);
    }
    return Array.from(mapa.entries()).map(([id, nombre]) => ({ id, nombre }));
  }, [productosQuery.data]);

  useEffect(() => {
    if (!categoriaActiva && categoriasConProductos.length > 0) {
      setCategoriaActiva(categoriasConProductos[0].id);
    }
  }, [categoriaActiva, categoriasConProductos]);

  const productosDeCategoria = useMemo(() => {
    const todos = productosQuery.data ?? [];
    if (busqueda.trim()) {
      return todos.filter((p) => p.nombre.toLowerCase().includes(busqueda.trim().toLowerCase()));
    }
    return todos.filter((p) => p.categoriaId === categoriaActiva);
  }, [productosQuery.data, categoriaActiva, busqueda]);

  function calcularSubtotalItem(item: ItemCarrito): number {
    if (item.opcion) {
      return (item.producto.precio + recargoDeOpcion(item.producto, item.opcion)) * item.cantidad;
    }
    const combo = combosPorProducto.get(item.producto.id);
    if (combo && item.cantidad >= combo.cantidadRequerida) {
      const grupos = Math.floor(item.cantidad / combo.cantidadRequerida);
      const resto = item.cantidad % combo.cantidadRequerida;
      return grupos * combo.precioCombo + resto * item.producto.precio;
    }
    return item.producto.precio * item.cantidad;
  }

  const items = Object.values(carrito);
  const total = items.reduce((sum, i) => sum + calcularSubtotalItem(i), 0);
  const cantidadTotal = items.reduce((sum, i) => sum + i.cantidad, 0);

  // Cantidades del carrito por producto y opción, para pintar cada tarjeta.
  const cantidadesPorProducto = useMemo(() => {
    const mapa = new Map<string, Map<string, number>>();
    for (const item of Object.values(carrito)) {
      const porOpcion = mapa.get(item.producto.id) ?? new Map<string, number>();
      porOpcion.set(item.opcion ?? "", item.cantidad);
      mapa.set(item.producto.id, porOpcion);
    }
    return mapa;
  }, [carrito]);

  function sumar(producto: ProductoDTO, opcion: string | null = null) {
    const clave = claveCarrito(producto.id, opcion);
    setCarrito((prev) => {
      const actual = prev[clave];
      return {
        ...prev,
        [clave]: { producto, opcion, cantidad: (actual?.cantidad ?? 0) + 1 },
      };
    });
  }

  function restar(producto: ProductoDTO, opcion: string | null = null) {
    const clave = claveCarrito(producto.id, opcion);
    setCarrito((prev) => {
      const actual = prev[clave];
      if (!actual) return prev;
      if (actual.cantidad <= 1) {
        const { [clave]: _omitido, ...resto } = prev;
        return resto;
      }
      return { ...prev, [clave]: { ...actual, cantidad: actual.cantidad - 1 } };
    });
  }

  const enviarMutation = useMutation({
    mutationFn: () =>
      crearPedido(
        id!,
        items.map((i) => ({
          productoId: i.producto.id,
          cantidad: i.cantidad,
          opcion: i.opcion ?? undefined,
        }))
      ),
    // Si falla por conexión (wifi cortado, timeout), reintenta solo hasta 4
    // veces con espera creciente (1s, 2s, 4s, 8s) antes de rendirse — así un
    // corte breve de wifi no hace que el pedido simplemente desaparezca.
    // Si el servidor respondió con un error real (ej. "sin stock"), NO
    // reintenta: no serviría de nada y solo demoraría el aviso al mesero.
    retry: (intentosFallidos, error) => intentosFallidos < 4 && esErrorDeRed(error),
    retryDelay: (intentoActual) => Math.min(1000 * 2 ** intentoActual, 8000),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["pedidos", "cuenta", id] });
      queryClient.invalidateQueries({ queryKey: ["cuenta", id] });
      queryClient.invalidateQueries({ queryKey: ["cuentas"] });
      navigate(`/cuentas/${id}`);
    },
    onError: (err) => {
      // El carrito NUNCA se borra en un error — así, si falló por conexión,
      // el mesero solo tiene que presionar "Reintentar", sin volver a armar
      // el pedido desde cero.
      setError(
        esErrorDeRed(err)
          ? "No se pudo enviar por un problema de conexión. Revisa el wifi e intenta de nuevo — el pedido sigue aquí, no se perdió."
          : err instanceof ApiError
            ? err.message
            : "No se pudo enviar el pedido"
      );
    },
  });

  return (
    <div className="flex flex-col lg:flex-row h-screen">
      {/* Catálogo */}
      <div className="flex-1 overflow-y-auto p-6">
        <button
          onClick={() => navigate(`/cuentas/${id}`)}
          className="text-sm text-ink-muted hover:text-ink mb-4"
        >
          ← Volver a {cuentaQuery.data?.nombre ?? "la cuenta"}
        </button>

        <h1 className="font-display uppercase text-2xl font-bold tracking-wide text-ink mb-4">
          Nuevo pedido — {cuentaQuery.data?.nombre}
        </h1>

        <div className="mb-4 max-w-sm">
          <Input
            placeholder="Buscar producto..."
            value={busqueda}
            onChange={(e) => setBusqueda(e.target.value)}
          />
        </div>

        <div className="flex gap-2 mb-6 flex-wrap">
          {categoriasConProductos.map((c) => (
            <button
              key={c.id}
              onClick={() => setCategoriaActiva(c.id)}
              className={`px-4 py-2 rounded-md text-sm font-medium transition-colors ${
                categoriaActiva === c.id
                  ? "bg-rock text-ink"
                  : "bg-surface-raised text-ink-muted hover:text-ink"
              }`}
            >
              {c.nombre}
            </button>
          ))}
        </div>

        {productosQuery.isLoading ? (
          <p className="text-sm text-ink-muted">Cargando productos...</p>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-4 gap-3">
            {productosDeCategoria.map((p) => (
              <ProductoBoton
                key={p.id}
                producto={p}
                cantidades={cantidadesPorProducto.get(p.id) ?? new Map<string, number>()}
                combo={combosPorProducto.get(p.id)}
                onSumar={(opcion) => sumar(p, opcion)}
                onRestar={(opcion) => restar(p, opcion)}
              />
            ))}
          </div>
        )}
      </div>

      {/* Carrito */}
      <div className="w-full lg:w-96 shrink-0 bg-surface border-t lg:border-t-0 lg:border-l border-border flex flex-col">
        <div className="p-5 border-b border-border">
          <h2 className="font-display uppercase text-sm font-semibold tracking-wide text-ink-muted">
            Pedido ({cantidadTotal} {cantidadTotal === 1 ? "producto" : "productos"})
          </h2>
        </div>

        <div className="flex-1 overflow-y-auto p-5">
          {items.length === 0 ? (
            <p className="text-sm text-ink-muted">Toca un producto para agregarlo al pedido.</p>
          ) : (
            <ul className="flex flex-col gap-3">
              {items.map((item) => (
                <li
                  key={claveCarrito(item.producto.id, item.opcion)}
                  className="flex items-center justify-between text-sm"
                >
                  <span className="text-ink">
                    {item.cantidad}× {item.producto.nombre}
                    {item.opcion ? ` (${item.opcion})` : ""}
                  </span>
                  <span className="text-ink-muted">
                    {formatoMoneda(calcularSubtotalItem(item))}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="p-5 border-t border-border">
          {error && (
            <div className="bg-rock-dim/30 border border-rock text-ink text-sm rounded-md px-3 py-2 mb-3">
              {error}
            </div>
          )}
          <div className="flex items-center justify-between mb-4">
            <span className="text-ink-muted text-sm">Total</span>
            <span className="font-display text-2xl font-bold text-ink">{formatoMoneda(total)}</span>
          </div>
          <Button
            fullWidth
            disabled={items.length === 0 || enviarMutation.isPending}
            onClick={() => {
              setError(null);
              enviarMutation.mutate();
            }}
          >
            {enviarMutation.isPending
              ? enviarMutation.failureCount > 0
                ? `Reintentando conexión... (${enviarMutation.failureCount}/4)`
                : "Enviando..."
              : error
                ? "Reintentar"
                : "Enviar pedido"}
          </Button>
        </div>
      </div>
    </div>
  );
}
