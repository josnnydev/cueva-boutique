import test from "node:test";
import assert from "node:assert/strict";
import { formatMoney, mapCatalogProduct, renderCategoryFilters, renderProductCard, stockLabel } from "../scripts/render-card.mjs";

const base = {
  anchor: "product-kz-zs10-pro-x",
  slug: "kz-zs10-pro-x",
  name: "KZ ZS10 Pro X",
  shortDescription: "Híbrido de 1 driver dinámico + 4 balanced armatures.",
  price: 2250,
  compareAtPrice: null,
  baseDiscount: 0,
  badge: "Favorito",
  categorySlug: "audifonos",
  categoryName: "Audífonos",
  offerEligible: true,
  imageSrc: "assets/img/productos/kz-zs10-pro-x.webp",
  imageThumb: "assets/img/productos/kz-zs10-pro-x.webp",
  imageAlt: "Audífonos KZ ZS10 Pro X",
  imageWidth: 268,
  imageHeight: 480
};

test("renderProductCard conserva el contrato de js/app.js", () => {
  const html = renderProductCard(base);

  for (const attribute of [
    "data-product-card",
    'data-name="KZ ZS10 Pro X"',
    'data-price="2250"',
    'data-discount="0"',
    'data-category="audifonos"',
    "data-add-to-cart",
    "data-share-product",
    'id="product-kz-zs10-pro-x"',
    'data-price-now',
    'data-price-old'
  ]) {
    assert.ok(html.includes(attribute), `Falta ${attribute}`);
  }

  assert.ok(html.includes("$2,250"), "El precio debe mostrarse formateado.");
  assert.ok(html.includes("product-card__tag"), "Debe conservar la etiqueta.");
});

test("una oferta permanente marca el producto y oculta el descuento diario", () => {
  const html = renderProductCard({
    ...base,
    compareAtPrice: 1550,
    offerEligible: false
  });

  assert.ok(html.includes("data-permanent-offer"));
  assert.ok(html.includes('data-offer-eligible="false"'));
  assert.ok(html.includes('data-old-price="1550"'));
});

test("un descuento base muestra el badge de porcentaje", () => {
  const html = renderProductCard({ ...base, baseDiscount: 15 });
  assert.ok(html.includes("−15%"));
  assert.ok(html.includes('data-base-discount="15"'));
});

test("escapeHtml evita inyección en nombres y descripciones", () => {
  const html = renderProductCard({
    ...base,
    name: 'Producto <script>alert("x")</script>',
    shortDescription: "A & B"
  });

  assert.ok(!html.includes("<script>alert"));
  assert.ok(html.includes("&lt;script&gt;"));
  assert.ok(html.includes("A &amp; B"));
});

test("formatMoney usa el símbolo y separadores locales", () => {
  assert.equal(formatMoney(2250), "$2,250");
  assert.equal(formatMoney(1250.5), "$1,250.50");
});

test("la galería incluye todas las fotos con la principal primero", () => {
  const html = renderProductCard({
    ...base,
    images: [
      { src: "assets/img/productos/a.webp", thumb: "assets/img/productos/a-thumb.webp", alt: "A", width: 480, height: 480 },
      { src: "assets/img/productos/b.webp", thumb: "assets/img/productos/b-thumb.webp", alt: "B", width: 480, height: 480 },
      { src: "assets/img/productos/c.webp", thumb: "assets/img/productos/c-thumb.webp", alt: "C", width: 480, height: 480 }
    ]
  });

  assert.equal((html.match(/data-gallery-slide\s/g) || []).length, 3);
  assert.ok(html.includes("data-gallery-prev"));
  assert.ok(html.includes("data-gallery-next"));
  assert.ok(html.includes(">1 / 3</span>"));
  assert.equal((html.match(/data-gallery-open/g) || []).length, 1);
});

test("la primera imagen es prioritaria y el resto carga en lazy", () => {
  const gallery = [
    {
      src: "assets/img/productos/a.webp",
      thumb: "assets/img/productos/a-thumb.webp",
      alt: "A",
      width: 1200,
      height: 1200
    }
  ];

  const first = renderProductCard({ ...base, images: gallery }, 0);
  assert.ok(first.includes('loading="eager"'));
  assert.ok(first.includes('fetchpriority="high"'));
  assert.ok(first.includes('srcset="assets/img/productos/a-thumb.webp 480w, assets/img/productos/a.webp 1200w"'));
  assert.ok(first.includes("sizes="));

  const later = renderProductCard({ ...base, images: gallery }, 4);
  assert.ok(later.includes('loading="lazy"'));
  assert.ok(!later.includes("fetchpriority"));
});

test("un producto agotado se muestra con cartel y sin selector ni botón de compra", () => {
  const html = renderProductCard({ ...base, soldOut: true, stockQuantity: 0 });

  assert.ok(html.includes("data-sold-out"));
  assert.ok(html.includes('data-offer-eligible="false"'));
  assert.ok(html.includes("is-sold-out"));
  assert.ok(html.includes("product-card__badge--soldout"));
  assert.ok(html.includes(">Agotado</span>"));
  assert.ok(!html.includes("data-add-to-cart"));
  assert.ok(!html.includes("data-product-options"));
  assert.ok(!html.includes("data-card-qty"));
  assert.ok(!html.includes(">Agotado</button>"));
  assert.ok(html.includes("data-share-product"));
  assert.ok(html.includes("product-card__actions--single"));
});

test("stockLabel muestra Disponible para 99 y Quedan X para stock real bajo", () => {
  assert.equal(stockLabel(99), "Disponible");
  assert.equal(stockLabel(20), "Disponible");
  assert.equal(stockLabel(5), "Quedan 5");
  assert.equal(stockLabel(1), "Quedan 1");
  assert.equal(stockLabel(0), "Agotado");
  assert.equal(stockLabel(0, true), "Agotado");
});

test("un producto con stock, colores y micrófono muestra los controles de variante", () => {
  const html = renderProductCard({
    ...base,
    stockQuantity: 5,
    colors: ["Negro", "Azul"],
    microphoneOption: true
  });

  assert.ok(html.includes('data-stock="5"'));
  assert.ok(html.includes('data-colors="[&quot;Negro&quot;,&quot;Azul&quot;]"'));
  assert.ok(html.includes('data-microphone-option="true"'));
  assert.ok(html.includes("data-color-select"));
  assert.ok(html.includes("data-microphone-select"));
  assert.ok(html.includes("data-card-qty-dec"));
  assert.ok(html.includes("data-card-qty-inc"));
  assert.ok(html.includes("Quedan 5"));
  assert.ok(!html.includes("Disponible: 5"));
  assert.ok(html.includes("<option value=\"Negro\">Negro</option>"));
  assert.ok(html.includes("<option value=\"Azul\">Azul</option>"));
  assert.ok(html.includes("Con micrófono"));
  assert.ok(html.includes("Sin micrófono"));
  assert.ok(html.includes("data-add-to-cart"));
});

test("un producto sin variantes conserva solo el control de cantidad", () => {
  const html = renderProductCard({ ...base, stockQuantity: 99 });

  assert.ok(html.includes('data-colors="[]"'));
  assert.ok(html.includes('data-microphone-option="false"'));
  assert.ok(!html.includes("data-color-select"));
  assert.ok(!html.includes("data-microphone-select"));
  assert.ok(html.includes("data-card-qty-value"));
  assert.ok(html.includes(">Disponible</small>"));
  assert.ok(!html.includes("Disponible: 99"));
});

test("stock 0 se muestra agotado aunque is_active siga activo", () => {
  const html = renderProductCard({ ...base, stockQuantity: 0, soldOut: false });

  assert.ok(html.includes("data-sold-out"));
  assert.ok(html.includes('data-stock="0"'));
  assert.ok(html.includes("Agotado"));
  assert.ok(!html.includes("data-add-to-cart"));
  assert.ok(!html.includes("data-product-options"));
});

test("renderCategoryFilters genera un botón por categoría y escapa el HTML", () => {
  const html = renderCategoryFilters([
    { slug: "audifonos", name: "Audífonos" },
    { slug: "perfumes", name: "Perfumes" },
    { slug: 'x" onclick="alert(1)', name: "A & B" }
  ]);

  assert.ok(html.includes('data-filter="audifonos"'));
  assert.ok(html.includes(">Audífonos</button>"));
  assert.ok(html.includes('data-filter="perfumes"'));
  assert.ok(html.includes(">Perfumes</button>"));
  assert.ok(html.includes('data-filter="x&quot; onclick=&quot;alert(1)"'));
  assert.ok(html.includes(">A &amp; B</button>"));
  assert.equal((html.match(/<button/g) || []).length, 3);
});

test("mapCatalogProduct traduce el catálogo en vivo de la API", () => {
  const mapped = mapCatalogProduct(
    {
      id: "uuid-1",
      slug: "lattafa-mashrabya-100-ml",
      anchor: "product-lattafa-mashrabya-100-ml",
      name: "Lattafa Mashrabya 100 ml",
      shortDescription: "Perfume árabe.",
      price: 1895,
      compareAtPrice: null,
      baseDiscount: 0,
      badge: "Nuevo",
      offerEligible: true,
      soldOut: false,
      stockQuantity: 1,
      colors: ["Rojo", "Negro"],
      microphoneOption: false,
      category: { id: "cat-1", slug: "perfumes", name: "Perfumes" },
      images: [
        {
          src: "https://example.supabase.co/a.webp",
          thumb: "https://example.supabase.co/a-thumb.webp",
          alt: "Lattafa Mashrabya",
          width: 480,
          height: 480
        }
      ]
    },
    { currencySymbol: "$", currency: "DOP" }
  );

  assert.equal(mapped.stockQuantity, 1);
  assert.equal(mapped.soldOut, false);
  assert.equal(mapped.categorySlug, "perfumes");
  assert.equal(mapped.categoryName, "Perfumes");
  assert.deepEqual(mapped.colors, ["Rojo", "Negro"]);
  assert.equal(mapped.imageSrc, "https://example.supabase.co/a.webp");
  assert.equal(mapped.imageThumb, "https://example.supabase.co/a-thumb.webp");
  assert.equal(mapped.currencySymbol, "$");

  const html = renderProductCard(mapped, 0);
  assert.ok(html.includes('data-stock="1"'));
  assert.ok(html.includes("Quedan 1"));
  assert.ok(!html.includes("Disponible: 1"));
  assert.ok(!html.includes("data-sold-out"));
  assert.equal((html.match(/<option value="Rojo">Rojo<\/option>/g) || []).length, 1);
});

test("mapCatalogProduct marca agotado si la API trae soldOut o stock 0", () => {
  const soldOut = mapCatalogProduct({
    slug: "x",
    name: "Producto X",
    price: 100,
    stockQuantity: 5,
    soldOut: true,
    category: { slug: "cables", name: "Cables" }
  });
  assert.equal(soldOut.soldOut, true);
  assert.ok(renderProductCard(soldOut, 0).includes(">Agotado</span>"));
  assert.ok(!renderProductCard(soldOut, 0).includes("data-add-to-cart"));

  const zeroStock = mapCatalogProduct({
    slug: "y",
    name: "Producto Y",
    price: 100,
    stockQuantity: 0,
    soldOut: false,
    category: { slug: "cables", name: "Cables" }
  });
  assert.equal(zeroStock.soldOut, true);
  assert.ok(renderProductCard(zeroStock, 0).includes("data-sold-out"));
});
