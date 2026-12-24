export type ShippingZone = {
  name: string;
  cost: number | null;
  time: string;
};

export type ShippingSettings = {
  zones: ShippingZone[];
};

export type WarrantySettings = {
  claimHours: number;
};

export type Testimonial = {
  name: string;
  product: string;
  text: string;
};

export type StoreContent = {
  shipping: ShippingSettings;
  warranty: WarrantySettings;
  testimonials: Testimonial[];
};

export const DEFAULT_SHIPPING: ShippingSettings = {
  zones: [
    { name: "Santo Domingo", cost: null, time: "Ej. 24–48 horas" },
    { name: "Interior del país", cost: null, time: "Ej. 2–4 días laborables" }
  ]
};

export const DEFAULT_WARRANTY: WarrantySettings = {
  claimHours: 48
};

function cleanText(value: unknown, max: number): string {
  return String(value ?? "").trim().slice(0, max);
}

export function sanitizeShipping(raw: unknown): ShippingSettings {
  const source =
    raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const inputZones = Array.isArray(source.zones) ? source.zones : [];
  const zones: ShippingZone[] = [];

  for (const item of inputZones) {
    if (!item || typeof item !== "object") continue;
    const zone = item as Record<string, unknown>;
    const name = cleanText(zone.name, 60);
    if (!name) continue;

    const rawCost = zone.cost;
    const cost =
      rawCost === null || rawCost === undefined || rawCost === ""
        ? null
        : Number(rawCost);
    zones.push({
      name,
      cost:
        cost !== null && Number.isFinite(cost) && cost >= 0
          ? Math.round(cost * 100) / 100
          : null,
      time: cleanText(zone.time, 80)
    });
    if (zones.length >= 6) break;
  }

  return {
    zones: zones.length ? zones : DEFAULT_SHIPPING.zones.map((zone) => ({ ...zone }))
  };
}

export function sanitizeWarranty(raw: unknown): WarrantySettings {
  const source =
    raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const hours = Math.round(Number(source.claimHours));
  return {
    claimHours:
      Number.isFinite(hours) && hours >= 1 && hours <= 720
        ? hours
        : DEFAULT_WARRANTY.claimHours
  };
}

export function sanitizeTestimonials(raw: unknown): Testimonial[] {
  const source = Array.isArray(raw)
    ? raw
    : raw && typeof raw === "object" && Array.isArray((raw as Record<string, unknown>).items)
      ? ((raw as Record<string, unknown>).items as unknown[])
      : [];
  const items: Testimonial[] = [];

  for (const entry of source) {
    if (!entry || typeof entry !== "object") continue;
    const item = entry as Record<string, unknown>;
    const name = cleanText(item.name, 60);
    const product = cleanText(item.product, 80);
    const text = cleanText(item.text, 240);
    if (name.length < 2 || product.length < 2 || text.length < 5) continue;
    items.push({ name, product, text });
    if (items.length >= 6) break;
  }

  return items;
}

export function sanitizeStoreContent(raw: {
  shipping?: unknown;
  warranty?: unknown;
  testimonials?: unknown;
}): StoreContent {
  return {
    shipping: sanitizeShipping(raw.shipping),
    warranty: sanitizeWarranty(raw.warranty),
    testimonials: sanitizeTestimonials(raw.testimonials)
  };
}
