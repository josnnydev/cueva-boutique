const CART_ICON =
  '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 7h12l1.2 13H4.8L6 7z"/><path d="M9 7a3 3 0 0 1 6 0"/></svg>';

const SHARE_ICON =
  '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="18" cy="5" r="2.6"/><circle cx="6" cy="12" r="2.6"/><circle cx="18" cy="19" r="2.6"/><path d="M8.4 10.8l7.2-4.1M8.4 13.2l7.2 4.1"/></svg>';

export function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function formatMoney(value, symbol = "$") {
  const rounded = Math.round(Number(value) * 100) / 100;
  const isWhole = Math.abs(rounded - Math.round(rounded)) < 0.005;
  const formatted = new Intl.NumberFormat("es-DO", {
    minimumFractionDigits: isWhole ? 0 : 2,
    maximumFractionDigits: isWhole ? 0 : 2
  }).format(rounded);
  return `${symbol}${formatted}`;
}

export function stockLabel(stockQuantity, soldOut = false) {
  if (soldOut) return "Agotado";
  const stock = Math.max(0, Math.floor(Number(stockQuantity)));
  if (!Number.isFinite(stock) || stock >= 6) {
    // 99 es el stock de relleno del panel: se muestra solo "Disponible".
    return "Disponible";
  }
  if (stock <= 0) return "Agotado";
  return `Quedan ${stock}`;
}

export function renderProductCard(product, index = 0) {
  const isFirstProduct = index === 0;
  const anchor = product.anchor || `product-${product.slug}`;
  const oldPrice =
    product.compareAtPrice !== null && product.compareAtPrice !== undefined
      ? Number(product.compareAtPrice)
      : null;
  const permanentOffer = Boolean(oldPrice && !product.baseDiscount);
  const image = product.imageSrc || "assets/img/logo-cueva.webp";
  const thumb = product.imageThumb || image;
  const alt = product.imageAlt || product.name;
  const width = product.imageWidth || 480;
  const height = product.imageHeight || 480;
  const stockQuantity =
    product.stockQuantity === undefined || product.stockQuantity === null
      ? 99
      : Math.max(0, Math.floor(Number(product.stockQuantity) || 0));
  const soldOut = Boolean(product.soldOut) || stockQuantity <= 0;
  const availabilityLabel = stockLabel(stockQuantity, soldOut);
  const colors = (Array.isArray(product.colors) ? product.colors : [])
    .map((color) => String(color || "").trim())
    .filter(Boolean);
  const microphoneOption = Boolean(product.microphoneOption);

  const gallery =
    Array.isArray(product.images) && product.images.length
      ? product.images
      : [{ src: image, thumb, alt, width, height }];
  const multiple = gallery.length > 1;

  const slides = gallery
    .map((item, slideIndex) => {
      const full = item.src || image;
      const preview = item.thumb || full;
      const firstVisible = isFirstProduct && slideIndex === 0;
      const responsive =
        preview !== full
          ? ` srcset="${escapeHtml(preview)} 480w, ${escapeHtml(full)} 1200w" sizes="(max-width: 640px) 46vw, (max-width: 1024px) 30vw, 300px"`
          : "";

      return `<img class="product-card__slide${slideIndex === 0 ? " is-active" : ""}" data-gallery-slide data-full="${escapeHtml(full)}" src="${escapeHtml(preview)}"${responsive} alt="${escapeHtml(item.alt || alt)}" width="${Number(item.width || width)}" height="${Number(item.height || height)}" loading="${firstVisible ? "eager" : "lazy"}" decoding="async"${firstVisible ? ' fetchpriority="high"' : ""}${slideIndex === 0 ? "" : " hidden"}>`;
    })
    .join("\n                ");

  const controls = `<div class="product-card__slides" data-gallery-slides>
                ${slides}
              </div>
              <button type="button" class="product-card__gallery-nav product-card__gallery-nav--prev" data-gallery-prev aria-label="Foto anterior"${multiple ? "" : " hidden"}>‹</button>
              <button type="button" class="product-card__gallery-nav product-card__gallery-nav--next" data-gallery-next aria-label="Foto siguiente"${multiple ? "" : " hidden"}>›</button>
              <span class="product-card__gallery-count" data-gallery-count${multiple ? "" : " hidden"}>1 / ${gallery.length}</span>
              <button type="button" class="product-card__gallery-open" data-gallery-open aria-label="Ver foto de ${escapeHtml(product.name)} ampliada"></button>`;

  const attributes = [
    `class="product-card${soldOut ? " is-sold-out" : ""}"`,
    `id="${escapeHtml(anchor)}"`,
    "data-product-card",
    `data-name="${escapeHtml(product.name)}"`,
    `data-price="${Number(product.price)}"`,
    `data-discount="0"`,
    ...(oldPrice ? [`data-old-price="${oldPrice}"`] : []),
    `data-category="${escapeHtml(product.categorySlug)}"`,
    ...(permanentOffer ? ["data-permanent-offer"] : []),
    `data-base-discount="${Number(product.baseDiscount || 0)}"`,
    `data-stock="${stockQuantity}"`,
    `data-colors="${escapeHtml(JSON.stringify(colors))}"`,
    `data-microphone-option="${microphoneOption ? "true" : "false"}"`,
    ...(product.offerEligible === false || soldOut
      ? ['data-offer-eligible="false"']
      : []),
    ...(soldOut ? ["data-sold-out"] : [])
  ].join(" ");

  const badges = [];
  if (soldOut) {
    badges.push(
      '<span class="product-card__badge product-card__badge--soldout">Agotado</span>'
    );
  } else if (Number(product.baseDiscount) > 0) {
    badges.push(
      `<span class="product-card__badge">−${Number(product.baseDiscount)}%</span>`
    );
  } else if (permanentOffer) {
    badges.push(
      '<span class="product-card__badge product-card__badge--soft">Oferta</span>'
    );
  }
  if (product.badge) {
    badges.push(
      `<span class="product-card__tag">${escapeHtml(product.badge)}</span>`
    );
  }

  const colorOptions = colors
    .map(
      (color) =>
        `<option value="${escapeHtml(color)}">${escapeHtml(color)}</option>`
    )
    .join("");

  const options = soldOut
    ? ""
    : `<div class="product-card__options" data-product-options>
                ${
                  colors.length
                    ? `<label class="product-card__option">
                  <span>Color</span>
                  <select data-color-select aria-label="Color de ${escapeHtml(product.name)}">${colorOptions}</select>
                </label>`
                    : ""
                }
                ${
                  microphoneOption
                    ? `<label class="product-card__option">
                  <span>Micrófono</span>
                  <select data-microphone-select aria-label="Micrófono de ${escapeHtml(product.name)}">
                    <option value="true">Con micrófono</option>
                    <option value="false">Sin micrófono</option>
                  </select>
                </label>`
                    : ""
                }
                <div class="product-card__option product-card__option--qty">
                  <span>Cantidad</span>
                  <div class="product-card__qty">
                    <button type="button" data-card-qty-dec aria-label="Quitar una unidad de ${escapeHtml(product.name)}">−</button>
                    <span data-card-qty-value aria-live="polite">1</span>
                    <button type="button" data-card-qty-inc aria-label="Agregar una unidad de ${escapeHtml(product.name)}"${stockQuantity <= 1 ? " disabled" : ""}>+</button>
                  </div>
                  <small class="product-card__stock" data-card-stock>${escapeHtml(availabilityLabel)}</small>
                </div>
              </div>`;

  return `          <article ${attributes}>
            <div class="product-card__media" data-gallery${multiple ? "" : ' data-gallery-single'}>
              ${controls}
              ${badges.join("\n              ")}
            </div>
            <div class="product-card__body">
              <div class="product-card__meta">
                <span>${escapeHtml(product.categoryName)}</span>
              </div>
              <h3>${escapeHtml(product.name)}</h3>
              <p class="product-card__desc">${escapeHtml(product.shortDescription || "")}</p>
              <div class="product-card__price">
                <span class="price-now" data-price-now>${formatMoney(product.price, product.currencySymbol || "$")}</span>
                <span class="price-old" data-price-old${oldPrice ? "" : " hidden"}>${oldPrice ? formatMoney(oldPrice, product.currencySymbol || "$") : ""}</span>
              </div>
              ${options}
              <div class="product-card__actions${soldOut ? " product-card__actions--single" : ""}">
                ${
                  soldOut
                    ? ""
                    : `<button class="btn btn--cart product-card__cart" type="button" data-add-to-cart aria-label="Agregar ${escapeHtml(product.name)} al carrito">${CART_ICON}Agregar</button>`
                }
                <button class="btn btn--share product-card__share" type="button" data-share-product aria-label="Compartir ${escapeHtml(product.name)}">
                  ${SHARE_ICON}
                  Compartir
                </button>
              </div>
            </div>
          </article>`;
}

export function renderProductGrid(products) {
  return products.map((product, index) => renderProductCard(product, index)).join("\n\n");
}

export function renderCategoryFilters(categories) {
  return (Array.isArray(categories) ? categories : [])
    .map(
      (category) =>
        `          <button class="filter" type="button" data-filter="${escapeHtml(category.slug)}" aria-pressed="false">${escapeHtml(category.name)}</button>`
    )
    .join("\n");
}

export function mapCatalogProduct(product, site = {}) {
  const source = product || {};
  const name = String(source.name || "");
  const rawImages =
    Array.isArray(source.images) && source.images.length
      ? source.images
      : source.image
        ? [source.image]
        : [];
  const images = rawImages
    .filter((image) => image && image.src)
    .map((image) => ({
      src: image.src,
      thumb: image.thumb || image.src,
      alt: image.alt || name,
      width: image.width || 480,
      height: image.height || 480
    }));
  const primary = images[0];
  const stockQuantity =
    source.stockQuantity === undefined || source.stockQuantity === null
      ? 99
      : Math.max(0, Math.floor(Number(source.stockQuantity) || 0));
  const colors = Array.isArray(source.colors)
    ? source.colors
        .map((color) => String(color || "").trim())
        .filter(Boolean)
    : [];

  return {
    anchor: source.anchor || `product-${source.slug || ""}`,
    slug: source.slug || "",
    name,
    shortDescription: source.shortDescription || "",
    price: Number(source.price) || 0,
    compareAtPrice:
      source.compareAtPrice === null || source.compareAtPrice === undefined
        ? null
        : Number(source.compareAtPrice),
    baseDiscount: Number(source.baseDiscount || 0),
    badge: source.badge || "",
    categorySlug: source.category?.slug || "otros",
    categoryName: source.category?.name || "Otros",
    offerEligible: source.offerEligible !== false,
    soldOut: Boolean(source.soldOut) || stockQuantity <= 0,
    stockQuantity,
    colors,
    microphoneOption: Boolean(source.microphoneOption),
    images,
    imageSrc: primary?.src || "assets/img/logo-cueva.webp",
    imageThumb: primary?.thumb || primary?.src || "assets/img/logo-cueva.webp",
    imageAlt: primary?.alt || name,
    imageWidth: primary?.width || 480,
    imageHeight: primary?.height || 480,
    currencySymbol: site?.currencySymbol || "$",
    currency: site?.currency || "DOP"
  };
}
