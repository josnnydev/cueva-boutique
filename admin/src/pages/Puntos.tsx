import { useCallback, useEffect, useState, type FormEvent } from "react";
import { api, ApiError, formatDate } from "../api";
import { useToast } from "../toast";
import type {
  PuntosAdminResponse,
  PuntosCliente,
  PuntosClienteResumen,
  PuntosMovimiento
} from "../types";

const TIPOS: Record<PuntosMovimiento["tipo"], { label: string; className: string }> = {
  ganado: { label: "Ganado", className: "pill pill--ok" },
  canjeado: { label: "Canjeado", className: "pill pill--gold" },
  ajuste: { label: "Ajuste", className: "pill pill--gold" },
  expirado: { label: "Vencido", className: "pill" }
};

function formatPuntos(value: number): string {
  const sign = value > 0 ? "+" : "";
  return `${sign}${new Intl.NumberFormat("es-DO").format(value)}`;
}

function Stat({
  label,
  value,
  hint
}: {
  label: string;
  value: string;
  hint?: string;
}) {
  return (
    <article className="stat-card">
      <span className="stat-card__label">{label}</span>
      <strong>{value}</strong>
      {hint && <small>{hint}</small>}
    </article>
  );
}

export default function Puntos() {
  const { show } = useToast();
  const [query, setQuery] = useState("");
  const [cliente, setCliente] = useState<PuntosCliente | null>(null);
  const [movimientos, setMovimientos] = useState<PuntosMovimiento[]>([]);
  const [clientes, setClientes] = useState<PuntosClienteResumen[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [puntos, setPuntos] = useState("");
  const [nota, setNota] = useState("");
  const [nombre, setNombre] = useState("");
  const [saving, setSaving] = useState(false);

  const cargar = useCallback(async (telefono?: string, q?: string) => {
    setLoading(true);
    setError("");

    const params = new URLSearchParams();
    if (telefono) params.set("telefono", telefono);
    if (q) params.set("q", q);

    try {
      const response = await api<PuntosAdminResponse>(
        `/puntos${params.toString() ? `?${params.toString()}` : ""}`
      );

      if (response.cliente) {
        setCliente(response.cliente);
        setMovimientos(response.movimientos || []);
        setClientes([]);
        setNombre(response.cliente.nombre || "");
      } else {
        setCliente(null);
        setMovimientos([]);
        setClientes(response.clientes || []);
      }
    } catch (caught) {
      setError(
        caught instanceof Error
          ? caught.message
          : "No se pudieron cargar los puntos."
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    cargar();
  }, [cargar]);

  function buscar(telefono: string) {
    const value = telefono.trim();
    if (!value) {
      cargar();
      return;
    }
    setQuery(value);
    cargar(value);
  }

  async function ajustar(event: FormEvent) {
    event.preventDefault();
    if (!cliente) return;

    const value = Number(puntos);
    if (!Number.isInteger(value) || value === 0) {
      show("Escribe una cantidad de puntos distinta de 0.", "error");
      return;
    }
    if (nota.trim().length < 3) {
      show("La nota del ajuste es obligatoria.", "error");
      return;
    }

    setSaving(true);
    try {
      await api("/puntos/ajuste", {
        method: "POST",
        body: JSON.stringify({
          telefono: cliente.telefono,
          nombre: nombre.trim(),
          puntos: value,
          nota: nota.trim()
        })
      });
      show("Ajuste guardado.", "success");
      setPuntos("");
      setNota("");
      await cargar(cliente.telefono);
    } catch (caught) {
      show(
        caught instanceof ApiError ? caught.message : "No se pudo guardar el ajuste.",
        "error"
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="page">
      <header className="page-head">
        <div>
          <p className="eyebrow">Fidelidad</p>
          <h1>Puntos Cueva</h1>
          <p className="page-subtitle">
            Busca por teléfono, revisa el historial y registra ajustes manuales.
          </p>
        </div>
      </header>

      <form
        className="toolbar"
        onSubmit={(event) => {
          event.preventDefault();
          buscar(query);
        }}
      >
        <label className="search">
          <span className="sr-only">Buscar por teléfono</span>
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Teléfono de WhatsApp (809, 829 o 849)…"
            inputMode="numeric"
          />
        </label>
        <button type="submit" className="btn btn--gold" disabled={loading}>
          {loading ? "Buscando…" : "Buscar"}
        </button>
        {cliente && (
          <button
            type="button"
            className="btn btn--ghost"
            onClick={() => {
              setQuery("");
              setCliente(null);
              setMovimientos([]);
              cargar();
            }}
          >
            Ver recientes
          </button>
        )}
      </form>

      {error && <div className="alert alert--error">{error}</div>}

      {cliente ? (
        <>
          <section className="stats-grid">
            <Stat
              label="Saldo disponible"
              value={new Intl.NumberFormat("es-DO").format(cliente.disponible)}
              hint={`${cliente.saldo} puntos en total · ${cliente.reservado} reservados`}
            />
            <Stat
              label="Pendientes"
              value={new Intl.NumberFormat("es-DO").format(cliente.pendientes)}
              hint="Se acreditan al entregar"
            />
            <Stat
              label="Pedidos web"
              value={new Intl.NumberFormat("es-DO").format(cliente.pedidos)}
              hint={cliente.telefono}
            />
            <Stat
              label="Próximo vencimiento"
              value={
                cliente.proximoVencimiento
                  ? formatDate(cliente.proximoVencimiento).split(",")[0]
                  : "—"
              }
              hint="Los puntos duran 12 meses"
            />
          </section>

          <div className="points-admin-grid">
            <section className="card">
              <div className="card__head">
                <h2>{cliente.nombre || "Cliente"}</h2>
                <span className="muted small">{cliente.telefono}</span>
              </div>

              <form className="points-adjust" onSubmit={ajustar}>
                <p className="points-adjust__note">
                  {cliente.puedeCanjear
                    ? "Este cliente ya puede canjear 50 puntos por RD$250."
                    : `Le faltan ${cliente.faltaParaCanje} puntos para el próximo canje.`}
                </p>

                {!cliente.nombre && (
                  <label className="field">
                    <span>Nombre (opcional)</span>
                    <input
                      type="text"
                      value={nombre}
                      maxLength={80}
                      onChange={(event) => setNombre(event.target.value)}
                      placeholder="Nombre del cliente"
                    />
                  </label>
                )}

                <label className="field">
                  <span>Puntos del ajuste</span>
                  <input
                    type="number"
                    value={puntos}
                    onChange={(event) => setPuntos(event.target.value)}
                    placeholder="Ej. 50 o -20"
                    step={1}
                    required
                  />
                  <small>Usa un número negativo para restar puntos.</small>
                </label>

                <label className="field">
                  <span>Nota obligatoria</span>
                  <textarea
                    value={nota}
                    onChange={(event) => setNota(event.target.value)}
                    rows={3}
                    maxLength={300}
                    placeholder="Motivo del ajuste"
                    required
                  />
                </label>

                <button
                  type="submit"
                  className="btn btn--gold"
                  disabled={saving}
                >
                  {saving ? "Guardando…" : "Guardar ajuste"}
                </button>
              </form>
            </section>

            <section className="card card--flush">
              <div className="card__head">
                <h2>Historial de movimientos</h2>
                <span className="muted small">{movimientos.length} registros</span>
              </div>
              <div className="table-wrap">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Fecha</th>
                      <th>Tipo</th>
                      <th>Puntos</th>
                      <th>Nota</th>
                    </tr>
                  </thead>
                  <tbody>
                    {movimientos.length === 0 ? (
                      <tr>
                        <td colSpan={4} className="table-empty">
                          Todavía no hay movimientos para este teléfono.
                        </td>
                      </tr>
                    ) : (
                      movimientos.map((movimiento) => (
                        <tr key={movimiento.id}>
                          <td>
                            <small>{formatDate(movimiento.createdAt)}</small>
                          </td>
                          <td>
                            <span className={TIPOS[movimiento.tipo].className}>
                              {TIPOS[movimiento.tipo].label}
                            </span>
                          </td>
                          <td>
                            <strong>{formatPuntos(movimiento.puntos)}</strong>
                          </td>
                          <td>
                            <small>
                              {movimiento.nota || "—"}
                              {movimiento.pedidoId
                                ? ` · Pedido #${movimiento.pedidoId.slice(0, 8)}`
                                : ""}
                            </small>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </section>
          </div>
        </>
      ) : (
        <section className="card card--flush">
          <div className="card__head">
            <h2>Clientes recientes</h2>
            <span className="muted small">{clientes.length} con actividad</span>
          </div>
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Cliente</th>
                  <th>Teléfono</th>
                  <th>Saldo</th>
                  <th>Actualizado</th>
                  <th aria-label="Acciones" />
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  <tr>
                    <td colSpan={5} className="table-empty">
                      Cargando clientes…
                    </td>
                  </tr>
                ) : clientes.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="table-empty">
                      Busca un teléfono para ver o ajustar sus puntos.
                    </td>
                  </tr>
                ) : (
                  clientes.map((item) => (
                    <tr key={item.telefono}>
                      <td>
                        <strong>{item.nombre || "Sin nombre"}</strong>
                      </td>
                      <td>{item.telefono}</td>
                      <td>
                        <strong>
                          {new Intl.NumberFormat("es-DO").format(item.saldo)}
                        </strong>
                        <small>puntos</small>
                      </td>
                      <td>
                        <small>{formatDate(item.updatedAt)}</small>
                      </td>
                      <td>
                        <button
                          type="button"
                          className="btn btn--ghost btn--small"
                          onClick={() => buscar(item.telefono)}
                        >
                          Ver ficha
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}
