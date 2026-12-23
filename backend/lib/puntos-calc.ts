import { PUNTOS_CONFIG, type PuntosConfig } from "./puntos-config";

export type OfferProduct = {
  id: string;
  name: string;
  price: number;
  compareAtPrice: number | null;
  baseDiscount: number;
  offerEligible: boolean;
  soldOut?: boolean;
  sortOrder: number;
  category: { sortOrder: number };
};

export type DailyOfferSettings = {
  enabled?: unknown;
  count?: unknown;
  step?: unknown;
  highDiscount?: unknown;
  highCount?: unknown;
  lowDiscount?: unknown;
  startDate?: unknown;
  seed?: unknown;
};

export type DailyPick = { id: string; discount: number };

export function roundMoney(value: number): number {
  return Math.round((Number(value) + Number.EPSILON) * 100) / 100;
}

function number(value: unknown, fallback = 0): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

/**
 * Deja el teléfono en el formato único del programa: 10 dígitos.
 * Acepta 809/829/849 con guiones, espacios o el prefijo de país 1.
 */
export function normalizarTelefono(value: unknown): string | null {
  let digits = String(value ?? "").replace(/\D/g, "");
  if (digits.length === 11 && digits.startsWith("1")) {
    digits = digits.slice(1);
  }
  if (digits.length !== PUNTOS_CONFIG.telefonoLongitud) return null;
  if (!PUNTOS_CONFIG.telefonoPrefijos.includes(digits.slice(0, 3))) return null;
  return digits;
}

export function calcularPuntosGanados(
  total: number,
  config: PuntosConfig = PUNTOS_CONFIG
): number {
  const base = Math.max(0, Number(total) || 0);
  return Math.floor(base / config.puntosPorCada);
}

export function calcularCanje(
  subtotal: number,
  disponible: number,
  config: PuntosConfig = PUNTOS_CONFIG
): { puntos: number; descuento: number } {
  if (subtotal <= 0 || disponible < config.puntosCanje) {
    return { puntos: 0, descuento: 0 };
  }
  return {
    puntos: config.puntosCanje,
    descuento: roundMoney(Math.min(config.descuentoCanje, subtotal))
  };
}

export function precioConDescuento(
  basePrice: number,
  discount: number
): number {
  const base = Math.max(0, Number(basePrice) || 0);
  const percent = Math.max(0, Math.min(100, Number(discount) || 0));
  return percent > 0
    ? roundMoney(base * (1 - percent / 100))
    : roundMoney(base);
}

export function ordenarProductos<T extends OfferProduct>(products: T[]): T[] {
  return products.slice().sort((a, b) => {
    const categoryOrder =
      number(a.category?.sortOrder) - number(b.category?.sortOrder);
    if (categoryOrder !== 0) return categoryOrder;
    const sortOrder = number(a.sortOrder) - number(b.sortOrder);
    if (sortOrder !== 0) return sortOrder;
    return String(a.name).localeCompare(String(b.name), "es");
  });
}

/** Generador idéntico al de la tienda: mismo resultado en cliente y servidor. */
function seededRandom(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffleWithSeed<T>(list: T[], seed: number): T[] {
  const arr = list.slice();
  const random = seededRandom(seed);
  for (let i = arr.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    const swap = arr[i];
    arr[i] = arr[j];
    arr[j] = swap;
  }
  return arr;
}

function datePartsInSantoDomingo(date: Date): {
  year: number;
  month: number;
  day: number;
} {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Santo_Domingo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
  }).formatToParts(date);

  const get = (type: string) => Number(parts.find((part) => part.type === type)?.value);
  return { year: get("year"), month: get("month"), day: get("day") };
}

function parseDateKey(value: unknown): { year: number; month: number; day: number } {
  const match = String(value ?? "").match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) {
    return { year: 2026, month: 10, day: 31 };
  }
  return {
    year: Number(match[1]),
    month: Number(match[2]),
    day: Number(match[3])
  };
}

function dayNumberInSantoDomingo(now: Date, startDate: unknown): number {
  const start = parseDateKey(startDate);
  const today = datePartsInSantoDomingo(now);
  const startUtc = Date.UTC(start.year, start.month - 1, start.day);
  const todayUtc = Date.UTC(today.year, today.month - 1, today.day);
  return Math.max(0, Math.round((todayUtc - startUtc) / 86400000));
}

/**
 * Elige los productos con oferta flash del día con el mismo algoritmo que
 * `js/app.js`. Solo entran productos elegibles; quedan fuera las ofertas
 * permanentes (precio anterior sin descuento de catálogo).
 */
export function elegirOfertasDelDia(
  products: OfferProduct[],
  settings: DailyOfferSettings,
  now: Date = new Date()
): DailyPick[] {
  const enabled = settings.enabled !== false;
  if (!enabled) return [];

  const ordered = ordenarProductos(products);
  const eligible = ordered.filter(
    (product) =>
      product.soldOut !== true &&
      !(
        product.compareAtPrice !== null &&
        product.compareAtPrice !== undefined &&
        number(product.baseDiscount) === 0
      ) &&
      product.offerEligible !== false
  );

  if (!eligible.length) return [];

  const seed = number(settings.seed, 484) || 1;
  const count = Math.min(
    Math.max(1, number(settings.count, 6)),
    eligible.length
  );
  const step = Math.max(count + 1, number(settings.step, 0));
  const day = dayNumberInSantoDomingo(now, settings.startDate);
  const start = (day * step) % eligible.length;
  const permutation = shuffleWithSeed(eligible, seed);

  let picks: OfferProduct[] = [];
  for (let i = 0; i < count; i += 1) {
    picks.push(permutation[(start + i) % permutation.length]);
  }

  const shift = count ? day % count : 0;
  picks = picks.slice(shift).concat(picks.slice(0, shift));

  const highCount = Math.min(
    Math.max(0, number(settings.highCount, 3)),
    count
  );

  return picks.map((product, index) => ({
    id: product.id,
    discount:
      index < highCount
        ? number(settings.highDiscount, 15)
        : number(settings.lowDiscount, 10)
  }));
}
