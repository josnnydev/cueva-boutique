import { useCallback, useEffect, useState } from "react";
import { api, ApiError, formatDate, formatMoney } from "../api";
import { useToast } from "../toast";
import type { Pedido, PedidoEstado, PedidoItem, PedidosResponse } from "../types";

function itemLabel(item: PedidoItem): string {
  const variant: string[] = [];
  if (item.color) variant.push(`Color: ${item.color}`);
  if (item.microphone === true) variant.push("Con micrófono");
  if (item.microphone === false) variant.push("Sin micrófono");
  return `${item.quantity}× ${item.name}${
    variant.length ? ` (${variant.join(", ")})` : ""
  }`;
}

const ESTADOS: Array<{ value: "" | PedidoEstado; label: string }> = [
  { value: "", label: "Todos los estados" },
  { value: "nuevo", label: "Nuevos" },
  { value: "entregado", label: "Entregados" },
  { value: "cancelado", label: "Cancelados" }
];

const PILL: Record<PedidoEstado, string> = {
  nuevo: "pill pill--gold",
  entregado: "pill pill--ok",
  cancelado: "pill"
};

const LABEL: Record<PedidoEstado, string> = {
  nuevo: "Nuevo",
  entregado: "Entregado",
  cancelado: "Cancelado"
};

type EstadoResponse = {
  id: string;
  estado: PedidoEstado;
  yaEntregado?: boolean;
  saldo?: number;
  disponible?: number;
  puntosGanados?: number;
  puntosCanjeados?: number;
};

export default function Pedidos() {
  const { show } = useToast();
  const [items, setItems] = useState<Pedido[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [query, setQuery] = useState("");
  const [estado, setEstado] = useState<"" | PedidoEstado>("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [busyId, setBusyId] = useState("");

  const limit = 25;

  const load = useCallback(async () => {
    setLoading(true);
    setError("");

    const params = new URLSearchParams({
      page: String(page),
      limit: String(limit)
    });
    if (query.trim()) params.set("q", query.trim());
    if (estado) params.set("estado", estado);

    try {
      const response = await api<PedidosResponse>(
        `/pedidos?${params.toString()}`
      );
      setItems(response.items);
      setTotal(response.total);
    } catch (caught) {
      setError(
        caught instanceof Error
          ? caught.message
          : "No se pudieron cargar los pedidos."
      );
    } finally {
      setLoading(false);
    }
  }, [page, query, estado]);

  useEffect(() => {
    const timer = window.setTimeout(load, query ? 250 : 0);
    return () => window.clearTimeout(timer);
  }, [load, query]);

  async function cambiarEstado(pedido: Pedido, siguiente: PedidoEstado) {
    if (siguiente === "cancelado") {
      const confirmed = window.confirm(
        `¿Cancelar el pedido de ${pedido.nombre}? Se liberará el canje reservado y no se acreditarán puntos.`
      );
      if (!confirmed) return;
    } else {
      const confirmed = window.confirm(
        `¿Marcar el pedido de ${pedido.nombre} como entregado? Se descontará el stock de los productos y se acreditarán ${pedido.puntosGanados} puntos${
          pedido.puntosCanjeados > 0
            ? ` y se descontarán ${pedido.puntosCanjeados} puntos del canje`
            : ""
        }.`
      );
      if (!confirmed) return;
    }

    setBusyId(pedido.id);
    try {
      const updated = await api<EstadoResponse>(`/pedidos/${pedido.id}/estado`, {
        method: "PATCH",
        body: JSON.stringify({ estado: siguiente })
      });

      setItems((current) =>
        current.map((item) =>
          item.id === pedido.id ? { ...item, estado: updated.estado } : item
        )
      );

      if (siguiente === "entregado") {
        show(
          updated.yaEntregado
            ? "El pedido ya estaba entregado."
            : `Pedido entregado. Se acreditaron ${updated.puntosGanados || 0} puntos.`,
          "success"
        );
      } else {
        show("Pedido cancelado. El canje quedó liberado.", "success");
      }
    } catch (caught) {
      show(
        caught instanceof ApiError
          ? caught.message
          : "No se pudo cambiar el estado del pedido.",
        "error"
      );
    } finally {
      setBusyId("");
    }
  }

  const pages = Math.max(1, Math.ceil(total / limit));

  return (
    <div className="page">
      <header className="page-head">
        <div>
          <p className="eyebrow">Puntos Cueva</p>
          <h1>Pedidos</h1>
          <p className="page-subtitle">
            {total} pedido{total === 1 ? "" : "s"} registrado
            {total === 1 ? "" : "s"} desde la tienda.
          </p>
        </div>
      </header>

      <div className="toolbar">
        <label className="search">
          <span className="sr-only">Buscar pedidos</span>
          <input
            type="search"
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              setPage(1);
            }}
            placeholder="Buscar por nombre o teléfono…"
          />
        </label>

        <select
          value={estado}
          onChange={(event) => {
            setEstado(event.target.value as "" | PedidoEstado);
            setPage(1);
          }}
          aria-label="Filtrar por estado"
        >
          {ESTADOS.map((option) => (
            <option key={option.value || "all"} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
      </div>

      {error && <div className="alert alert--error">{error}</div>}

      <div className="card card--flush">
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Pedido</th>
                <th>Cliente</th>
                <th>Total</th>
                <th>Puntos</th>
                <th>Estado</th>
                <th aria-label="Acciones" />
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={6} className="table-empty">
                    Cargando pedidos…
                  </td>
                </tr>
              ) : items.length === 0 ? (
                <tr>
                  <td colSpan={6} className="table-empty">
                    Todavía no hay pedidos con estos filtros.
                  </td>
                </tr>
              ) : (
                items.map((pedido) => (
                  <tr key={pedido.id}>
                    <td>
                      <strong>#{pedido.id.slice(0, 8)}</strong>
                      <small>{formatDate(pedido.createdAt)}</small>
                      <small className="order-items">
                        {pedido.items.map(itemLabel).join(" · ")}
                      </small>
                    </td>
                    <td>
                      <strong>{pedido.nombre}</strong>
                      <small>{pedido.telefono}</small>
                    </td>
                    <td>
                      <strong>{formatMoney(pedido.total)}</strong>
                      {pedido.descuento > 0 && (
                        <small>Canje: −{formatMoney(pedido.descuento)}</small>
                      )}
                    </td>
                    <td>
                      <strong>+{pedido.puntosGanados}</strong>
                      <small>
                        {pedido.puntosCanjeados > 0
                          ? `−${pedido.puntosCanjeados} canje`
                          : "Sin canje"}
                      </small>
                    </td>
                    <td>
                      <span className={PILL[pedido.estado]}>
                        {LABEL[pedido.estado]}
                      </span>
                    </td>
                    <td>
                      {pedido.estado === "nuevo" ? (
                        <div className="row-actions">
                          <button
                            type="button"
                            className="btn btn--gold btn--small"
                            disabled={busyId === pedido.id}
                            onClick={() => cambiarEstado(pedido, "entregado")}
                          >
                            Entregar
                          </button>
                          <button
                            type="button"
                            className="btn btn--danger btn--small"
                            disabled={busyId === pedido.id}
                            onClick={() => cambiarEstado(pedido, "cancelado")}
                          >
                            Cancelar
                          </button>
                        </div>
                      ) : (
                        <span className="muted small">—</span>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {pages > 1 && (
        <div className="pagination">
          <button
            type="button"
            className="btn btn--ghost btn--small"
            disabled={page <= 1 || loading}
            onClick={() => setPage((value) => Math.max(1, value - 1))}
          >
            ← Anterior
          </button>
          <span className="muted small">
            Página {page} de {pages}
          </span>
          <button
            type="button"
            className="btn btn--ghost btn--small"
            disabled={page >= pages || loading}
            onClick={() => setPage((value) => Math.min(pages, value + 1))}
          >
            Siguiente →
          </button>
        </div>
      )}
    </div>
  );
}
