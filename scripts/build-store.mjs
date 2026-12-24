import fs from "node:fs/promises";
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createSupabaseClient } from "./supabase-client.mjs";
import { renderCategoryFilters, renderProductGrid, formatMoney } from "./render-card.mjs";

const root = path.resolve(fileURLToPath(new URL(".", import.meta.url)), "..");
const dist = path.join(root, "dist");
const imageDir = path.join(dist, "assets", "img", "productos");

const COPY_FILES = [
  "index.html",
  "offline.html",
  "manifest.webmanifest",
  "sw.js",
  "robots.txt",
  "sitemap.xml",
  "404.html"
];
const COPY_DIRS = ["css", "js", "assets"];
// Cloudflare Pages lee estos archivos desde el directorio de salida. Solo se
// copian en los builds de Cloudflare Pages (CF_PAGES=1).
const CLOUDFLARE_PAGES_FILES = ["_headers", "_redirects", "_routes.json"];

// Valores por defecto del CMS (coinciden con config/seed y con la tienda).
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

// Dominio público opcional (por ejemplo, el dominio propio en el futuro).
// Si no se define, se conserva el dominio que ya trae index.html.
const PUBLIC_SITE_URL = String(process.env.SITE_URL || process.env.PUBLIC_SITE_URL || "")
  .trim()
  .replace(/\/+$/, "");
const SITE_URL_ALIASES = ["https://cueva-boutique.pages.dev"];

function sanitizeDailyOffers(raw) {
  const offers = { ...DEFAULT_DAILY_OFFERS, ...(raw || {}) };
  const clampInt = (value, fallback, min, max) => {
    const parsed = Math.round(Number(value));
    if (!Number.isFinite(parsed)) return fallback;
    return Math.min(max, Math.max(min, parsed));
  };

  offers.enabled = offers.enabled !== false;
  offers.count = clampInt(offers.count, DEFAULT_DAILY_OFFERS.count, 1, 12);
  offers.highCount = clampInt(offers.highCount, DEFAULT_DAILY_OFFERS.highCount, 0, offers.count);
  offers.step = clampInt(offers.step, DEFAULT_DAILY_OFFERS.step, 0, 50);
  offers.highDiscount = clampInt(offers.highDiscount, DEFAULT_DAILY_OFFERS.highDiscount, 0, 90);
  offers.lowDiscount = clampInt(
    offers.lowDiscount,
    DEFAULT_DAILY_OFFERS.lowDiscount,
    0,
    offers.highDiscount
  );
  offers.seed = clampInt(offers.seed, DEFAULT_DAILY_OFFERS.seed, 1, 999999);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(offers.startDate))) {
    offers.startDate = DEFAULT_DAILY_OFFERS.startDate;
  }
  return offers;
}

function sanitizeColors(value) {
  if (!Array.isArray(value)) return [];
  const seen = new Set();
  const colors = [];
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

function cleanText(value, max) {
  return String(value ?? "").trim().slice(0, max);
}

function sanitizeStoreContent({ shipping, warranty, testimonials }) {
  const rawZones =
    shipping && typeof shipping === "object" && Array.isArray(shipping.zones)
      ? shipping.zones
      : [];
  const zones = [];
  for (const item of rawZones) {
    if (!item || typeof item !== "object") continue;
    const name = cleanText(item.name, 60);
    if (!name) continue;
    const rawCost = item.cost;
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
      time: cleanText(item.time, 80)
    });
    if (zones.length >= 6) break;
  }
  const fallbackZones = [
    { name: "Santo Domingo", cost: null, time: "Ej. 24–48 horas" },
    { name: "Interior del país", cost: null, time: "Ej. 2–4 días laborables" }
  ];

  const rawHours = Math.round(
    Number(warranty && typeof warranty === "object" ? warranty.claimHours : 48)
  );
  const claimHours =
    Number.isFinite(rawHours) && rawHours >= 1 && rawHours <= 720 ? rawHours : 48;

  const rawTestimonials = Array.isArray(testimonials)
    ? testimonials
    : testimonials &&
        typeof testimonials === "object" &&
        Array.isArray(testimonials.items)
      ? testimonials.items
      : [];
  const items = [];
  for (const entry of rawTestimonials) {
    if (!entry || typeof entry !== "object") continue;
    const name = cleanText(entry.name, 60);
    const product = cleanText(entry.product, 80);
    const text = cleanText(entry.text, 240);
    if (name.length < 2 || product.length < 2 || text.length < 5) continue;
    items.push({ name, product, text });
    if (items.length >= 6) break;
  }

  return {
    shipping: { zones: zones.length ? zones : fallbackZones },
    warranty: { claimHours },
    testimonials: items
  };
}

function applySiteUrl(text) {
  if (!PUBLIC_SITE_URL) return text;
  let result = text;
  for (const alias of SITE_URL_ALIASES) {
    result = result.split(alias).join(PUBLIC_SITE_URL);
  }
  return result;
}

function log(message) {
  console.log(`[build-store] ${message}`);
}

// Descarga en paralelo con un límite: suficiente para tumbar la latencia de
// Storage sin abrir cien conexiones a la vez.
async function mapLimit(items, limit, mapper) {
  const results = new Array(items.length);
  let next = 0;

  async function worker() {
    while (next < items.length) {
      const index = next++;
      results[index] = await mapper(items[index], index);
    }
  }

  const workers = Array.from(
    { length: Math.min(Math.max(1, limit), items.length) },
    () => worker()
  );
  await Promise.all(workers);
  return results;
}

function supabaseKey() {
  return String(
    process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY || ""
  ).trim();
}

async function copyBase() {
  await fs.rm(dist, { recursive: true, force: true });
  await fs.mkdir(dist, { recursive: true });

  for (const file of COPY_FILES) {
    const source = path.join(root, file);
    if (existsSync(source)) {
      await fs.copyFile(source, path.join(dist, file));
    }
  }

  for (const dir of COPY_DIRS) {
    const source = path.join(root, dir);
    if (existsSync(source)) {
      await fs.cp(source, path.join(dist, dir), { recursive: true });
    }
  }

  if (process.env.CF_PAGES === "1") {
    for (const file of CLOUDFLARE_PAGES_FILES) {
      const source = path.join(root, file);
      if (existsSync(source)) {
        await fs.copyFile(source, path.join(dist, file));
      }
    }
    log("Archivos de Cloudflare Pages copiados a dist/.");
  }

  await fs.mkdir(imageDir, { recursive: true });

  // Los PNG de assets/img/productos son los originales de diseño (~11 MB).
  // La tienda solo usa los WebP generados, así que no se publican.
  const images = await fs.readdir(imageDir).catch(() => []);
  const originals = images.filter((name) => name.toLowerCase().endsWith(".png"));
  await Promise.all(
    originals.map((name) => fs.rm(path.join(imageDir, name), { force: true }))
  );
  if (originals.length) {
    log(`${originals.length} PNG originales omitidos del despliegue.`);
  }
}

function publicStorageUrl(base, storagePath) {
  const encoded = String(storagePath)
    .split("/")
    .map((part) => encodeURIComponent(part))
    .join("/");
  return `${base.replace(/\/+$/, "")}/storage/v1/object/public/product-images/${encoded}`;
}

async function mirrorImage(base, storagePath, slug, kind, hasThumb, key = slug) {
  if (!storagePath) return null;

  const fileName = kind === "thumb" ? `${key}-thumb.webp` : `${key}.webp`;
  const target = path.join(imageDir, fileName);
  const relative = `assets/img/productos/${fileName}`;

  if (kind === "thumb" && !hasThumb && existsSync(path.join(imageDir, `${key}.webp`))) {
    return `assets/img/productos/${key}.webp`;
  }

  try {
    const response = await fetch(publicStorageUrl(base, storagePath), {
      signal: AbortSignal.timeout(20000)
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const buffer = Buffer.from(await response.arrayBuffer());
    await fs.writeFile(target, buffer);
    return relative;
  } catch (error) {
    if (existsSync(target)) return relative;
    const fullLocal = path.join(imageDir, `${key}.webp`);
    if (existsSync(fullLocal)) return `assets/img/productos/${key}.webp`;
    log(`No se pudo copiar ${storagePath}: ${error.message}. Se usará la URL remota.`);
    return publicStorageUrl(base, storagePath);
  }
}

function formatDateDisplay(value) {
  const match = String(value || "").match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return "";
  return `${match[3]}/${match[2]}/${match[1]}`;
}

async function updateRuntimeConfig({ store, site, offers, content }) {
  const file = path.join(dist, "js", "config.js");
  if (!existsSync(file)) return;

  let text = await fs.readFile(file, "utf8");
  const asString = (value) => JSON.stringify(String(value ?? ""));

  const scalar = (key, value) => {
    if (value === undefined || value === null || value === "") return;
    const pattern = new RegExp(`(\\b${key}:\\s*)"[^"]*"`);
    text = text.replace(pattern, `$1${asString(value)}`);
  };

  scalar("storeName", store.name);
  scalar("version", site.version);
  scalar("updatedAt", site.updatedAt);
  scalar("whatsappNumber", store.whatsapp);
  scalar("generalLink", store.generalLink);
  scalar("instagramHandle", store.instagramHandle);
  scalar("instagramUrl", store.instagramUrl);
  scalar("locale", store.locale);
  scalar("currency", store.currency);
  scalar("currencySymbol", store.currencySymbol);

  if (offers && Object.keys(offers).length) {
    const block = Object.keys(offers)
      .map((key) => `    ${key}: ${JSON.stringify(offers[key])}`)
      .join(",\n");
    text = text.replace(/dailyOffers:\s*\{[\s\S]*?\n  \}/, `dailyOffers: {\n${block}\n  }`);
  }

  if (content) {
    const serialized = JSON.stringify(content, null, 2)
      .split("\n")
      .map((line, index) => (index === 0 ? `  content: ${line}` : `  ${line}`))
      .join("\n");
    text = text.replace(/content:\s*\{[\s\S]*?\n  \}/, serialized);
  }

  // Puntos Cueva: config/puntos.json es la fuente única de verdad.
  try {
    const puntos = JSON.parse(
      await fs.readFile(path.join(root, "config", "puntos.json"), "utf8")
    );
    const block = Object.keys(puntos)
      .map((key) => `    ${key}: ${JSON.stringify(puntos[key])}`)
      .join(",\n");
    text = text.replace(/puntos:\s*\{[\s\S]*?\n  \}/, `puntos: {\n${block}\n  }`);
  } catch (error) {
    log(`No se pudo leer config/puntos.json: ${error.message}`);
  }

  await fs.writeFile(file, text, "utf8");
  log("Configuración de la tienda sincronizada con Supabase.");
}

function updateJsonLd(html, products, canonical) {
  const match = html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/);
  if (!match) return html;

  try {
    const data = JSON.parse(match[1]);
    const itemList = (data["@graph"] || []).find((node) => node["@type"] === "ItemList");
    if (!itemList) return html;

    const storeNode = (data["@graph"] || []).find(
      (node) => node["@type"] === "ElectronicsStore"
    );
    const prices = products
      .map((product) => Number(product.price))
      .filter((price) => Number.isFinite(price) && price > 0);
    if (storeNode && prices.length) {
      const symbol = products.find((product) => product.currencySymbol)?.currencySymbol || "$";
      storeNode.priceRange = `${formatMoney(Math.min(...prices), symbol)} - ${formatMoney(
        Math.max(...prices),
        symbol
      )}`;
    }

    itemList.numberOfItems = products.length;
    itemList.itemListElement = products.map((product, index) => {
      const gallery = (
        Array.isArray(product.images) && product.images.length
          ? product.images.map((image) => image.src)
          : [product.imageSrc]
      ).filter(Boolean);
      const absoluteImages = gallery.map((source) =>
        /^https?:\/\//.test(source) ? source : new URL(source, canonical).href
      );

      return {
        "@type": "ListItem",
        position: index + 1,
        item: {
          "@type": "Product",
          name: product.name,
          image: absoluteImages.length === 1 ? absoluteImages[0] : absoluteImages,
          description: product.shortDescription,
          category: product.categoryName,
          brand: {
            "@type": "Brand",
            name: product.name.split(/\s+/)[0] || "Cueva Boutique"
          },
          offers: {
            "@type": "Offer",
            price: Number(product.price),
            priceCurrency: product.currency || "DOP",
            availability: product.soldOut
              ? "https://schema.org/OutOfStock"
              : "https://schema.org/InStock",
            url: new URL(`#${product.anchor}`, canonical).href
          }
        }
      };
    });

    const serialized = JSON.stringify(data, null, 2);
    return html.replace(match[0], `<script type="application/ld+json">\n${serialized}\n</script>`);
  } catch (error) {
    log(`No se pudo actualizar JSON-LD: ${error.message}`);
    return html;
  }
}

async function generateCatalog() {
  const url = process.env.SUPABASE_URL;
  const key = supabaseKey();

  if (!url || !key) {
    log("Sin SUPABASE_URL o SUPABASE_SECRET_KEY: se publica la tienda actual sin regenerar tarjetas.");
    return;
  }

  const supabase = createSupabaseClient(url, key);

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
      .select("slug, name, sort_order")
      .eq("is_active", true)
      .order("sort_order", { ascending: true })
      .limit(100),
    supabase
      .from("settings")
      .select("key,value")
      .in("key", ["store", "site", "daily_offers", "shipping", "warranty", "testimonials"])
      .limit(10),
    supabase
      .from("product_images")
      .select("id,product_id,storage_path,thumb_path,alt,width,height,is_primary,sort_order")
      .order("is_primary", { ascending: false })
      .order("sort_order", { ascending: true })
      .order("created_at", { ascending: true })
      .limit(5000)
  ]);

  if (productsResult.error) throw productsResult.error;
  if (categoriesResult.error) throw categoriesResult.error;
  if (settingsResult.error) throw settingsResult.error;
  if (imagesResult.error) throw imagesResult.error;

  const galleryByProduct = new Map();
  for (const image of imagesResult.data || []) {
    const list = galleryByProduct.get(image.product_id) || [];
    list.push(image);
    galleryByProduct.set(image.product_id, list);
  }

  const rows = (productsResult.data || [])
    .filter((row) => row.category && row.category.is_active !== false)
    .sort((a, b) => {
      const isSoldOut = (row) =>
        row.is_active === false ||
        Math.max(0, Math.floor(Number(row.stock_quantity ?? 0))) <= 0;
      const soldOutOrder = Number(isSoldOut(a)) - Number(isSoldOut(b));
      if (soldOutOrder !== 0) return soldOutOrder;
      const categoryOrder = Number(a.category.sort_order || 0) - Number(b.category.sort_order || 0);
      if (categoryOrder !== 0) return categoryOrder;
      const sortOrder = Number(a.sort_order || 0) - Number(b.sort_order || 0);
      if (sortOrder !== 0) return sortOrder;
      return String(a.name).localeCompare(String(b.name), "es");
    });
  if (!rows.length) {
    log("El catálogo está vacío: se conserva la tienda actual para no publicar una tienda sin productos.");
    return;
  }

  const storeRow = (settingsResult.data || []).find((row) => row.key === "store");
  const siteRow = (settingsResult.data || []).find((row) => row.key === "site");
  const offersRow = (settingsResult.data || []).find((row) => row.key === "daily_offers");
  const settingValue = (key) =>
    (settingsResult.data || []).find((row) => row.key === key)?.value;
  const hasContentSettings = ["shipping", "warranty", "testimonials"].some(
    (key) => settingValue(key) !== undefined
  );
  const content = sanitizeStoreContent({
    shipping: settingValue("shipping"),
    warranty: settingValue("warranty"),
    testimonials: settingValue("testimonials")
  });
  const store = (storeRow?.value || {});
  const site = (siteRow?.value || {});
  const rawOffers =
    offersRow?.value && typeof offersRow.value === "object" ? offersRow.value : {};
  const offers = sanitizeDailyOffers(rawOffers);
  const currencySymbol = store.currencySymbol || "$";

  const products = await mapLimit(rows, 8, async (row) => {
    const galleryRows = galleryByProduct.get(row.id) || [];

    const gallery = (
      await mapLimit(galleryRows, 4, async (image) => {
        // El id de la foto forma parte del nombre: si cambia la principal,
        // la URL cambia y los navegadores no siguen mostrando la foto anterior.
        const key = `${row.slug}-${String(image.id).slice(0, 8)}`;
        const [full, thumb] = await Promise.all([
          mirrorImage(
            url,
            image.storage_path,
            row.slug,
            "full",
            Boolean(image.thumb_path),
            key
          ),
          image.thumb_path
            ? mirrorImage(url, image.thumb_path, row.slug, "thumb", true, key)
            : null
        ]);

        if (!full) return null;
        return {
          src: full,
          thumb: thumb || full,
          alt: image.alt || row.name,
          width: image.width || 480,
          height: image.height || 480
        };
      })
    ).filter(Boolean);

    if (!gallery.length) {
      log(`El producto ${row.slug} no tiene fotos; se usará la imagen de la tienda.`);
    }

    const primary = gallery[0];
    const stockQuantity = Math.max(
      0,
      Math.floor(Number(row.stock_quantity ?? 0))
    );

    return {
      slug: row.slug,
      anchor: row.legacy_anchor || `product-${row.slug}`,
      name: row.name,
      shortDescription: row.short_description || "",
      price: Number(row.price),
      compareAtPrice:
        row.compare_at_price === null || row.compare_at_price === undefined
          ? null
          : Number(row.compare_at_price),
      baseDiscount: Number(row.base_discount || 0),
      badge: row.badge || "",
      categorySlug: row.category.slug,
      categoryName: row.category.name,
      offerEligible: Boolean(row.offer_eligible),
      soldOut: row.is_active === false || stockQuantity <= 0,
      stockQuantity,
      colors: sanitizeColors(row.available_colors),
      microphoneOption: Boolean(row.microphone_option),
      images: gallery,
      imageSrc: primary?.src || "assets/img/logo-cueva.webp",
      imageThumb: primary?.thumb || primary?.src || "assets/img/logo-cueva.webp",
      imageAlt: primary?.alt || row.name,
      imageWidth: primary?.width || 480,
      imageHeight: primary?.height || 480,
      currencySymbol,
      currency: store.currency || "DOP"
    };
  });

  const indexPath = path.join(dist, "index.html");
  let html = applySiteUrl(await fs.readFile(indexPath, "utf8"));

  const marker = '<div class="product-grid" id="product-grid">';
  const start = html.indexOf(marker);
  const emptyMarker = '<p class="catalog__empty"';
  const emptyIndex = html.indexOf(emptyMarker, start);

  if (start === -1 || emptyIndex === -1) {
    log("No se encontró el grid de productos: se conserva el HTML actual.");
    return;
  }

  const gridClose = html.lastIndexOf("</div>", emptyIndex);
  const gridHtml = renderProductGrid(products);
  html =
    html.slice(0, start + marker.length) +
    "\n" +
    gridHtml +
    "\n        " +
    html.slice(gridClose);

  // Regenera los botones de categorías desde Supabase. Así cualquier
  // categoría nueva o renombrada (por ejemplo, Perfumes) aparece en los
  // filtros sin tener que editar index.html a mano. Se conserva el orden
  // actual de los botones y las categorías nuevas se añaden al final.
  const filtersStartMarker =
    '<div class="filters" role="group" aria-label="Filtrar productos">';
  const filtersStart = html.indexOf(filtersStartMarker);
  const filtersClose =
    filtersStart === -1 ? -1 : html.indexOf("</div>", filtersStart);
  if (filtersStart !== -1 && filtersClose !== -1) {
    const currentButtons = html.slice(
      filtersStart + filtersStartMarker.length,
      filtersClose
    );
    const currentOrder = [];
    const filterPattern = /data-filter="([^"]+)"/g;
    let filterMatch;
    while ((filterMatch = filterPattern.exec(currentButtons))) {
      const slug = filterMatch[1];
      if (slug !== "all" && !slug.startsWith("desc-") && !currentOrder.includes(slug)) {
        currentOrder.push(slug);
      }
    }

    const productCountByCategory = new Map();
    for (const row of rows) {
      const slug = row.category.slug;
      productCountByCategory.set(slug, (productCountByCategory.get(slug) || 0) + 1);
    }

    const visibleCategories = (categoriesResult.data || []).filter(
      (category) => (productCountByCategory.get(category.slug) || 0) > 0
    );
    const remaining = new Map(
      visibleCategories.map((category) => [category.slug, category])
    );
    const orderedCategories = [];
    for (const slug of currentOrder) {
      const category = remaining.get(slug);
      if (!category) continue;
      orderedCategories.push(category);
      remaining.delete(slug);
    }
    for (const category of visibleCategories) {
      if (!remaining.has(category.slug)) continue;
      orderedCategories.push(category);
      remaining.delete(category.slug);
    }

    const categoryButtons = renderCategoryFilters(orderedCategories);
    const filtersHtml = [
      '          <button class="filter is-active" type="button" data-filter="all" aria-pressed="true">Todo</button>',
      ...(categoryButtons ? [categoryButtons] : []),
      `          <button class="filter filter--flash" type="button" data-filter="desc-${offers.highDiscount}" aria-pressed="false">−${offers.highDiscount}%</button>`,
      `          <button class="filter filter--flash" type="button" data-filter="desc-${offers.lowDiscount}" aria-pressed="false">−${offers.lowDiscount}%</button>`
    ].join("\n");
    html =
      html.slice(0, filtersStart + filtersStartMarker.length) +
      "\n" +
      filtersHtml +
      "\n        " +
      html.slice(filtersClose);
  }

  const canonicalMatch = html.match(/<link rel="canonical" href="([^"]+)"/);
  const canonical = canonicalMatch?.[1] || "https://cueva-boutique.pages.dev/";
  html = updateJsonLd(html, products, canonical);

  const version = String(site.version || "1.5.0");
  const updatedAt = formatDateDisplay(String(site.updatedAt || "")) || "";

  html = html.replace(
    /(<span data-site-version>)[^<]*(<\/span>)/,
    `$1${version}$2`
  );
  html = html.replace(
    /(<span data-site-updated>)[^<]*(<\/span>)/,
    `$1${updatedAt}$2`
  );
  // Sella CSS/JS con el build actual para que el navegador no reutilice una
  // versión anterior durante los 7 días de caché estática.
  const assetStamp = Date.now().toString(36);
  html = html.replace(/\?v=[\d.]+/g, `?v=${version}-${assetStamp}`);

  await updateRuntimeConfig({ store, site, offers, content: hasContentSettings ? content : null });

  await fs.writeFile(indexPath, html, "utf8");

  const today = new Date().toISOString().slice(0, 10);
  const sitemapPath = path.join(dist, "sitemap.xml");
  if (existsSync(sitemapPath)) {
    const sitemap = applySiteUrl(await fs.readFile(sitemapPath, "utf8"));
    await fs.writeFile(
      sitemapPath,
      sitemap.replace(/<lastmod>[^<]*<\/lastmod>/, `<lastmod>${today}</lastmod>`),
      "utf8"
    );
  }

  const robotsPath = path.join(dist, "robots.txt");
  if (existsSync(robotsPath)) {
    const robots = applySiteUrl(await fs.readFile(robotsPath, "utf8"));
    await fs.writeFile(robotsPath, robots, "utf8");
  }

  log(`Catálogo generado: ${products.length} productos · versión ${version}.`);
}

// Cada despliegue estrena nombre de caché. Así el SW nuevo toma el control,
// elimina las cachés viejas y no deja imágenes o CSS atrapados en la versión
// anterior. El sello cambia aunque solo cambien productos, no la versión.
async function stampServiceWorker() {
  const swPath = path.join(dist, "sw.js");
  if (!existsSync(swPath)) return;

  const stamp = Date.now().toString(36);
  const source = await fs.readFile(swPath, "utf8");
  await fs.writeFile(
    swPath,
    source.replace(/__CACHE_VERSION__/g, stamp),
    "utf8"
  );
  log(`Service worker versionado: ${stamp}.`);
}

// La tienda usa el mismo renderizador de tarjetas en el build (HTML/SEO) y en
// el navegador (catálogo en vivo). Se genera una versión clásica para que
// js/live-catalog.js no duplique el HTML de las tarjetas.
async function writeBrowserRenderer() {
  const source = await fs.readFile(path.join(root, "scripts", "render-card.mjs"), "utf8");
  const body = source.replace(/^export\s+/gm, "");
  const browserSource = `/* Generado por scripts/build-store.mjs desde scripts/render-card.mjs. No editar aquí. */
(function () {
  "use strict";
${body}
  window.CuevaCardRenderer = { escapeHtml, formatMoney, renderProductCard, renderProductGrid, renderCategoryFilters, mapCatalogProduct };
})();
`;
  await fs.writeFile(path.join(dist, "js", "render-card.js"), browserSource, "utf8");
}

async function main() {
  await copyBase();
  await writeBrowserRenderer();
  await stampServiceWorker();
  try {
    await generateCatalog();
  } catch (error) {
    log(`No se pudo regenerar el catálogo (${error.message}). Se publica la tienda actual.`);
  }
  log("Tienda copiada a dist/.");
}

main().catch((error) => {
  console.error("[build-store] Error fatal:", error);
  process.exitCode = 1;
});
