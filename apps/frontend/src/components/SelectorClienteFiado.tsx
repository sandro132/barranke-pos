import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Input } from "./ui/Input";
import { Button } from "./ui/Button";
import { ApiError } from "../services/api";
import { ClienteDTO, crearCliente, listarClientes } from "../services/clienteService";
import { formatoMoneda } from "../utils/format";

// Select de cliente para fiar, con opción de crear uno nuevo en el momento.
export function SelectorClienteFiado({
  value,
  onChange,
  compacto = false,
}: {
  value: string;
  onChange: (clienteId: string) => void;
  compacto?: boolean;
}) {
  const queryClient = useQueryClient();
  const [creando, setCreando] = useState(false);
  const [nombre, setNombre] = useState("");
  const [telefono, setTelefono] = useState("");
  const [error, setError] = useState<string | null>(null);

  const clientesQuery = useQuery({ queryKey: ["clientes"], queryFn: listarClientes });

  const crearMutation = useMutation({
    mutationFn: () =>
      crearCliente({ nombre: nombre.trim(), telefono: telefono.trim() || undefined }),
    onSuccess: (cliente) => {
      queryClient.setQueryData<ClienteDTO[]>(["clientes"], (old) => [
        ...(old ?? []),
        { ...cliente, saldo: cliente.saldo ?? 0 },
      ]);
      onChange(cliente.id);
      setCreando(false);
      setNombre("");
      setTelefono("");
      setError(null);
    },
    onError: (err) => setError(err instanceof ApiError ? err.message : "No se pudo crear el cliente"),
  });

  const selectClase = compacto
    ? "bg-surface border border-border rounded-md px-3 py-2 text-sm text-ink focus:border-rock transition-colors"
    : "bg-surface border border-border rounded-md px-4 py-3 text-ink focus:border-rock transition-colors";

  return (
    <div className="flex flex-col gap-2">
      <select value={value} onChange={(e) => onChange(e.target.value)} className={selectClase}>
        <option value="">Selecciona un cliente...</option>
        {clientesQuery.data?.map((c) => (
          <option key={c.id} value={c.id}>
            {c.nombre} {c.saldo > 0 ? `(debe ${formatoMoneda(c.saldo)})` : ""}
          </option>
        ))}
      </select>

      {!creando ? (
        <button
          type="button"
          onClick={() => setCreando(true)}
          className="self-start text-xs text-rock-bright underline"
        >
          + Nuevo cliente
        </button>
      ) : (
        <div className="flex flex-col gap-2 rounded-md border border-border bg-surface-raised p-3">
          <Input
            placeholder="Nombre del cliente"
            value={nombre}
            onChange={(e) => setNombre(e.target.value)}
            autoFocus
          />
          <Input
            placeholder="Teléfono (opcional)"
            value={telefono}
            onChange={(e) => setTelefono(e.target.value)}
          />
          {error && <p className="text-xs text-rock-bright">{error}</p>}
          <div className="flex gap-2">
            <Button
              disabled={nombre.trim() === "" || crearMutation.isPending}
              onClick={() => {
                setError(null);
                crearMutation.mutate();
              }}
            >
              {crearMutation.isPending ? "Creando..." : "Crear y seleccionar"}
            </Button>
            <Button
              variant="secondary"
              onClick={() => {
                setCreando(false);
                setError(null);
              }}
            >
              Cancelar
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
