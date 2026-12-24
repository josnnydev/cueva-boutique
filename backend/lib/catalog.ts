import { getSupabase, publicImageUrl } from "./supabase";
import { sha1Hex } from "./crypto";
import {
  sanitizeStoreContent,
  type StoreContent
} from "./content";

export type CatalogProduct = {
  id: string;
  slug: string;
  anchor: string;
  name: string;
  shortDescription: string | null;
  description: string | null;
  price: number;
  compareAtPrice: number | null;
  baseDiscount: number;
  badge: string | null;
  offerEligible: boolean;
  soldOut: boolean;
  stockQuantity: number;
  colors: string[];
  microphoneOption: boolean;
  sortOrder: number;
  updatedAt: string;
  category: { id: string; slug: string; name: string; sortOrder: number };
  image: {
    src: string;
    thumb: string;
    alt: string;
    width: number | null;
    height: number | null;
  } | null;
  images: Array<{
    src: string;
    thumb: string;
    alt: string;
    width: number | null;
    height: number | null;
  }>;
};

export type PublicCatalog = {
  site: {
    name: string;
    version: string;
    updatedAt: string;
    whatsapp: string;
    generalLink: string;
    instagramHandle: string;
    instagramUrl: string;
    locale: string;
    currency: string;
    currencySymbol: string;
  };
  dailyOffers: Record<string, unknown>;
  content: StoreContent;
  categories: Array<{ id: string; slug: string; name: string; count: number }>;
  products: CatalogProduct[];
  generatedAt: string;
};

const DEFAULT_DAILY_OFFERS = {
  enabled: true,
  count: 6,
  step: 0,
  highDiscount: 15,
  highCount: 3,
  lowDiscount: 10,
  startDate: "2026-10-31",
  seed: 484
};

function sanitizeDailyOffers(
  raw: Record<string, unknown>
): Record<string, unknown> {
  const offers: Record<string, unknown> = { ...DEFAULT_DAILY_OFFERS, ...raw };
  const clampInt = (value: unknown, fallback: number, min: number, max: number) => {
    const parsed = Math.round(Number(value));
    if (!Number.isFinite(parsed)) return fallback;
    return Math.min(max, Math.max(min, parsed));
  };

  offers.enabled = offers.enabled !== false;
  offers.count = clampInt(offers.count, DEFAULT_DAILY_OFFERS.count, 1, 12);
  offers.highCount = clampInt(
    offers.highCount,
    DEFAULT_DAILY_OFFERS.highCount,
    0,
    Number(offers.count)
  );
  offers.step = clampInt(offers.step, DEFAULT_DAILY_OFFERS.step, 0, 50);
  offers.highDiscount = clampInt(
    offers.highDiscount,
    DEFAULT_DAILY_OFFERS.highDiscount,
    0,
    90
  );
  offers.lowDiscount = clampInt(
    offers.lowDiscount,
    DEFAULT_DAILY_OFFERS.lowDiscount,
    0,
    Number(offers.highDiscount)
  );
  offers.seed = clampInt(offers.seed, DEFAULT_DAILY_OFFERS.seed, 1, 999999);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(offers.startDate))) {
    offers.startDate = DEFAULT_DAILY_OFFERS.startDate;
  }
  return offers;
}

function number(value: unknown, fallback = 0): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function sanitizeColors(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  const colors: string[] = [];
  for (const item of value) {
    const color = String(item ?? "").trim().slice(0, 30);
    if (!color) continue;
    const key = color.toLocaleLowerCase("es");
    if (seen.has(key)) continue;
    seen.add(key);
    colors.push(color);
  }
  return colors.slice(0, 12);
}

function settingObject(
  rows: Array<{ key: string; value: unknown }> | null | undefined,
  key: string
): Record<string, unknown> {
  const row = (rows || []).find((item) => item.key === key);
  return row && row.value && typeof row.value === "object"
    ? (row.value as Record<string, unknown>)
    : {};
}

export async function buildCatalog(): Promise<PublicCatalog> {
  const supabase = getSupabase();

  const [productsResult, categoriesResult, settingsResult, imagesResult] = await Promise.all([
    supabase
      .from("products")
      .select(
        "id, slug, legacy_anchor, name, short_description, description, price, compare_at_price, base_discount, badge, offer_eligible, sort_order, updated_at, is_active, stock_quantity, available_colors, microphone_option, category:categories(id, slug, name, sort_order, is_active)"
      )
      .order("sort_order", { ascending: true })
      .order("name", { ascending: true })
      .limit(1000),
    supabase
      .from("categories")
      .select("id, slug, name, sort_order")
      .eq("is_active", true)
      .order("sort_order", { ascending: true })
      .limit(100),
    supabase
      .from("settings")
      .select("key, value")
      .in("key", [
        "store",
        "daily_offers",
        "site",
        "shipping",
        "warranty",
        "testimonials"
      ])
      .limit(20),
    supabase
      .from("product_images")
      .select("product_id, storage_path, thumb_path, alt, width, height, is_primary, sort_order")
      .order("is_primary", { ascending: false })
      .order("sort_order", { ascending: true })
      .order("created_at", { ascending: true })
      .limit(5000)
  ]);

  if (productsResult.error) throw productsResult.error;
  if (categoriesResult.error) throw categoriesResult.error;
  if (settingsResult.error) throw settingsResult.error;
  if (imagesResult.error) throw imagesResult.error;

  const galleryByProduct = new Map<string, Array<Record<string, unknown>>>();
  for (const image of imagesResult.data || []) {
    const list = galleryByProduct.get(image.product_id) || [];
    list.push(image);
    galleryByProduct.set(image.product_id, list);
  }

  const activeCategories = new Set((categoriesResult.data || []).map((row) => row.slug));

  const isSoldOutRow = (row: any) =>
    row.is_active === false ||
    Math.max(0, Math.floor(number(row.stock_quantity, 0))) <= 0;

  const productRows = (productsResult.data || [])
    .filter((row: any) => row.category && activeCategories.has(row.category.slug))
    .sort((a: any, b: any) => {
      // Los agotados siempre van al final: primero en la vista general y
      // también al filtrar por categoría.
      const soldOutOrder = Number(isSoldOutRow(a)) - Number(isSoldOutRow(b));
      if (soldOutOrder !== 0) return soldOutOrder;
      const categoryOrder = number(a.category.sort_order) - number(b.category.sort_order);
      if (categoryOrder !== 0) return categoryOrder;
      const sortOrder = number(a.sort_order) - number(b.sort_order);
      if (sortOrder !== 0) return sortOrder;
      return String(a.name).localeCompare(String(b.name), "es");
    });

  const store = settingObject(settingsResult.data, "store");
  const site = settingObject(settingsResult.data, "site");
  const dailyOffers = sanitizeDailyOffers(
    settingObject(settingsResult.data, "daily_offers")
  );
  const content = sanitizeStoreContent({
    shipping: settingObject(settingsResult.data, "shipping"),
    warranty: settingObject(settingsResult.data, "warranty"),
    testimonials:
      (settingsResult.data || []).find((item) => item.key === "testimonials")
        ?.value ?? []
  });

  const counts = new Map<string, number>();
  for (const row of productRows) {
    const slug = String((row as any).category.slug);
    counts.set(slug, (counts.get(slug) || 0) + 1);
  }

  const categories = (categoriesResult.data || []).map((row) => ({
    id: row.id,
    slug: row.slug,
    name: row.name,
    count: counts.get(row.slug) || 0
  }));

  const products: CatalogProduct[] = productRows.map((row: any) => {
    const gallery = (galleryByProduct.get(row.id) || [])
      .map((image) => {
        const imageSrc = publicImageUrl(image.storage_path as string) || "";
        const imageThumb = publicImageUrl(image.thumb_path as string) || imageSrc;
        return {
          src: imageSrc,
          thumb: imageThumb,
          alt: String(image.alt || row.name),
          width: (image.width as number | null) ?? null,
          height: (image.height as number | null) ?? null
        };
      })
      .filter((image) => Boolean(image.src));

    const stockQuantity = Math.max(
      0,
      Math.floor(number(row.stock_quantity, 0))
    );

    return {
      id: row.id,
      slug: row.slug,
      anchor: row.legacy_anchor || `product-${row.slug}`,
      name: row.name,
      shortDescription: row.short_description,
      description: row.description,
      price: number(row.price),
      compareAtPrice:
        row.compare_at_price === null || row.compare_at_price === undefined
          ? null
          : number(row.compare_at_price),
      baseDiscount: number(row.base_discount),
      badge: row.badge,
      offerEligible: Boolean(row.offer_eligible),
      soldOut: row.is_active === false || stockQuantity <= 0,
      stockQuantity,
      colors: sanitizeColors(row.available_colors),
      microphoneOption: Boolean(row.microphone_option),
      sortOrder: number(row.sort_order),
      updatedAt: row.updated_at,
      category: {
        id: row.category.id,
        slug: row.category.slug,
        name: row.category.name,
        sortOrder: number(row.category.sort_order)
      },
      image: gallery[0] || null,
      images: gallery
    };
  });

  return {
    site: {
      name: String(store.name || "Cueva Boutique"),
      version: String(site.version || "1.5.0"),
      updatedAt: String(site.updatedAt || ""),
      whatsapp: String(store.whatsapp || ""),
      generalLink: String(store.generalLink || ""),
      instagramHandle: String(store.instagramHandle || ""),
      instagramUrl: String(store.instagramUrl || ""),
      locale: String(store.locale || "es-DO"),
      currency: String(store.currency || "DOP"),
      currencySymbol: String(store.currencySymbol || "$")
    },
    dailyOffers,
    content,
    categories,
    products,
    generatedAt: new Date().toISOString()
  };
}

export async function catalogEtag(catalog: PublicCatalog): Promise<string> {
  // generatedAt cambia en cada petición: no debe alterar el ETag.
  const { generatedAt: _generatedAt, ...stable } = catalog;
  return (await sha1Hex(JSON.stringify(stable))).slice(0, 24);
}

export function publicCatalogHeaders(etag: string): Record<string, string> {
  return {
    ETag: `"${etag}"`,
    // La tienda consulta el catálogo en vivo al cargar. Caché muy corta (15 s)
    // para que los cambios del admin se vean casi al instante sin castigar
    // Supabase; el cliente además pide el catálogo con cache: "no-store".
    "Cache-Control": "public, max-age=15, stale-while-revalidate=15",
    Vary: "Accept-Encoding"
  };
}
