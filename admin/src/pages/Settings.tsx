import { useEffect, useState, type FormEvent } from "react";
import { api, ApiError, formatDate } from "../api";
import { useToast } from "../toast";
import type {
  DailyOffersSettings,
  Release,
  Settings as SettingsType,
  ShippingSettings,
  StoreSettings,
  Testimonial,
  WarrantySettings
} from "../types";

const DEFAULT_STORE: StoreSettings = {
  name: "Cueva Boutique",
  whatsapp: "18293815317",
  generalLink: "",
  instagramHandle: "@cueva_boutique",
  instagramUrl: "",
  locale: "es-DO",
  currency: "DOP",
  currencySymbol: "$"
};

const DEFAULT_OFFERS: DailyOffersSettings = {
  enabled: true,
  count: 6,
  step: 0,
  highDiscount: 15,
  highCount: 3,
  lowDiscount: 10,
  startDate: "2026-10-31",
  seed: 484
};

const DEFAULT_SHIPPING: ShippingSettings = {
  zones: [
    { name: "Santo Domingo", cost: null, time: "Ej. 24–48 horas" },
    { name: "Interior del país", cost: null, time: "Ej. 2–4 días laborables" }
  ]
};

const DEFAULT_WARRANTY: WarrantySettings = { claimHours: 48 };

function nextPatch(version: string): string {
  const parts = version.split(".").map((part) => Number(part));
  if (parts.length !== 3 || parts.some((part) => !Number.isFinite(part))) return "1.2.0";
  return `${parts[0]}.${parts[1]}.${parts[2] + 1}`;
}

export default function Settings() {
  const { show } = useToast();
  const [settings, setSettings] = useState<SettingsType | null>(null);
  const [store, setStore] = useState<StoreSettings>(DEFAULT_STORE);
  const [offers, setOffers] = useState<DailyOffersSettings>(DEFAULT_OFFERS);
  const [shipping, setShipping] = useState<ShippingSettings>(DEFAULT_SHIPPING);
  const [warranty, setWarranty] = useState<WarrantySettings>(DEFAULT_WARRANTY);
  const [testimonials, setTestimonials] = useState<Testimonial[]>([]);
  const [releases, setReleases] = useState<Release[]>([]);
  const [version, setVersion] = useState("1.2.0");
  const [notes, setNotes] = useState("");
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [rebuilding, setRebuilding] = useState(false);
  const [changingPassword, setChangingPassword] = useState(false);
  const [error, setError] = useState("");

  async function load() {
    try {
      const [loaded, releaseResponse] = await Promise.all([
        api<SettingsType>("/settings"),
        api<{ items: Release[] }>("/releases")
      ]);
      setSettings(loaded);
      setStore({ ...DEFAULT_STORE, ...loaded.store });
      setOffers({ ...DEFAULT_OFFERS, ...loaded.dailyOffers });
      setShipping({
        zones:
          loaded.shipping && loaded.shipping.zones && loaded.shipping.zones.length
            ? loaded.shipping.zones
            : DEFAULT_SHIPPING.zones
      });
      setWarranty({ ...DEFAULT_WARRANTY, ...(loaded.warranty || {}) });
      setTestimonials(Array.isArray(loaded.testimonials) ? loaded.testimonials : []);
      setReleases(releaseResponse.items);
      setVersion(nextPatch(loaded.site.version || "1.1.0"));
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "No se pudieron cargar los ajustes.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
  }, []);

  function updateStore<K extends keyof StoreSettings>(key: K, value: StoreSettings[K]) {
    setStore((current) => ({ ...current, [key]: value }));
  }

  function updateOffers<K extends keyof DailyOffersSettings>(
    key: K,
    value: DailyOffersSettings[K]
  ) {
    setOffers((current) => ({ ...current, [key]: value }));
  }

  function updateZone(index: number, patch: Partial<ShippingSettings["zones"][number]>) {
    setShipping((current) => ({
      zones: current.zones.map((zone, zoneIndex) =>
        zoneIndex === index ? { ...zone, ...patch } : zone
      )
    }));
  }

  function addZone() {
    setShipping((current) =>
      current.zones.length >= 6
        ? current
        : { zones: [...current.zones, { name: "", cost: null, time: "" }] }
    );
  }

  function removeZone(index: number) {
    setShipping((current) =>
      current.zones.length <= 1
        ? current
        : { zones: current.zones.filter((_, zoneIndex) => zoneIndex !== index) }
    );
  }

  function updateTestimonial(index: number, patch: Partial<Testimonial>) {
    setTestimonials((current) =>
      current.map((item, itemIndex) =>
        itemIndex === index ? { ...item, ...patch } : item
      )
    );
  }

  function addTestimonial() {
    setTestimonials((current) =>
      current.length >= 6 ? current : [...current, { name: "", product: "", text: "" }]
    );
  }

  function removeTestimonial(index: number) {
    setTestimonials((current) => current.filter((_, itemIndex) => itemIndex !== index));
  }

  async function saveSettings(event: FormEvent) {
    event.preventDefault();
    setSaving(true);
    setError("");

    const cleanTestimonials = testimonials
      .map((item) => ({
        name: item.name.trim(),
        product: item.product.trim(),
        text: item.text.trim()
      }))
      .filter((item) => item.name || item.product || item.text);

    try {
      const updated = await api<SettingsType>("/settings", {
        method: "PUT",
        body: JSON.stringify({
          store,
          dailyOffers: offers,
          shipping,
          warranty,
          testimonials: cleanTestimonials
        })
      });
      setSettings(updated);
      setShipping(updated.shipping || DEFAULT_SHIPPING);
      setWarranty(updated.warranty || DEFAULT_WARRANTY);
      setTestimonials(updated.testimonials || []);
      show("Ajustes guardados.", "success");
    } catch (caught) {
      const message =
        caught instanceof ApiError ? caught.message : "No se pudieron guardar los ajustes.";
      setError(message);
      show(message, "error");
    } finally {
      setSaving(false);
    }
  }

  async function publish(event: FormEvent) {
    event.preventDefault();
    setPublishing(true);
    setError("");

    try {
      const response = await api<{
        release: Release;
        build: { triggered: boolean; reason: string };
      }>("/releases", {
        method: "POST",
        body: JSON.stringify({ version, notes: notes.trim() || null })
      });

      show(
        response.build.triggered
          ? `Versión ${response.release.version} publicada. Build iniciado.`
          : `Versión ${response.release.version} guardada. ${response.build.reason}`,
        response.build.triggered ? "success" : "info"
      );
      setNotes("");
      await load();
    } catch (caught) {
      const message =
        caught instanceof ApiError ? caught.message : "No se pudo publicar la versión.";
      setError(message);
      show(message, "error");
    } finally {
      setPublishing(false);
    }
  }

  async function rebuild() {
    setRebuilding(true);
    setError("");
    try {
      const response = await api<{ triggered: boolean; reason: string }>("/build", {
        method: "POST",
        body: JSON.stringify({ force: true })
      });
      show(response.reason, response.triggered ? "success" : "info");
      if (response.triggered) await load();
    } catch (caught) {
      const message =
        caught instanceof ApiError ? caught.message : "No se pudo iniciar el build.";
      setError(message);
      show(message, "error");
    } finally {
      setRebuilding(false);
    }
  }

  async function changePassword(event: FormEvent) {
    event.preventDefault();
    if (newPassword !== confirmPassword) {
      show("Las contraseñas nuevas no coinciden.", "error");
      return;
    }
    if (newPassword.length < 8) {
      show("La contraseña nueva debe tener al menos 8 caracteres.", "error");
      return;
    }

    setChangingPassword(true);
    try {
      await api("/auth/password", {
        method: "POST",
        body: JSON.stringify({ currentPassword, newPassword })
      });
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      show("Contraseña actualizada.", "success");
    } catch (caught) {
      show(
        caught instanceof ApiError ? caught.message : "No se pudo cambiar la contraseña.",
        "error"
      );
    } finally {
      setChangingPassword(false);
    }
  }

  if (loading) {
    return (
      <div className="page">
        <div className="skeleton skeleton--tall" />
      </div>
    );
  }

  return (
    <div className="page">
      <header className="page-head">
        <div>
          <p className="eyebrow">Configuración</p>
          <h1>Ajustes</h1>
          <p className="page-subtitle">
            Datos de contacto, ofertas, versiones y seguridad del panel.
          </p>
        </div>
      </header>

      {error && <div className="alert alert--error">{error}</div>}

      <form onSubmit={saveSettings} className="settings-grid">
        <section className="card">
          <h2>Tienda y contacto</h2>
          <div className="form-grid">
            <label className="field">
              <span>Nombre de la tienda</span>
              <input
                value={store.name}
                onChange={(event) => updateStore("name", event.target.value)}
                maxLength={80}
                required
              />
            </label>

            <label className="field">
              <span>WhatsApp (solo números)</span>
              <input
                value={store.whatsapp}
                onChange={(event) => updateStore("whatsapp", event.target.value)}
                maxLength={20}
                required
              />
            </label>

            <label className="field field--wide">
              <span>Enlace general de WhatsApp</span>
              <input
                value={store.generalLink}
                onChange={(event) => updateStore("generalLink", event.target.value)}
                maxLength={300}
                placeholder="https://wa.me/message/…"
              />
            </label>

            <label className="field">
              <span>Instagram</span>
              <input
                value={store.instagramHandle}
                onChange={(event) => updateStore("instagramHandle", event.target.value)}
                maxLength={80}
              />
            </label>

            <label className="field">
              <span>Enlace de Instagram</span>
              <input
                value={store.instagramUrl}
                onChange={(event) => updateStore("instagramUrl", event.target.value)}
                maxLength={300}
              />
            </label>

            <label className="field">
              <span>Locale</span>
              <input
                value={store.locale}
                onChange={(event) => updateStore("locale", event.target.value)}
                maxLength={20}
              />
            </label>

            <label className="field">
              <span>Moneda</span>
              <input
                value={store.currency}
                onChange={(event) => updateStore("currency", event.target.value)}
                maxLength={10}
              />
            </label>

            <label className="field">
              <span>Símbolo</span>
              <input
                value={store.currencySymbol}
                onChange={(event) => updateStore("currencySymbol", event.target.value)}
                maxLength={5}
              />
            </label>
          </div>
        </section>

        <section className="card">
          <h2>Ofertas diarias</h2>
          <p className="muted">
            La tienda elige 6 productos elegibles al día y reparte 3 descuentos altos y 3
            bajos. El descuento base de cada producto se configura en su ficha.
          </p>

          <label className="check">
            <input
              type="checkbox"
              checked={offers.enabled}
              onChange={(event) => updateOffers("enabled", event.target.checked)}
            />
            <span>Activar rotación automática</span>
          </label>

          <div className="form-grid">
            <label className="field">
              <span>Productos por día</span>
              <input
                type="number"
                min="1"
                max="12"
                value={offers.count}
                onChange={(event) => updateOffers("count", Number(event.target.value))}
              />
            </label>

            <label className="field">
              <span>Descuento alto (%)</span>
              <input
                type="number"
                min="0"
                max="90"
                value={offers.highDiscount}
                onChange={(event) =>
                  updateOffers("highDiscount", Number(event.target.value))
                }
              />
            </label>

            <label className="field">
              <span>Cantidad con descuento alto</span>
              <input
                type="number"
                min="0"
                max={offers.count}
                value={offers.highCount}
                onChange={(event) => updateOffers("highCount", Number(event.target.value))}
              />
            </label>

            <label className="field">
              <span>Descuento bajo (%)</span>
              <input
                type="number"
                min="0"
                max="90"
                value={offers.lowDiscount}
                onChange={(event) => updateOffers("lowDiscount", Number(event.target.value))}
              />
            </label>

            <label className="field">
              <span>Fecha de inicio</span>
              <input
                type="date"
                value={offers.startDate}
                onChange={(event) => updateOffers("startDate", event.target.value)}
              />
            </label>

            <label className="field">
              <span>Semilla</span>
              <input
                type="number"
                min="1"
                value={offers.seed}
                onChange={(event) => updateOffers("seed", Number(event.target.value))}
              />
            </label>

            <label className="field">
              <span>Paso</span>
              <input
                type="number"
                min="0"
                value={offers.step}
                onChange={(event) => updateOffers("step", Number(event.target.value))}
              />
              <small>0 = automático (cantidad + 1).</small>
            </label>
          </div>
        </section>

        <section className="card">
          <h2>Envíos y entregas</h2>
          <p className="muted">
            Tabla por zona de la tienda. Deja el costo vacío para mostrar
            «desde RD$___» (valor de ejemplo) hasta confirmar el precio. Los
            tiempos también son editables.
          </p>
          {shipping.zones.map((zone, index) => (
            <div className="settings-row" key={index}>
              <label className="field">
                <span>Zona</span>
                <input
                  value={zone.name}
                  onChange={(event) => updateZone(index, { name: event.target.value })}
                  maxLength={60}
                  placeholder="Ej. Santo Domingo"
                  required
                />
              </label>
              <label className="field">
                <span>Costo RD$</span>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={zone.cost === null ? "" : zone.cost}
                  onChange={(event) =>
                    updateZone(index, {
                      cost:
                        event.target.value === ""
                          ? null
                          : Number(event.target.value)
                    })
                  }
                  placeholder="Vacío = ___"
                />
              </label>
              <label className="field">
                <span>Tiempo estimado</span>
                <input
                  value={zone.time}
                  onChange={(event) => updateZone(index, { time: event.target.value })}
                  maxLength={80}
                  placeholder="Ej. 24–48 horas"
                />
              </label>
              <button
                type="button"
                className="btn btn--danger btn--small"
                onClick={() => removeZone(index)}
                disabled={shipping.zones.length <= 1}
              >
                Quitar
              </button>
            </div>
          ))}
          <button
            type="button"
            className="btn btn--ghost btn--small"
            onClick={addZone}
            disabled={shipping.zones.length >= 6}
          >
            + Agregar zona
          </button>
        </section>

        <section className="card">
          <h2>Garantía</h2>
          <p className="muted">
            Plazo para reportar un producto dañado o que no funciona. Se muestra
            en la sección de garantía y en las preguntas frecuentes.
          </p>
          <label className="field">
            <span>Horas para reportar (ej. 48)</span>
            <input
              type="number"
              min="1"
              max="720"
              value={warranty.claimHours}
              onChange={(event) =>
                setWarranty({ claimHours: Number(event.target.value) })
              }
              required
            />
            <small>Máximo 720 horas (30 días).</small>
          </label>
        </section>

        <section className="card settings-card--wide">
          <h2>Clientes que ya compraron</h2>
          <p className="muted">
            Testimonios reales de clientes (máximo 6). Si la lista queda vacía,
            la sección se oculta en la tienda. No inventes comentarios: usa solo
            mensajes reales con permiso.
          </p>
          {testimonials.map((item, index) => (
            <div className="testimonial-edit" key={index}>
              <div className="form-grid">
                <label className="field">
                  <span>Nombre</span>
                  <input
                    value={item.name}
                    onChange={(event) =>
                      updateTestimonial(index, { name: event.target.value })
                    }
                    maxLength={60}
                    placeholder="Ej. Ana P."
                    required
                  />
                </label>
                <label className="field">
                  <span>Producto</span>
                  <input
                    value={item.product}
                    onChange={(event) =>
                      updateTestimonial(index, { product: event.target.value })
                    }
                    maxLength={80}
                    placeholder="Ej. KZ ZS10 Pro X"
                    required
                  />
                </label>
                <label className="field field--wide">
                  <span>Comentario corto</span>
                  <textarea
                    value={item.text}
                    onChange={(event) =>
                      updateTestimonial(index, { text: event.target.value })
                    }
                    maxLength={240}
                    rows={2}
                    placeholder="Texto corto del cliente"
                    required
                  />
                </label>
              </div>
              <button
                type="button"
                className="btn btn--danger btn--small"
                onClick={() => removeTestimonial(index)}
              >
                Quitar testimonio
              </button>
            </div>
          ))}
          <button
            type="button"
            className="btn btn--ghost btn--small"
            onClick={addTestimonial}
            disabled={testimonials.length >= 6}
          >
            + Agregar testimonio
          </button>
        </section>

        <div className="settings-actions">
          <button type="submit" className="btn btn--gold" disabled={saving}>
            {saving ? "Guardando…" : "Guardar ajustes"}
          </button>
          <button
            type="button"
            className="btn btn--ghost"
            onClick={rebuild}
            disabled={rebuilding}
          >
            {rebuilding ? "Iniciando…" : "Regenerar tienda ahora"}
          </button>
        </div>
      </form>

      <div className="editor-grid">
        <section className="card">
          <h2>Publicar versión</h2>
          <p className="muted">
            Versión actual: <strong>{settings?.site.version || "—"}</strong> ·{" "}
            {settings?.site.updatedAt || "sin fecha"}
          </p>

          <form onSubmit={publish} className="form">
            <div className="form-grid">
              <label className="field">
                <span>Nueva versión</span>
                <input
                  value={version}
                  onChange={(event) => setVersion(event.target.value)}
                  pattern="\d+\.\d+\.\d+"
                  required
                />
              </label>
              <label className="field field--wide">
                <span>Notas del cambio</span>
                <textarea
                  value={notes}
                  onChange={(event) => setNotes(event.target.value)}
                  maxLength={500}
                  rows={3}
                  placeholder="Ej. Nuevos audífonos y fotos actualizadas."
                />
              </label>
            </div>
            <button type="submit" className="btn btn--gold" disabled={publishing}>
              {publishing ? "Publicando…" : "Publicar y reconstruir"}
            </button>
          </form>

          <p className="muted small">
            Último build: {formatDate(settings?.build.lastTriggeredAt)}
            {settings?.build.lastTriggeredBy
              ? ` · ${settings.build.lastTriggeredBy}`
              : ""}
          </p>
        </section>

        <section className="card">
          <h2>Historial de versiones</h2>
          {releases.length === 0 ? (
            <p className="empty">Todavía no hay versiones publicadas desde el panel.</p>
          ) : (
            <ul className="release-list">
              {releases.map((release) => (
                <li key={release.id}>
                  <strong>{release.version}</strong>
                  <span>{formatDate(release.released_at)}</span>
                  {release.notes && <small>{release.notes}</small>}
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      <section className="card">
        <h2>Seguridad</h2>
        <p className="muted">Cambia la contraseña del administrador.</p>
        <form onSubmit={changePassword} className="form-grid form-grid--3">
          <label className="field">
            <span>Contraseña actual</span>
            <input
              type="password"
              value={currentPassword}
              onChange={(event) => setCurrentPassword(event.target.value)}
              autoComplete="current-password"
              required
            />
          </label>
          <label className="field">
            <span>Nueva contraseña</span>
            <input
              type="password"
              value={newPassword}
              onChange={(event) => setNewPassword(event.target.value)}
              autoComplete="new-password"
              minLength={8}
              required
            />
          </label>
          <label className="field">
            <span>Confirmar nueva contraseña</span>
            <input
              type="password"
              value={confirmPassword}
              onChange={(event) => setConfirmPassword(event.target.value)}
              autoComplete="new-password"
              minLength={8}
              required
            />
          </label>
          <button
            type="submit"
            className="btn btn--ghost"
            disabled={changingPassword}
          >
            {changingPassword ? "Cambiando…" : "Cambiar contraseña"}
          </button>
        </form>
      </section>
    </div>
  );
}
