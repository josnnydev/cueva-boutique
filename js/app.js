/* ==========================================================================
   Cueva Boutique — Interactividad
   ========================================================================== */
(function () {
  "use strict";

  var root = document.documentElement;
  root.classList.add("js");

  var cfg = Object.assign(
    {
      storeName: "Cueva Boutique",
      whatsappNumber: "18293815317",
      generalLink: "",
      instagramHandle: "@cueva_boutique",
      instagramUrl: "https://www.instagram.com/cueva_boutique",
      locale: "es-DO",
      currency: "DOP",
      currencySymbol: "$",
      generalMessage: "¡Hola Cueva Boutique! 👋 Quiero información sobre los productos y las ofertas flash de hoy.",
      offersEndAtMidnight: true
    },
    window.CUEVA_CONFIG || {}
  );

  var whatsappNumber = String(cfg.whatsappNumber || "").replace(/\D/g, "");
  var prefersReducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  var numberWhole = new Intl.NumberFormat(cfg.locale, {
    minimumFractionDigits: 0,
    maximumFractionDigits: 0
  });
  var numberCents = new Intl.NumberFormat(cfg.locale, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  });

  function formatMoney(value) {
    var rounded = Math.round(Number(value) * 100) / 100;
    var isWhole = Math.abs(rounded - Math.round(rounded)) < 0.005;
    return (
      (cfg.currencySymbol || "$") +
      (isWhole ? numberWhole : numberCents).format(rounded)
    );
  }

  function whatsappLink(message) {
    return "https://wa.me/" + whatsappNumber + "?text=" + encodeURIComponent(message);
  }

  /* ----------------------------------------------------------------------
     Puntos Cueva
     ---------------------------------------------------------------------- */
  var puntos = Object.assign(
    {
      puntosPorCada: 100,
      puntosCanje: 50,
      descuentoCanje: 250,
      maxCanjePorPedido: 1,
      vigenciaMeses: 12,
      telefonoLongitud: 10,
      telefonoPrefijos: ["809", "829", "849"]
    },
    cfg.puntos || {}
  );

  function normalizarTelefono(value) {
    var digits = String(value || "").replace(/\D/g, "");
    if (digits.length === 11 && digits.charAt(0) === "1") {
      digits = digits.slice(1);
    }
    if (digits.length !== Number(puntos.telefonoLongitud || 10)) {
      return "";
    }
    var prefixes = puntos.telefonoPrefijos || [];
    if (prefixes.length && prefixes.indexOf(digits.slice(0, 3)) === -1) {
      return "";
    }
    return digits;
  }

  function puntosGanadosPor(total) {
    var cada = Math.max(1, Number(puntos.puntosPorCada) || 100);
    return Math.max(0, Math.floor((Number(total) || 0) / cada));
  }

  function formatearPuntos(value) {
    return numberWhole.format(Math.max(0, Number(value) || 0));
  }

  function formatearFechaCorta(value) {
    if (!value) {
      return "—";
    }
    var date = new Date(value);
    if (isNaN(date.getTime())) {
      return "—";
    }
    return new Intl.DateTimeFormat(cfg.locale, {
      day: "2-digit",
      month: "short",
      year: "numeric"
    }).format(date);
  }

  /* ----------------------------------------------------------------------
     Versión publicada
     ---------------------------------------------------------------------- */
  document.querySelectorAll("[data-site-version]").forEach(function (element) {
    element.textContent = cfg.version || "";
  });

  document.querySelectorAll("[data-site-updated]").forEach(function (element) {
    if (!cfg.updatedAt) {
      element.textContent = "";
      return;
    }

    var published = new Date(cfg.updatedAt + "T00:00:00");

    if (isNaN(published.getTime())) {
      element.textContent = cfg.updatedAt;
      return;
    }

    element.textContent = new Intl.DateTimeFormat(cfg.locale, {
      day: "2-digit",
      month: "2-digit",
      year: "numeric"
    }).format(published);
  });

  /* ----------------------------------------------------------------------
     Enlaces generales de WhatsApp e Instagram
     ---------------------------------------------------------------------- */
  var generalHref = cfg.generalLink || whatsappLink(cfg.generalMessage);

  function applySiteSettings(site) {
    if (!site) {
      return;
    }

    var nextNumber = String(site.whatsapp || "").replace(/\D/g, "");
    if (nextNumber) {
      whatsappNumber = nextNumber;
    }

    if (site.generalLink) {
      generalHref = site.generalLink;
    } else if (nextNumber) {
      generalHref = whatsappLink(cfg.generalMessage);
    }

    document.querySelectorAll("[data-wa-general]").forEach(function (link) {
      link.href = generalHref;
      link.target = "_blank";
      link.rel = "noopener noreferrer";
    });

    document.querySelectorAll("[data-instagram]").forEach(function (link) {
      if (site.instagramUrl) {
        link.href = site.instagramUrl;
      }
      link.target = "_blank";
      link.rel = "noopener noreferrer";
      if (site.instagramHandle && String(link.textContent || "").trim().indexOf("@") === 0) {
        link.textContent = site.instagramHandle;
      }
    });

    // El checkout del carrito usa el número vigente en el próximo render.
    if (typeof renderCart === "function") {
      renderCart();
    }
  }

  function shippingCostLabel(cost) {
    if (cost === null || cost === undefined || cost === "") {
      return "desde RD$___";
    }
    var number = Number(cost);
    if (!isFinite(number) || number < 0) {
      return "desde RD$___";
    }
    return "desde " + formatMoney(number).replace(/^\$/, "RD$");
  }

  function applyStoreContent(content) {
    var data = content && typeof content === "object" ? content : {};
    var zones =
      data.shipping && Array.isArray(data.shipping.zones)
        ? data.shipping.zones
        : [];

    if (zones.length) {
      document.querySelectorAll("[data-shipping-table]").forEach(function (tbody) {
        tbody.textContent = "";
        zones.forEach(function (zone) {
          if (!zone || typeof zone !== "object") {
            return;
          }
          var row = document.createElement("tr");
          var nameCell = document.createElement("th");
          nameCell.scope = "row";
          nameCell.textContent = String(zone.name || "");

          var costCell = document.createElement("td");
          costCell.textContent = shippingCostLabel(zone.cost);

          var timeCell = document.createElement("td");
          timeCell.textContent = String(zone.time || "Por confirmar");

          row.appendChild(nameCell);
          row.appendChild(costCell);
          row.appendChild(timeCell);
          tbody.appendChild(row);
        });
      });
    }

    var hours =
      data.warranty && Number.isFinite(Number(data.warranty.claimHours))
        ? Math.max(1, Math.round(Number(data.warranty.claimHours)))
        : 48;
    document.querySelectorAll("[data-warranty-hours]").forEach(function (el) {
      el.textContent = String(hours);
    });

    var section = document.querySelector("[data-testimonials-section]");
    var grid = document.querySelector("[data-testimonials-grid]");
    if (section && grid) {
      grid.textContent = "";
      var testimonials = Array.isArray(data.testimonials)
        ? data.testimonials.filter(function (item) {
            return (
              item &&
              typeof item === "object" &&
              String(item.name || "").trim() &&
              String(item.product || "").trim() &&
              String(item.text || "").trim()
            );
          })
        : [];

      if (!testimonials.length) {
        section.hidden = true;
        return;
      }

      testimonials.slice(0, 6).forEach(function (item) {
        var card = document.createElement("article");
        card.className = "testimonial-card";

        var quote = document.createElement("p");
        quote.className = "testimonial-card__text";
        quote.textContent = "“" + String(item.text).trim() + "”";

        var footer = document.createElement("footer");
        footer.className = "testimonial-card__footer";

        var name = document.createElement("strong");
        name.textContent = String(item.name).trim();

        var product = document.createElement("span");
        product.textContent = String(item.product).trim();

        footer.appendChild(name);
        footer.appendChild(product);
        card.appendChild(quote);
        card.appendChild(footer);
        grid.appendChild(card);
      });
      section.hidden = false;
    }
  }

  window.CuevaStore = {
    applySettings: applySiteSettings,
    applyContent: applyStoreContent
  };
  document.addEventListener("cueva:settings", function (event) {
    applySiteSettings(event.detail);
  });
  document.addEventListener("cueva:content", function (event) {
    applyStoreContent(event.detail);
  });
  applyStoreContent(cfg.content);

  document.querySelectorAll("[data-wa-general]").forEach(function (link) {
    link.href = generalHref;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
  });

  document.querySelectorAll("[data-instagram]").forEach(function (link) {
    link.href = cfg.instagramUrl;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
  });

  /* ----------------------------------------------------------------------
     Precios, ofertas diarias rotativas y mensaje de WhatsApp por producto
     ---------------------------------------------------------------------- */
  var productCards = [];

  function cardStockText(card) {
    if (cardSoldOut(card)) {
      return "Agotado";
    }
    var stock = cardStock(card);
    if (stock <= 0) {
      return "Agotado";
    }
    if (stock >= 6) {
      // 99 es el stock de relleno: solo se muestra "Disponible" sin número.
      return "Disponible";
    }
    return "Quedan " + stock;
  }

  function refreshStockLabels() {
    productCards.forEach(function (card) {
      var label = card.querySelector("[data-card-stock]");
      if (label) {
        label.textContent = cardStockText(card);
      }
    });
  }

  function refreshProductCards() {
    productCards = Array.prototype.slice.call(
      document.querySelectorAll("[data-product-card]")
    );
    refreshStockLabels();
  }

  refreshProductCards();

  var dailyOffers = Object.assign(
    {
      enabled: true,
      count: 6,
      step: 0,
      highDiscount: 15,
      highCount: 3,
      lowDiscount: 10,
      startDate: "2026-10-31",
      seed: 484
    },
    cfg.dailyOffers || {}
  );

  // Generador pseudoaleatorio con semilla: el orden es igual para todos.
  function seededRandom(seed) {
    var a = seed >>> 0;
    return function () {
      a = (a + 0x6d2b79f5) >>> 0;
      var t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function shuffleWithSeed(list, seed) {
    var arr = list.slice();
    var random = seededRandom(seed);
    for (var i = arr.length - 1; i > 0; i -= 1) {
      var j = Math.floor(random() * (i + 1));
      var swap = arr[i];
      arr[i] = arr[j];
      arr[j] = swap;
    }
    return arr;
  }

  function parseLocalDate(value) {
    var parts = String(value || "").split("-");
    var year = Number(parts[0]);
    var month = Number(parts[1]);
    var day = Number(parts[2]);
    if (!year || !month || !day) {
      return new Date();
    }
    return new Date(year, month - 1, day, 0, 0, 0, 0);
  }

  // El servidor calcula el día en República Dominicana. La tienda usa la
  // misma zona para que las ofertas mostradas y las cobradas coincidan aunque
  // el visitante esté en otro país.
  function santoDomingoDateParts(date) {
    var parts = new Intl.DateTimeFormat("en-CA", {
      timeZone: "America/Santo_Domingo",
      year: "numeric",
      month: "2-digit",
      day: "2-digit"
    }).formatToParts(date || new Date());
    var result = { year: 0, month: 0, day: 0 };

    parts.forEach(function (part) {
      if (part.type === "year" || part.type === "month" || part.type === "day") {
        result[part.type] = Number(part.value);
      }
    });

    return result;
  }

  function dayNumber(date) {
    var start = parseLocalDate(dailyOffers.startDate);
    var today = santoDomingoDateParts(date);
    var startUtc = Date.UTC(
      start.getFullYear(),
      start.getMonth(),
      start.getDate()
    );
    var todayUtc = Date.UTC(today.year, today.month - 1, today.day);
    return Math.max(0, Math.round((todayUtc - startUtc) / 86400000));
  }

  function dayKey(date) {
    var today = santoDomingoDateParts(date);
    return today.year + "-" + today.month + "-" + today.day;
  }

  // República Dominicana usa UTC-4 todo el año (sin horario de verano):
  // la medianoche del día siguiente en Santo Domingo son las 04:00 UTC.
  function nextSantoDomingoMidnight(date) {
    var today = santoDomingoDateParts(date);
    return new Date(
      Date.UTC(today.year, today.month - 1, today.day + 1, 4, 0, 0, 0)
    );
  }

  // Elige los productos del día. La ventana avanza 6 posiciones cada día,
  // así que dos días consecutivos nunca comparten productos.
  function picksForDay(date) {
    var eligible = productCards.filter(function (card) {
      return (
        !card.hasAttribute("data-permanent-offer") &&
        !cardSoldOut(card) &&
        card.getAttribute("data-offer-eligible") !== "false"
      );
    });

    if (!dailyOffers.enabled || !eligible.length) {
      return [];
    }

    var permutation = shuffleWithSeed(eligible, Number(dailyOffers.seed) || 1);
    var count = Math.min(Math.max(1, Number(dailyOffers.count) || 6), permutation.length);
    // Avanza al menos count + 1 para que dos días seguidos no compartan productos.
    var step = Math.max(count + 1, Number(dailyOffers.step) || 0);
    var day = dayNumber(date);
    var start = (day * step) % permutation.length;
    var picks = [];

    for (var i = 0; i < count; i += 1) {
      picks.push(permutation[(start + i) % permutation.length]);
    }

    // Rota el orden para que el descuento alto no caiga siempre en los mismos.
    var shift = count ? day % count : 0;
    picks = picks.slice(shift).concat(picks.slice(0, shift));

    var highCount = Math.min(Math.max(0, Number(dailyOffers.highCount) || 0), count);

    return picks.map(function (card, index) {
      return {
        card: card,
        discount: index < highCount ? dailyOffers.highDiscount : dailyOffers.lowDiscount
      };
    });
  }

  function setCardBadge(card, discount) {
    // Los agotados conservan siempre la etiqueta "Agotado".
    if (cardSoldOut(card) || card.hasAttribute("data-sold-out")) {
      return;
    }
    var media = card.querySelector(".product-card__media");
    if (!media) {
      return;
    }

    var badge = media.querySelector(".product-card__badge");

    if (discount > 0) {
      if (!badge) {
        badge = document.createElement("span");
        badge.className = "product-card__badge";
        media.insertBefore(badge, media.firstChild);
      }
      badge.textContent = "−" + discount + "%";
      badge.hidden = false;
      return;
    }

    // La oferta permanente de CCA Polaris conserva su badge "Oferta".
    if (badge && !card.hasAttribute("data-permanent-offer")) {
      badge.remove();
    }
  }

  function applyCardPricing(card, discount) {
    var basePrice = Number(card.getAttribute("data-price"));
    var manualOldPrice = Number(card.getAttribute("data-old-price"));

    if (!Number.isFinite(basePrice)) {
      return;
    }

    var baseDiscount = Number(card.getAttribute("data-base-discount")) || 0;
    var activeDiscount = Math.max(Number(discount) || 0, baseDiscount);
    var finalPrice =
      activeDiscount > 0
        ? Math.round(basePrice * (1 - activeDiscount / 100) * 100) / 100
        : basePrice;
    var oldPrice =
      activeDiscount > 0
        ? basePrice
        : Number.isFinite(manualOldPrice) && manualOldPrice > 0
        ? manualOldPrice
        : null;

    card.setAttribute("data-discount", String(activeDiscount));

    var priceNow = card.querySelector("[data-price-now]");
    var priceOld = card.querySelector("[data-price-old]");

    if (priceNow) {
      priceNow.textContent = formatMoney(finalPrice);
    }

    if (priceOld && oldPrice) {
      priceOld.textContent = formatMoney(oldPrice);
      priceOld.hidden = false;
    } else if (priceOld) {
      priceOld.hidden = true;
    }

    setCardBadge(card, activeDiscount);
  }

  function updateFlashLists(picks) {
    document.querySelectorAll("[data-flash-products]").forEach(function (el) {
      var discount = Number(el.getAttribute("data-flash-products"));
      var names = picks
        .filter(function (pick) {
          return Number(pick.discount) === discount;
        })
        .map(function (pick) {
          return pick.card.getAttribute("data-name") || "";
        })
        .filter(Boolean);

      el.textContent = names.length ? names.join(" · ") : "Se renovarán pronto";
    });
  }

  var offersDayKey = "";

  function applyDailyOffers() {
    var today = new Date();
    var picks = picksForDay(today);
    var discountsById = {};

    picks.forEach(function (pick) {
      discountsById[pick.card.id] = pick.discount;
    });

    productCards.forEach(function (card) {
      var discount = card.hasAttribute("data-permanent-offer")
        ? 0
        : discountsById[card.id] || 0;
      applyCardPricing(card, discount);
    });

    offersDayKey = dayKey(today);
    updateFlashLists(picks);

    // Refresca la vista combinada (categoría, búsqueda, precio y disponibles).
    if (typeof applyCatalogFilters === "function") {
      applyCatalogFilters();
    }

    renderCart();
  }

  // La tienda avisa cuando el catálogo remoto cambió las tarjetas.
  document.addEventListener("cueva:catalog", function () {
    refreshProductCards();
    refreshFilterButtons();
    if (
      currentFilter !== "all" &&
      !filterButtons.some(function (button) {
        return button.getAttribute("data-filter") === currentFilter;
      })
    ) {
      currentFilter = "all";
    }
    applyDailyOffers();
  });

  // Los ajustes de ofertas también pueden cambiar desde el panel.
  document.addEventListener("cueva:offers", function (event) {
    if (!event.detail) {
      return;
    }
    dailyOffers = Object.assign({}, dailyOffers, event.detail);
    applyDailyOffers();
  });

  function refreshOffersIfNewDay() {
    if (dayKey(new Date()) !== offersDayKey) {
      applyDailyOffers();
    }
  }

  // Pequeña API para pruebas locales (solo si se activa CUEVA_DEBUG).
  if (window.CUEVA_DEBUG) {
    window.CuevaOffers = {
      picksForDay: picksForDay,
      applyDailyOffers: applyDailyOffers,
      dayNumber: dayNumber
    };
  }

  /* ----------------------------------------------------------------------
     Carrito de compras
     ---------------------------------------------------------------------- */
  var CART_KEY = "cuevaCartV1";
  var cartToggle = document.querySelector("[data-cart-toggle]");
  var cartPanel = document.getElementById("cart-panel");
  var cartBackdrop = document.querySelector(".cart-backdrop");
  var cartItemsEl = document.querySelector("[data-cart-items]");
  var cartEmptyEl = document.querySelector("[data-cart-empty]");
  var cartTotalEl = document.querySelector("[data-cart-total]");
  var cartSubtotalEl = document.querySelector("[data-cart-subtotal]");
  var cartPointsTotalEl = document.querySelector("[data-cart-points-total]");
  var cartPointsRow = document.querySelector("[data-cart-points-row]");
  var cartUnitsEl = document.querySelector("[data-cart-units]");
  var cartSavingsEl = document.querySelector("[data-cart-savings]");
  var cartSavingsRow = document.querySelector("[data-cart-savings-row]");
  var cartCountEls = Array.prototype.slice.call(
    document.querySelectorAll("[data-cart-count]")
  );
  var cartHeadCount = document.querySelector("[data-cart-head-count]");
  var cartWaLink = document.querySelector("[data-cart-wa]");
  var cartClearBtn = document.querySelector("[data-cart-clear]");
  var cartContinue = document.querySelector("[data-cart-continue]");
  var cartWaLabel = document.querySelector("[data-cart-wa-label]");
  var cartCustomerEl = document.querySelector("[data-cart-customer]");
  var cartNameInput = document.querySelector("[data-cart-name]");
  var cartPhoneInput = document.querySelector("[data-cart-phone]");
  var cartPhoneHint = document.querySelector("[data-cart-phone-hint]");
  var cartPointsEl = document.querySelector("[data-cart-points]");
  var cartPointsLine = document.querySelector("[data-cart-points-line]");
  var cartPointsBalance = document.querySelector("[data-cart-points-balance]");
  var cartRedeemWrap = document.querySelector("[data-cart-redeem-wrap]");
  var cartRedeemInput = document.querySelector("[data-cart-redeem]");
  var cartRedeemRow = document.querySelector("[data-cart-redeem-row]");
  var cartRedeemAmount = document.querySelector("[data-cart-redeem-amount]");
  var cartMessageEl = document.querySelector("[data-cart-message]");
  var lastCartTrigger = null;
  var cart = loadCart();

  var CUSTOMER_KEY = "cuevaCustomerV1";
  var customer = loadCustomer();
  var puntosSaldo = null;
  var puntosConsultados = "";
  var puntosTimer = null;
  var usarPuntos = false;
  var enviandoPedido = false;

  function loadCart() {
    try {
      var stored = JSON.parse(window.localStorage.getItem(CART_KEY) || "{}");
      var clean = {};
      if (stored && typeof stored === "object") {
        Object.keys(stored).forEach(function (key) {
          var value = stored[key];
          // Formato anterior: { "product-slug": cantidad }. Se migra al
          // formato con variantes sin perder el carrito guardado.
          if (typeof value === "number") {
            var legacyQuantity = Math.floor(Number(value) || 0);
            if (legacyQuantity > 0) {
              clean[key] = {
                id: key,
                quantity: Math.min(legacyQuantity, 99),
                color: null,
                microphone: null
              };
            }
            return;
          }
          if (!value || typeof value !== "object") {
            return;
          }
          var id = String(value.id || "").trim();
          var quantity = Math.floor(Number(value.quantity) || 0);
          if (!id || quantity <= 0) {
            return;
          }
          clean[key] = {
            id: id,
            quantity: Math.min(quantity, 99),
            color:
              typeof value.color === "string" && value.color.trim()
                ? value.color.trim().slice(0, 30)
                : null,
            microphone:
              typeof value.microphone === "boolean" ? value.microphone : null
          };
        });
      }
      return clean;
    } catch (error) {
      return {};
    }
  }

  function saveCart() {
    try {
      window.localStorage.setItem(CART_KEY, JSON.stringify(cart));
    } catch (error) {
      // El carrito sigue funcionando en memoria si localStorage no está disponible.
    }
  }

  function loadCustomer() {
    try {
      var stored = JSON.parse(window.localStorage.getItem(CUSTOMER_KEY) || "{}");
      if (!stored || typeof stored !== "object") {
        return { nombre: "", telefono: "" };
      }
      return {
        nombre: String(stored.nombre || "").slice(0, 80),
        telefono: String(stored.telefono || "").slice(0, 20)
      };
    } catch (error) {
      return { nombre: "", telefono: "" };
    }
  }

  function saveCustomer() {
    try {
      window.localStorage.setItem(CUSTOMER_KEY, JSON.stringify(customer));
    } catch (error) {
      // El pedido sigue funcionando aunque localStorage no esté disponible.
    }
  }

  function setCartMessage(text, kind) {
    if (!cartMessageEl) {
      return;
    }
    cartMessageEl.textContent = text || "";
    cartMessageEl.hidden = !text;
    cartMessageEl.classList.toggle("is-error", kind === "error");
    cartMessageEl.classList.toggle("is-success", kind === "success");
  }

  function setCartBusy(busy) {
    enviandoPedido = Boolean(busy);
    if (!cartWaLink) {
      return;
    }
    cartWaLink.setAttribute("aria-busy", busy ? "true" : "false");
    cartWaLink.classList.toggle("is-loading", Boolean(busy));
    if (cartWaLabel) {
      cartWaLabel.textContent = busy
        ? "Guardando pedido…"
        : "Pedir por WhatsApp";
    }
  }

  function cardPricing(card) {
    var base = Number(card.getAttribute("data-price")) || 0;
    var discount = Number(card.getAttribute("data-discount")) || 0;
    var price =
      discount > 0
        ? Math.round(base * (1 - discount / 100) * 100) / 100
        : base;

    return { base: base, discount: discount, price: price };
  }

  function cardStock(card) {
    var raw = card.getAttribute("data-stock");
    if (raw === null || raw === "") {
      return 99;
    }
    var stock = Number(raw);
    if (!Number.isFinite(stock)) {
      stock = 99;
    }
    return Math.max(0, Math.floor(stock));
  }

  function cardSoldOut(card) {
    return (
      !card ||
      card.hasAttribute("data-sold-out") ||
      card.classList.contains("is-sold-out") ||
      cardStock(card) <= 0
    );
  }

  function readCardColors(card) {
    var raw = card.getAttribute("data-colors");
    if (raw) {
      try {
        var parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          return parsed
            .map(function (color) {
              return String(color || "").trim();
            })
            .filter(Boolean);
        }
      } catch (error) {
        // Si el atributo no es JSON, se usan las opciones del selector.
      }
    }

    var select = card.querySelector("[data-color-select]");
    if (!select) {
      return [];
    }

    return Array.prototype.slice
      .call(select.options)
      .map(function (option) {
        return String(option.value || "").trim();
      })
      .filter(Boolean);
  }

  function cardHasMicrophone(card) {
    return Boolean(card.querySelector("[data-microphone-select]"));
  }

  function selectedColor(card) {
    var select = card.querySelector("[data-color-select]");
    if (select) {
      return String(select.value || "").trim() || null;
    }
    var colors = readCardColors(card);
    return colors[0] || null;
  }

  function selectedMicrophone(card) {
    var select = card.querySelector("[data-microphone-select]");
    if (!select) {
      return null;
    }
    return select.value === "true";
  }

  function normalizeVariantForCard(card, color, microphone) {
    var colors = readCardColors(card);
    var nextColor = null;
    if (colors.length) {
      var requested = typeof color === "string" ? color.trim() : "";
      nextColor =
        requested && colors.indexOf(requested) >= 0
          ? requested
          : selectedColor(card) || colors[0];
    }

    var nextMicrophone = null;
    if (cardHasMicrophone(card)) {
      nextMicrophone =
        typeof microphone === "boolean" ? microphone : selectedMicrophone(card);
    }

    return { color: nextColor, microphone: nextMicrophone };
  }

  function lineKeyFor(id, color, microphone) {
    if (!color && (microphone === null || microphone === undefined)) {
      return id;
    }
    return (
      id +
      "|" +
      encodeURIComponent(color || "") +
      "|" +
      (microphone === true ? "1" : microphone === false ? "0" : "")
    );
  }

  function cardSelectedQuantity(card) {
    var el = card.querySelector("[data-card-qty-value]");
    var quantity = Math.floor(Number(el ? el.textContent : 1) || 1);
    var max = Math.max(1, Math.min(99, cardStock(card)));
    return Math.max(1, Math.min(max, quantity));
  }

  function setCardSelectedQuantity(card, quantity) {
    var el = card.querySelector("[data-card-qty-value]");
    if (!el) {
      return;
    }
    var max = Math.max(1, Math.min(99, cardStock(card)));
    var next = Math.max(1, Math.min(max, Math.floor(Number(quantity) || 1)));
    el.textContent = String(next);

    var dec = card.querySelector("[data-card-qty-dec]");
    var inc = card.querySelector("[data-card-qty-inc]");
    if (dec) dec.disabled = next <= 1;
    if (inc) inc.disabled = next >= max;
  }

  function adjustCardQuantity(card, delta) {
    if (!card || cardSoldOut(card)) {
      return;
    }
    setCardSelectedQuantity(card, cardSelectedQuantity(card) + delta);
  }

  function normalizeCart() {
    var next = {};

    Object.keys(cart).forEach(function (key) {
      var raw = cart[key];
      var item =
        typeof raw === "number"
          ? { id: key, quantity: raw, color: null, microphone: null }
          : raw;
      if (!item || typeof item !== "object") {
        return;
      }

      var id = String(item.id || "").trim();
      var quantity = Math.floor(Number(item.quantity) || 0);
      var card = document.getElementById(id);
      if (!id || quantity <= 0 || !card || cardSoldOut(card)) {
        return;
      }

      var variant = normalizeVariantForCard(card, item.color, item.microphone);
      var nextKey = lineKeyFor(id, variant.color, variant.microphone);
      if (next[nextKey]) {
        next[nextKey].quantity = Math.min(
          99,
          next[nextKey].quantity + quantity
        );
      } else {
        next[nextKey] = {
          id: id,
          quantity: Math.min(quantity, 99),
          color: variant.color,
          microphone: variant.microphone
        };
      }
    });

    var usedByProduct = {};
    Object.keys(next).forEach(function (key) {
      var entry = next[key];
      var card = document.getElementById(entry.id);
      var stock = card ? cardStock(card) : 0;
      var used = usedByProduct[entry.id] || 0;
      var available = Math.max(0, stock - used);
      var quantity = Math.min(99, entry.quantity, available);
      if (quantity <= 0) {
        delete next[key];
        return;
      }
      entry.quantity = quantity;
      usedByProduct[entry.id] = used + quantity;
    });

    if (JSON.stringify(cart) !== JSON.stringify(next)) {
      cart = next;
      saveCart();
    }
  }

  function productQuantityInCart(productId, excludeKey) {
    var total = 0;
    Object.keys(cart).forEach(function (key) {
      if (key === excludeKey) {
        return;
      }
      var item = cart[key];
      if (item && item.id === productId) {
        total += Number(item.quantity) || 0;
      }
    });
    return total;
  }

  function cartEntries() {
    normalizeCart();
    return Object.keys(cart)
      .map(function (key) {
        var item = cart[key];
        var card = document.getElementById(item.id);
        if (!card || cardSoldOut(card)) {
          return null;
        }

        var quantity = item.quantity;
        var pricing = cardPricing(card);
        var image = card.querySelector("img");

        return {
          key: key,
          id: item.id,
          card: card,
          quantity: quantity,
          color: item.color || null,
          microphone:
            typeof item.microphone === "boolean" ? item.microphone : null,
          name: card.getAttribute("data-name") || "Producto",
          image: image ? image.getAttribute("src") : "",
          base: pricing.base,
          discount: pricing.discount,
          price: pricing.price,
          lineTotal: Math.round(pricing.price * quantity * 100) / 100
        };
      })
      .filter(Boolean);
  }

  function setCartQuantity(key, quantity) {
    var item = cart[key];
    if (!item) {
      return;
    }

    var card = document.getElementById(item.id);
    var max = 0;
    if (card && !cardSoldOut(card)) {
      max = Math.max(
        0,
        Math.min(99, cardStock(card) - productQuantityInCart(item.id, key))
      );
    }
    var next = Math.max(0, Math.min(max, Math.floor(Number(quantity) || 0)));
    if (next === 0) {
      delete cart[key];
    } else {
      item.quantity = next;
    }
    saveCart();
    renderCart();
  }

  function addToCart(card, trigger) {
    if (!card || cardSoldOut(card)) {
      return;
    }

    var variant = normalizeVariantForCard(
      card,
      selectedColor(card),
      selectedMicrophone(card)
    );
    var key = lineKeyFor(card.id, variant.color, variant.microphone);
    var requested = cardSelectedQuantity(card);
    var others = productQuantityInCart(card.id, key);
    var current = cart[key] ? Number(cart[key].quantity) || 0 : 0;
    var max = Math.max(0, Math.min(99, cardStock(card) - others));
    var next = Math.min(max, current + requested);

    if (next <= 0) {
      setCartMessage(
        "No hay más unidades disponibles de este producto.",
        "error"
      );
      openCart(trigger);
      return;
    }

    if (next !== current) {
      cart[key] = {
        id: card.id,
        quantity: next,
        color: variant.color,
        microphone: variant.microphone
      };
      saveCart();
      renderCart();
    }
    openCart(trigger);
  }

  function cartItemElement(entry, maxQuantity) {
    var item = document.createElement("li");
    item.className = "cart-item";
    item.setAttribute("data-cart-item", entry.key);

    var media = document.createElement("div");
    media.className = "cart-item__media";
    var image = document.createElement("img");
    image.src = entry.image;
    image.alt = "";
    image.width = 64;
    image.height = 78;
    image.decoding = "sync";
    media.appendChild(image);

    var info = document.createElement("div");
    info.className = "cart-item__info";

    var name = document.createElement("p");
    name.className = "cart-item__name";
    name.textContent = entry.name;

    var variantParts = [];
    if (entry.color) {
      variantParts.push("Color: " + entry.color);
    }
    if (entry.microphone === true) {
      variantParts.push("Con micrófono");
    } else if (entry.microphone === false) {
      variantParts.push("Sin micrófono");
    }

    var price = document.createElement("p");
    price.className = "cart-item__price";
    price.appendChild(document.createTextNode(formatMoney(entry.price)));

    if (entry.discount > 0) {
      var oldPrice = document.createElement("s");
      oldPrice.textContent = formatMoney(entry.base);
      price.appendChild(oldPrice);

      var offer = document.createElement("span");
      offer.className = "cart-item__off";
      offer.textContent = "−" + entry.discount + "%";
      price.appendChild(offer);
    }

    var quantity = document.createElement("div");
    quantity.className = "cart-item__qty";

    var decrease = document.createElement("button");
    decrease.type = "button";
    decrease.setAttribute("data-cart-dec", "");
    decrease.setAttribute("aria-label", "Quitar una unidad de " + entry.name);
    decrease.textContent = "−";

    var amount = document.createElement("span");
    amount.textContent = String(entry.quantity);
    amount.setAttribute("aria-label", "Cantidad: " + entry.quantity);

    var increase = document.createElement("button");
    increase.type = "button";
    increase.setAttribute("data-cart-inc", "");
    increase.setAttribute("aria-label", "Agregar una unidad de " + entry.name);
    increase.textContent = "+";
    if (entry.quantity >= maxQuantity) {
      increase.disabled = true;
    }

    quantity.appendChild(decrease);
    quantity.appendChild(amount);
    quantity.appendChild(increase);

    info.appendChild(name);
    if (variantParts.length) {
      var variant = document.createElement("p");
      variant.className = "cart-item__variant";
      variant.textContent = variantParts.join(" · ");
      info.appendChild(variant);
    }
    info.appendChild(price);
    info.appendChild(quantity);

    var side = document.createElement("div");
    side.className = "cart-item__side";

    var lineTotal = document.createElement("strong");
    lineTotal.textContent = formatMoney(entry.lineTotal);

    var remove = document.createElement("button");
    remove.type = "button";
    remove.className = "cart-item__remove";
    remove.setAttribute("data-cart-remove", "");
    remove.setAttribute("aria-label", "Eliminar " + entry.name + " del carrito");
    remove.textContent = "Eliminar";

    side.appendChild(lineTotal);
    side.appendChild(remove);

    item.appendChild(media);
    item.appendChild(info);
    item.appendChild(side);

    return item;
  }

  function orderItemLine(item) {
    var details = [];
    if (item.color) {
      details.push("Color: " + item.color);
    }
    if (item.microphone === true) {
      details.push("Con micrófono");
    } else if (item.microphone === false) {
      details.push("Sin micrófono");
    }

    var unitPrice =
      item.unitPrice !== undefined && item.unitPrice !== null
        ? item.unitPrice
        : item.price;
    var line = "• " + item.quantity + " × " + item.name;
    if (details.length) {
      line += " (" + details.join(", ") + ")";
    }
    line += " — " + formatMoney(unitPrice) + " c/u";

    if (Number(item.discount) > 0) {
      line += " (" + item.discount + "% OFF)";
    }

    line += " = " + formatMoney(item.lineTotal);
    return line;
  }

  function buildCartMessage(entries, total, savings) {
    var lines = [
      "¡Hola " + cfg.storeName + "! 👋",
      "",
      "Quiero hacer este pedido:"
    ];

    entries.forEach(function (entry) {
      lines.push(orderItemLine(entry));
    });

    lines.push("", "Total: " + formatMoney(total));

    if (savings > 0.005) {
      lines.push("Ahorro con ofertas: " + formatMoney(savings));
    }

    lines.push(
      "",
      "El costo de envío se confirma según tu zona.",
      "Pago: contra entrega o transferencia (BHD, Banreservas o Popular).",
      "¿Me confirman disponibilidad y entrega?"
    );

    return lines.join("\n");
  }

  // Si la API no puede guardar el pedido (por ejemplo, antes de aplicar la
  // migración de puntos o ante una caída), la tienda no debe bloquear la
  // venta: se envía el mismo pedido por WhatsApp con los datos del carrito.
  function buildFallbackOrderMessage(entries, total, savings, descuento, ganados, telefono, nombre) {
    var lines = [
      "¡Hola " + cfg.storeName + "! 👋",
      "",
      "Quiero hacer este pedido:"
    ];

    entries.forEach(function (entry) {
      lines.push(orderItemLine(entry));
    });

    lines.push("", "Total: " + formatMoney(total));

    if (savings > 0.005) {
      lines.push("Ahorro con ofertas: " + formatMoney(savings));
    }

    if (descuento > 0.005) {
      lines.push(
        "⭐ Usé " + puntos.puntosCanje + " Puntos Cueva: −" +
        formatMoney(descuento)
      );
    }

    lines.push(
      "⭐ Este pedido me suma " + ganados +
      (ganados === 1 ? " punto." : " puntos.")
    );

    if (nombre) {
      lines.push("", "Nombre: " + nombre);
    }
    if (telefono) {
      lines.push("WhatsApp: " + telefono);
    }

    lines.push(
      "",
      "El costo de envío se confirma según tu zona.",
      "Pago: contra entrega o transferencia (BHD, Banreservas o Popular).",
      "¿Me confirman disponibilidad y entrega?"
    );

    return lines.join("\n");
  }

  function buildOrderMessage(order) {
    var pedido = order.pedido || {};
    var resumen = order.puntos || {};
    var lines = [
      "¡Hola " + cfg.storeName + "! 👋",
      "",
      "Quiero hacer este pedido:"
    ];

    (pedido.items || []).forEach(function (item) {
      lines.push(orderItemLine(item));
    });

    lines.push("", "Total: " + formatMoney(pedido.total));

    if (Number(pedido.ahorro) > 0.005) {
      lines.push("Ahorro con ofertas: " + formatMoney(pedido.ahorro));
    }

    if (Number(pedido.puntosCanjeados) > 0) {
      lines.push(
        "⭐ Usé " + pedido.puntosCanjeados + " Puntos Cueva: −" +
        formatMoney(pedido.descuento)
      );
    }

    var ganados = Number(pedido.puntosGanados) || 0;
    lines.push(
      "⭐ Este pedido me suma " + ganados + (ganados === 1 ? " punto." : " puntos.")
    );

    if (resumen && resumen.telefono) {
      var balance =
        "Mi saldo: " + formatearPuntos(resumen.disponible) +
        " puntos disponibles";
      if (Number(resumen.pendientes) > 0) {
        balance += " y " + formatearPuntos(resumen.pendientes) + " pendientes";
      }
      lines.push(balance + ".");
    }

    lines.push(
      "",
      "El costo de envío se confirma según tu zona.",
      "Pago: contra entrega o transferencia (BHD, Banreservas o Popular).",
      "Pedido web: " + String(pedido.id || "").slice(0, 8) + ".",
      "¿Me confirman disponibilidad y entrega?"
    );

    return lines.join("\n");
  }

  function renderCart() {
    if (!cartPanel || !cartItemsEl) {
      return;
    }

    var entries = cartEntries();
    var subtotal = 0;
    var regularSubtotal = 0;
    var units = 0;
    var savings = 0;

    cartItemsEl.textContent = "";

    entries.forEach(function (entry) {
      subtotal += entry.lineTotal;
      regularSubtotal += entry.base * entry.quantity;
      units += entry.quantity;
      savings += (entry.base - entry.price) * entry.quantity;
      var lineMax = Math.min(
        99,
        cardStock(entry.card) - productQuantityInCart(entry.id, entry.key)
      );
      cartItemsEl.appendChild(cartItemElement(entry, Math.max(entry.quantity, lineMax)));
    });

    subtotal = Math.round(subtotal * 100) / 100;
    regularSubtotal = Math.round(regularSubtotal * 100) / 100;
    savings = Math.round(savings * 100) / 100;

    var telefono = normalizarTelefono(customer.telefono);
    var disponible =
      puntosSaldo && puntosConsultados === telefono
        ? Math.max(0, Number(puntosSaldo.disponible) || 0)
        : 0;
    var puedeCanjear =
      Boolean(telefono) &&
      Boolean(puntosSaldo) &&
      disponible >= Number(puntos.puntosCanje) &&
      subtotal > 0;

    if (!puedeCanjear) {
      usarPuntos = false;
    }

    var descuento = puedeCanjear && usarPuntos
      ? Math.min(Number(puntos.descuentoCanje) || 0, subtotal)
      : 0;
    descuento = Math.round(descuento * 100) / 100;
    var total = Math.round(Math.max(0, subtotal - descuento) * 100) / 100;
    var ganados = puntosGanadosPor(total);

    var isEmpty = entries.length === 0;
    cartEmptyEl.hidden = !isEmpty;
    cartItemsEl.hidden = isEmpty;

    cartCountEls.forEach(function (el) {
      el.textContent = String(units);
      el.hidden = units === 0;
    });

    if (cartHeadCount) {
      cartHeadCount.textContent = String(units);
    }

    if (cartToggle) {
      cartToggle.setAttribute(
        "aria-label",
        units > 0
          ? "Abrir carrito, " + units + (units === 1 ? " producto" : " productos")
          : "Abrir carrito de compras"
      );
    }

    if (cartCustomerEl) {
      cartCustomerEl.hidden = isEmpty;
    }

    if (cartPointsEl) {
      cartPointsEl.hidden = isEmpty;
    }

    if (!isEmpty) {
      if (cartPointsLine) {
        cartPointsLine.textContent =
          "⭐ Este pedido te suma " +
          formatearPuntos(ganados) +
          (ganados === 1 ? " punto" : " puntos");
      }

      if (cartPointsBalance) {
        if (!telefono) {
          cartPointsBalance.textContent =
            "Escribe tu WhatsApp para consultar tu saldo.";
        } else if (puntosConsultados !== telefono) {
          cartPointsBalance.textContent = "Consultando tus puntos…";
        } else if (!puntosSaldo) {
          cartPointsBalance.textContent =
            "No pudimos consultar tus puntos ahora mismo.";
        } else {
          var pendientes = Math.max(0, Number(puntosSaldo.pendientes) || 0);
          var texto =
            "Tienes " +
            formatearPuntos(disponible) +
            " puntos disponibles" +
            (pendientes > 0
              ? " y " + formatearPuntos(pendientes) + " pendientes"
              : "") +
            ".";
          if (disponible < Number(puntos.puntosCanje)) {
            texto +=
              " Te faltan " +
              formatearPuntos(Number(puntos.puntosCanje) - disponible) +
              " para tus RD$" +
              formatearPuntos(puntos.descuentoCanje) +
              ".";
          }
          cartPointsBalance.textContent = texto;
        }
      }
    }

    if (cartRedeemWrap) {
      cartRedeemWrap.hidden = !puedeCanjear;
    }

    if (cartRedeemInput) {
      cartRedeemInput.checked = Boolean(puedeCanjear && usarPuntos);
    }

    if (cartRedeemRow) {
      cartRedeemRow.hidden = descuento <= 0.005;
    }

    if (cartRedeemAmount) {
      cartRedeemAmount.textContent = "−" + formatMoney(descuento);
    }

    if (cartPhoneHint) {
      var escribioTelefono = String(customer.telefono || "").trim().length > 0;
      cartPhoneHint.classList.toggle(
        "is-error",
        escribioTelefono && !telefono
      );
      cartPhoneHint.textContent = telefono
        ? "Guardamos tus puntos con este número."
        : "Escribe un WhatsApp de 10 dígitos (809, 829 o 849).";
    }

    if (cartSubtotalEl) {
      cartSubtotalEl.textContent = formatMoney(regularSubtotal);
    }

    if (cartPointsTotalEl) {
      cartPointsTotalEl.textContent =
        "+" + formatearPuntos(ganados) + (ganados === 1 ? " pt" : " pts");
    }

    if (cartPointsRow) {
      cartPointsRow.hidden = isEmpty;
    }

    if (cartTotalEl) {
      cartTotalEl.textContent = formatMoney(total);
    }

    if (cartUnitsEl) {
      cartUnitsEl.textContent = units + (units === 1 ? " unidad" : " unidades");
    }

    if (cartSavingsEl) {
      cartSavingsEl.textContent = "−" + formatMoney(savings);
    }

    if (cartSavingsRow) {
      cartSavingsRow.hidden = savings <= 0.005;
    }

    if (cartClearBtn) {
      cartClearBtn.hidden = isEmpty;
    }

    if (cartWaLink) {
      if (isEmpty) {
        cartWaLink.href = "#";
        cartWaLink.setAttribute("aria-disabled", "true");
        cartWaLink.classList.add("is-disabled");
      } else {
        cartWaLink.href = whatsappLink(
          buildCartMessage(entries, total, savings)
        );
        cartWaLink.target = "_blank";
        cartWaLink.rel = "noopener noreferrer";
        cartWaLink.removeAttribute("aria-disabled");
        cartWaLink.classList.remove("is-disabled");
      }
    }
  }

  function consultarSaldoCliente(telefono) {
    if (!telefono) {
      puntosSaldo = null;
      puntosConsultados = "";
      renderCart();
      return;
    }

    fetch("/api/puntos/saldo?telefono=" + encodeURIComponent(telefono), {
      headers: { Accept: "application/json" },
      credentials: "same-origin"
    })
      .then(function (response) {
        return response.json().then(function (payload) {
          return { ok: response.ok && payload && payload.ok, payload: payload };
        });
      })
      .then(function (result) {
        if (normalizarTelefono(customer.telefono) !== telefono) {
          return;
        }
        puntosSaldo = result.ok ? result.payload.data : null;
        puntosConsultados = telefono;
        renderCart();
      })
      .catch(function () {
        if (normalizarTelefono(customer.telefono) !== telefono) {
          return;
        }
        puntosSaldo = null;
        puntosConsultados = telefono;
        renderCart();
      });
  }

  function schedulePuntosLookup() {
    var telefono = normalizarTelefono(customer.telefono);
    window.clearTimeout(puntosTimer);

    if (!telefono) {
      puntosSaldo = null;
      puntosConsultados = "";
      usarPuntos = false;
      renderCart();
      return;
    }

    if (telefono === puntosConsultados) {
      renderCart();
      return;
    }

    renderCart();
    puntosTimer = window.setTimeout(function () {
      consultarSaldoCliente(telefono);
    }, 400);
  }

  function sincronizarCamposCliente() {
    if (cartNameInput && cartNameInput.value !== customer.nombre) {
      cartNameInput.value = customer.nombre;
    }
    if (cartPhoneInput && cartPhoneInput.value !== customer.telefono) {
      cartPhoneInput.value = customer.telefono;
    }
  }

  function openCart(trigger) {
    if (!cartPanel) {
      return;
    }

    lastCartTrigger = trigger || document.activeElement;
    if (isMenuOpen()) {
      closeMenu(false);
    }

    cartPanel.classList.add("is-open");
    cartPanel.setAttribute("aria-hidden", "false");
    document.body.classList.add("cart-open");

    if (cartToggle) {
      cartToggle.setAttribute("aria-expanded", "true");
    }

    if (cartBackdrop) {
      cartBackdrop.hidden = false;
      // Fuerza el frame para que la transición de opacidad se vea.
      void cartBackdrop.offsetWidth;
      cartBackdrop.classList.add("is-visible");
    }

    window.setTimeout(function () {
      var closeButton = cartPanel.querySelector(".cart-panel__close");
      if (closeButton && cartPanel.classList.contains("is-open")) {
        closeButton.focus({ preventScroll: true });
      }
    }, 90);
  }

  function closeCart() {
    if (!cartPanel) {
      return;
    }

    cartPanel.classList.remove("is-open");
    cartPanel.setAttribute("aria-hidden", "true");
    document.body.classList.remove("cart-open");

    if (cartToggle) {
      cartToggle.setAttribute("aria-expanded", "false");
    }

    if (cartBackdrop) {
      cartBackdrop.classList.remove("is-visible");
      window.setTimeout(function () {
        if (!cartPanel.classList.contains("is-open")) {
          cartBackdrop.hidden = true;
        }
      }, 320);
    }

    if (
      lastCartTrigger &&
      typeof lastCartTrigger.focus === "function" &&
      document.contains(lastCartTrigger)
    ) {
      lastCartTrigger.focus({ preventScroll: true });
    }
  }

  if (cartToggle) {
    cartToggle.addEventListener("click", function () {
      if (cartPanel.classList.contains("is-open")) {
        closeCart();
      } else {
        openCart(cartToggle);
      }
    });
  }

  document.querySelectorAll("[data-cart-close]").forEach(function (button) {
    button.addEventListener("click", closeCart);
  });

  if (cartContinue) {
    cartContinue.addEventListener("click", function () {
      closeCart();
    });
  }

  if (cartClearBtn) {
    cartClearBtn.addEventListener("click", function () {
      cart = {};
      usarPuntos = false;
      saveCart();
      setCartMessage("", "");
      renderCart();
    });
  }

  if (cartNameInput) {
    cartNameInput.value = customer.nombre;
    cartNameInput.addEventListener("input", function () {
      customer.nombre = this.value.slice(0, 80);
      saveCustomer();
    });
  }

  if (cartPhoneInput) {
    cartPhoneInput.value = customer.telefono;
    cartPhoneInput.addEventListener("input", function () {
      customer.telefono = this.value.slice(0, 20);
      saveCustomer();
      schedulePuntosLookup();
    });
    cartPhoneInput.addEventListener("blur", function () {
      var telefono = normalizarTelefono(customer.telefono);
      if (telefono) {
        customer.telefono = telefono;
        this.value = telefono;
        saveCustomer();
        schedulePuntosLookup();
      }
    });
  }

  if (cartRedeemInput) {
    cartRedeemInput.addEventListener("change", function () {
      usarPuntos = Boolean(this.checked);
      setCartMessage("", "");
      renderCart();
    });
  }

  if (cartWaLink) {
    cartWaLink.addEventListener("click", function (event) {
      if (!cartEntries().length) {
        event.preventDefault();
        return;
      }

      event.preventDefault();

      if (enviandoPedido) {
        return;
      }

      var entries = cartEntries();
      var nombre = String(customer.nombre || "").trim();
      var telefono = normalizarTelefono(customer.telefono);

      if (nombre.length < 2 || !telefono) {
        if (nombre.length < 2 && cartNameInput) {
          cartNameInput.focus();
        } else if (cartPhoneInput) {
          cartPhoneInput.focus();
        }
        if (cartPhoneHint && !telefono) {
          cartPhoneHint.classList.add("is-error");
          cartPhoneHint.textContent =
            "Escribe un WhatsApp de 10 dígitos (809, 829 o 849).";
        }
        setCartMessage(
          "Escribe tu nombre y un WhatsApp válido para guardar los puntos.",
          "error"
        );
        return;
      }

      customer.nombre = nombre;
      customer.telefono = telefono;
      saveCustomer();
      sincronizarCamposCliente();

      var waWindow = window.open("", "_blank");
      setCartBusy(true);
      setCartMessage("Guardando tu pedido…", "");

      fetch("/api/puntos/pedido", {
        method: "POST",
        credentials: "same-origin",
        headers: {
          "Content-Type": "application/json",
          "X-CB-Request": "1",
          Accept: "application/json"
        },
        body: JSON.stringify({
          nombre: nombre,
          telefono: telefono,
          usarPuntos: Boolean(
            usarPuntos &&
              puntosSaldo &&
              Number(puntosSaldo.disponible) >= Number(puntos.puntosCanje)
          ),
          items: entries.map(function (entry) {
            return {
              id: entry.id,
              quantity: entry.quantity,
              color: entry.color || null,
              microphone:
                typeof entry.microphone === "boolean" ? entry.microphone : null
            };
          })
        })
      })
        .then(function (response) {
          return response.json().then(function (payload) {
            return {
              ok: response.ok && payload && payload.ok,
              status: response.status,
              payload: payload
            };
          });
        })
        .then(function (result) {
          if (!result.ok) {
            var message =
              result.payload &&
              result.payload.error &&
              result.payload.error.message
                ? result.payload.error.message
                : "No pudimos guardar tu pedido. Inténtalo de nuevo.";
            var apiError = new Error(message);
            // 409/422 son errores de datos (saldo insuficiente, producto
            // agotado...). El resto no debe impedir completar la venta.
            apiError.allowWhatsAppFallback =
              result.status !== 409 && result.status !== 422;
            throw apiError;
          }

          var data = result.payload.data;
          var url = whatsappLink(buildOrderMessage(data));

          if (data.puntos) {
            puntosSaldo = data.puntos;
            puntosConsultados = telefono;
          }

          cart = {};
          usarPuntos = false;
          saveCart();
          setCartBusy(false);
          renderCart();
          setCartMessage(
            "Pedido guardado. Te llevamos a WhatsApp para confirmarlo.",
            "success"
          );

          document.dispatchEvent(
            new CustomEvent("cueva:puntos", {
              detail: { telefono: telefono, puntos: data.puntos || null }
            })
          );

          if (waWindow && !waWindow.closed) {
            waWindow.location.href = url;
          } else {
            window.location.href = url;
          }
        })
        .catch(function (error) {
          if (error && error.allowWhatsAppFallback) {
            var fallbackEntries = cartEntries();
            var fallbackSubtotal = 0;
            var fallbackSavings = 0;

            fallbackEntries.forEach(function (entry) {
              fallbackSubtotal += entry.lineTotal;
              fallbackSavings += (entry.base - entry.price) * entry.quantity;
            });

            fallbackSubtotal = Math.round(fallbackSubtotal * 100) / 100;
            fallbackSavings = Math.round(fallbackSavings * 100) / 100;

            var disponible =
              puntosSaldo && puntosConsultados === telefono
                ? Math.max(0, Number(puntosSaldo.disponible) || 0)
                : 0;
            var fallbackDescuento =
              usarPuntos && disponible >= Number(puntos.puntosCanje)
                ? Math.min(Number(puntos.descuentoCanje) || 0, fallbackSubtotal)
                : 0;
            fallbackDescuento = Math.round(fallbackDescuento * 100) / 100;

            var fallbackTotal = Math.round(
              Math.max(0, fallbackSubtotal - fallbackDescuento) * 100
            ) / 100;
            var fallbackGanados = puntosGanadosPor(fallbackTotal);
            var fallbackUrl = whatsappLink(
              buildFallbackOrderMessage(
                fallbackEntries,
                fallbackTotal,
                fallbackSavings,
                fallbackDescuento,
                fallbackGanados,
                telefono,
                nombre
              )
            );

            cart = {};
            usarPuntos = false;
            saveCart();
            setCartBusy(false);
            renderCart();
            setCartMessage(
              "No pudimos guardar los puntos, pero tu pedido sigue por WhatsApp.",
              "success"
            );

            if (waWindow && !waWindow.closed) {
              waWindow.location.href = fallbackUrl;
            } else {
              window.location.href = fallbackUrl;
            }
            return;
          }

          if (waWindow && !waWindow.closed) {
            waWindow.close();
          }
          setCartBusy(false);
          setCartMessage(
            error && error.message
              ? error.message
              : "No pudimos guardar tu pedido. Revisa tu conexión e inténtalo de nuevo.",
            "error"
          );
        });
    });
  }

  if (cartItemsEl) {
    cartItemsEl.addEventListener("click", function (event) {
      var button = event.target.closest(
        "[data-cart-dec], [data-cart-inc], [data-cart-remove]"
      );
      if (!button) {
        return;
      }

      var item = button.closest("[data-cart-item]");
      if (!item) {
        return;
      }

      var key = item.getAttribute("data-cart-item");
      var entry = cartEntries().filter(function (candidate) {
        return candidate.key === key;
      })[0];

      if (!entry) {
        return;
      }

      if (button.hasAttribute("data-cart-inc")) {
        setCartQuantity(key, entry.quantity + 1);
      } else if (button.hasAttribute("data-cart-dec")) {
        setCartQuantity(key, entry.quantity - 1);
      } else {
        setCartQuantity(key, 0);
      }
    });
  }

  // Delegación: también funciona con tarjetas nuevas del catálogo remoto.
  document.addEventListener("click", function (event) {
    var target = event.target;
    if (!(target instanceof Element)) {
      return;
    }

    var qtyButton = target.closest("[data-card-qty-dec], [data-card-qty-inc]");
    if (qtyButton) {
      var qtyCard = qtyButton.closest("[data-product-card]");
      if (qtyCard) {
        adjustCardQuantity(
          qtyCard,
          qtyButton.hasAttribute("data-card-qty-inc") ? 1 : -1
        );
      }
      return;
    }

    var addButton = target.closest("[data-add-to-cart]");
    if (addButton) {
      var addCard = addButton.closest("[data-product-card]");
      if (addCard && !cardSoldOut(addCard)) {
        addToCart(addCard, addButton);
      }
      return;
    }

    var shareButton = target.closest("[data-share-product]");
    if (shareButton) {
      var shareCard = shareButton.closest("[data-product-card]");
      if (shareCard) {
        openShare(shareCard, shareButton);
      }
    }
  });

  document.addEventListener("keydown", function (event) {
    if (event.key === "Escape" && cartPanel && cartPanel.classList.contains("is-open")) {
      closeCart();
    }
  });

  // Si el catálogo cambia (stock, variantes u ofertas), ajusta el carrito
  // guardado a las tarjetas vigentes sin perder las líneas válidas.
  document.addEventListener("cueva:catalog", function () {
    normalizeCart();
    renderCart();
  });

  if (cartPanel) {
    cartPanel.addEventListener("keydown", function (event) {
      if (event.key !== "Tab") {
        return;
      }

      var focusable = Array.prototype.slice.call(
        cartPanel.querySelectorAll(
          'a[href]:not([aria-disabled="true"]), button:not([hidden]):not([disabled]), [tabindex]:not([tabindex="-1"])'
        )
      );

      if (!focusable.length) {
        return;
      }

      var first = focusable[0];
      var last = focusable[focusable.length - 1];

      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    });
  }

  window.addEventListener("storage", function (event) {
    if (event.key === CART_KEY) {
      cart = loadCart();
      renderCart();
    }
  });

  renderCart();
  if (normalizarTelefono(customer.telefono)) {
    schedulePuntosLookup();
  }


  /* ----------------------------------------------------------------------
     Compartir productos
     ---------------------------------------------------------------------- */
  var shareDialog = document.getElementById("share-dialog");
  var shareBackdrop = document.querySelector(".share-backdrop");
  var shareImage = document.querySelector("[data-share-image]");
  var shareName = document.querySelector("[data-share-name]");
  var shareDesc = document.querySelector("[data-share-desc]");
  var sharePrice = document.querySelector("[data-share-price]");
  var shareStatus = document.querySelector("[data-share-status]");
  var shareUrlInput = document.querySelector("[data-share-url]");
  var shareWa = document.querySelector("[data-share-wa]");
  var shareGmail = document.querySelector("[data-share-gmail]");
  var shareTelegram = document.querySelector("[data-share-telegram]");
  var shareFacebook = document.querySelector("[data-share-facebook]");
  var shareX = document.querySelector("[data-share-x]");
  var shareNative = document.querySelector("[data-share-native]");
  var shareCopy = document.querySelector("[data-share-copy]");
  var shareCopyLabel = document.querySelector("[data-share-copy-label]");
  var shareProduct = null;
  var shareFile = null;
  var lastShareTrigger = null;

  function absoluteUrl(path) {
    try {
      return new URL(path, window.location.href).href;
    } catch (error) {
      return path;
    }
  }

  function productShareData(card) {
    var description = card.querySelector(".product-card__desc");
    var price = card.querySelector("[data-price-now]");
    var image = card.querySelector("img");
    var base = new URL(window.location.href);
    base.search = "";
    base.hash = card.id;

    return {
      id: card.id,
      name: (card.getAttribute("data-name") || "Producto").trim(),
      description: description
        ? description.textContent.replace(/\s+/g, " ").trim()
        : "",
      price: price ? price.textContent.trim() : "",
      image: image ? absoluteUrl(image.getAttribute("src")) : "",
      url: base.href
    };
  }

  function shareMessage(data) {
    var lines = [
      "Mira este producto de " + cfg.storeName + ":",
      "",
      data.name
    ];

    if (data.description) {
      lines.push(data.description);
    }

    lines.push("", "Precio: " + data.price, "Producto: " + data.url);

    if (data.image) {
      lines.push("Foto: " + data.image);
    }

    return lines.join("\n");
  }

  function shareShortMessage(data) {
    return (
      data.name +
      (data.price ? " — " + data.price : "") +
      (data.description ? "\n" + data.description : "")
    );
  }

  function shareNetworkLink(network, data) {
    var message = shareMessage(data);

    switch (network) {
      case "whatsapp":
        return "https://wa.me/?text=" + encodeURIComponent(message);
      case "gmail":
        return (
          "https://mail.google.com/mail/?view=cm&fs=1&su=" +
          encodeURIComponent("Producto de " + cfg.storeName + ": " + data.name) +
          "&body=" +
          encodeURIComponent(message)
        );
      case "telegram":
        return (
          "https://t.me/share/url?url=" +
          encodeURIComponent(data.url) +
          "&text=" +
          encodeURIComponent(shareShortMessage(data))
        );
      case "facebook":
        return (
          "https://www.facebook.com/sharer/sharer.php?u=" +
          encodeURIComponent(data.url)
        );
      case "x":
        return (
          "https://twitter.com/intent/tweet?text=" +
          encodeURIComponent(shareShortMessage(data)) +
          "&url=" +
          encodeURIComponent(data.url)
        );
      default:
        return data.url;
    }
  }

  function prepareShareFile(data) {
    shareFile = null;

    if (!data.image || typeof window.fetch !== "function") {
      return;
    }

    window
      .fetch(data.image)
      .then(function (response) {
        if (!response.ok) {
          throw new Error("No se pudo cargar la imagen");
        }
        return response.blob();
      })
      .then(function (blob) {
        if (!blob || !/^image\//.test(blob.type) || shareProduct !== data) {
          return;
        }
        var extension = (blob.type.split("/")[1] || "webp").split("+")[0];
        try {
          shareFile = new File([blob], data.id + "." + extension, {
            type: blob.type
          });
        } catch (error) {
          shareFile = null;
        }
      })
      .catch(function () {
        shareFile = null;
      });
  }

  function setShareLink(link, network) {
    if (!link || !shareProduct) {
      return;
    }
    link.href = shareNetworkLink(network, shareProduct);
  }

  function openShare(card, trigger) {
    if (!shareDialog || !card) {
      return;
    }

    lastShareTrigger = trigger || document.activeElement;

    if (cartPanel && cartPanel.classList.contains("is-open")) {
      closeCart();
    }

    shareProduct = productShareData(card);
    shareImage.src = shareProduct.image;
    shareImage.alt = shareProduct.name;
    shareName.textContent = shareProduct.name;
    shareDesc.textContent = shareProduct.description;
    sharePrice.textContent = shareProduct.price;
    shareStatus.textContent = "";
    shareCopyLabel.textContent = "Copiar enlace";
    shareCopy.classList.remove("is-copied");

    if (shareUrlInput) {
      shareUrlInput.value = shareProduct.url;
    }

    setShareLink(shareWa, "whatsapp");
    setShareLink(shareGmail, "gmail");
    setShareLink(shareTelegram, "telegram");
    setShareLink(shareFacebook, "facebook");
    setShareLink(shareX, "x");

    if (shareNative) {
      shareNative.hidden = typeof navigator.share !== "function";
    }

    prepareShareFile(shareProduct);

    if (window.CuevaStatus) {
      window.CuevaStatus.load(card);
    }

    shareDialog.classList.add("is-open");
    shareDialog.setAttribute("aria-hidden", "false");
    document.body.classList.add("share-open");

    if (shareBackdrop) {
      shareBackdrop.hidden = false;
      void shareBackdrop.offsetWidth;
      shareBackdrop.classList.add("is-visible");
    }

    window.setTimeout(function () {
      var closeButton = shareDialog.querySelector(".share-dialog__close");
      var focusInside = shareDialog.contains(document.activeElement);

      if (
        closeButton &&
        shareDialog.classList.contains("is-open") &&
        !focusInside
      ) {
        closeButton.focus({ preventScroll: true });
      }
    }, 90);
  }

  function closeShare() {
    if (!shareDialog) {
      return;
    }

    shareDialog.classList.remove("is-open");
    shareDialog.setAttribute("aria-hidden", "true");
    document.body.classList.remove("share-open");

    if (window.CuevaStatus) {
      window.CuevaStatus.reset();
    }

    if (shareBackdrop) {
      shareBackdrop.classList.remove("is-visible");
      window.setTimeout(function () {
        if (!shareDialog.classList.contains("is-open")) {
          shareBackdrop.hidden = true;
        }
      }, 280);
    }

    if (
      lastShareTrigger &&
      typeof lastShareTrigger.focus === "function" &&
      document.contains(lastShareTrigger)
    ) {
      lastShareTrigger.focus({ preventScroll: true });
    }
  }

  function selectShareUrl() {
    if (!shareUrlInput) {
      return;
    }
    shareUrlInput.focus({ preventScroll: true });
    shareUrlInput.select();
  }

  function copyShareLink() {
    if (!shareProduct) {
      return;
    }

    var value = shareProduct.url;
    var fallback = function () {
      var area = document.createElement("textarea");
      area.value = value;
      area.setAttribute("readonly", "");
      area.style.cssText = "position:fixed;top:-1000px;left:-1000px;opacity:0";
      document.body.appendChild(area);
      area.select();
      var copied = false;
      try {
        copied = document.execCommand("copy");
      } catch (error) {
        copied = false;
      }
      document.body.removeChild(area);
      return copied;
    };

    var done = function () {
      shareStatus.textContent = "Enlace del producto copiado.";
      shareCopyLabel.textContent = "¡Copiado!";
      shareCopy.classList.add("is-copied");
      window.setTimeout(function () {
        if (!shareDialog.classList.contains("is-open")) {
          return;
        }
        shareCopyLabel.textContent = "Copiar enlace";
        shareCopy.classList.remove("is-copied");
      }, 2200);
    };

    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(value).then(done).catch(function () {
        if (fallback()) {
          done();
        } else {
          shareStatus.textContent = "Copia el enlace manualmente:";
          selectShareUrl();
        }
      });
    } else if (fallback()) {
      done();
    } else {
      shareStatus.textContent = "Copia el enlace manualmente:";
      selectShareUrl();
    }
  }

  document.querySelectorAll("[data-share-close]").forEach(function (element) {
    element.addEventListener("click", closeShare);
  });

  if (shareCopy) {
    shareCopy.addEventListener("click", copyShareLink);
  }

  if (shareUrlInput) {
    shareUrlInput.addEventListener("focus", selectShareUrl);
    shareUrlInput.addEventListener("click", selectShareUrl);
  }

  if (shareNative) {
    shareNative.addEventListener("click", function () {
      if (!shareProduct || typeof navigator.share !== "function") {
        return;
      }

      var payload = {
        title: shareProduct.name + " — " + cfg.storeName,
        text: shareMessage(shareProduct),
        url: shareProduct.url
      };

      try {
        if (
          shareFile &&
          typeof navigator.canShare === "function" &&
          navigator.canShare({ files: [shareFile] })
        ) {
          payload.files = [shareFile];
          delete payload.url;
        }

        var result = navigator.share(payload);
        if (result && typeof result.then === "function") {
          result.then(closeShare).catch(function (error) {
            if (error && error.name === "AbortError") {
              return;
            }
            shareStatus.textContent =
              "No se pudo abrir el menú del sistema. Usa una de las opciones.";
          });
        } else {
          closeShare();
        }
      } catch (error) {
        shareStatus.textContent =
          "No se pudo abrir el menú del sistema. Usa una de las opciones.";
      }
    });
  }

  shareDialog.querySelectorAll("a.share-target").forEach(function (link) {
    link.addEventListener("click", function () {
      window.setTimeout(function () {
        closeShare();
      }, 180);
    });
  });

  document.addEventListener("keydown", function (event) {
    if (
      event.key === "Escape" &&
      shareDialog &&
      shareDialog.classList.contains("is-open")
    ) {
      closeShare();
    }
  });

  if (shareDialog) {
    shareDialog.addEventListener("keydown", function (event) {
      if (event.key !== "Tab") {
        return;
      }

      var focusable = Array.prototype.slice.call(
        shareDialog.querySelectorAll(
          'a[href]:not([aria-disabled="true"]), button:not([hidden]):not([disabled]), [tabindex]:not([tabindex="-1"])'
        )
      );

      if (!focusable.length) {
        return;
      }

      var first = focusable[0];
      var last = focusable[focusable.length - 1];

      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    });
  }

  /* ----------------------------------------------------------------------
     Contador de ofertas flash hasta medianoche
     ---------------------------------------------------------------------- */
  var countdowns = Array.prototype.slice.call(
    document.querySelectorAll("[data-countdown]")
  );

  function pad(value) {
    return String(value).padStart(2, "0");
  }

  function updateCountdown() {
    if (!countdowns.length) {
      return;
    }

    var now = new Date();

    // Al cruzar la medianoche, cambia la rotación en el acto.
    if (offersDayKey && dayKey(now) !== offersDayKey) {
      applyDailyOffers();
    }

    var end = nextSantoDomingoMidnight(now);
    var remaining = Math.max(0, end.getTime() - now.getTime());

    var hours = Math.floor(remaining / 3600000);
    var minutes = Math.floor(remaining / 60000) % 60;
    var seconds = Math.floor(remaining / 1000) % 60;
    var label = pad(hours) + ":" + pad(minutes) + ":" + pad(seconds);

    countdowns.forEach(function (el) {
      el.textContent = label;
    });
  }

  if (cfg.offersEndAtMidnight) {
    updateCountdown();
    window.setInterval(updateCountdown, 1000);
    document.addEventListener("visibilitychange", function () {
      if (!document.hidden) {
        updateCountdown();
      }
    });
  }

  /* ----------------------------------------------------------------------
     Filtros del catálogo
     ---------------------------------------------------------------------- */
  var filterButtons = [];
  var priceFilterButtons = [];

  function refreshFilterButtons() {
    filterButtons = Array.prototype.slice.call(
      document.querySelectorAll("[data-filter]")
    );
    priceFilterButtons = Array.prototype.slice.call(
      document.querySelectorAll("[data-price-filter]")
    );
  }

  refreshFilterButtons();
  var emptyState = document.querySelector("[data-empty]");
  var currentFilter = "all";
  var currentPriceFilter = "all";
  var currentSearch = "";
  var onlyAvailable = false;
  var catalogSearchInput = document.querySelector("[data-catalog-search]");
  var catalogAvailableInput = document.querySelector("[data-filter-available]");

  function normalizeSearchText(value) {
    var text = String(value || "").toLocaleLowerCase("es");
    if (text.normalize) {
      text = text.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
    }
    return text.replace(/\s+/g, " ").trim();
  }

  function matchesFilter(card, filter) {
    if (filter === "all") {
      return true;
    }

    if (filter.indexOf("desc-") === 0) {
      return card.getAttribute("data-discount") === filter.replace("desc-", "");
    }

    return card.getAttribute("data-category") === filter;
  }

  function matchesPrice(card, priceFilter) {
    if (!priceFilter || priceFilter === "all") {
      return true;
    }
    var price = cardPricing(card).price;
    if (priceFilter === "lt500") return price < 500;
    if (priceFilter === "500-1000") return price >= 500 && price < 1000;
    if (priceFilter === "1000-1500") return price >= 1000 && price <= 1500;
    if (priceFilter === "gt1500") return price > 1500;
    return true;
  }

  function matchesSearch(card) {
    if (!currentSearch) {
      return true;
    }
    var name = normalizeSearchText(card.getAttribute("data-name") || "");
    return name.indexOf(currentSearch) !== -1;
  }

  function applyCatalogFilters(options) {
    var settings = options || {};
    var visibleCount = 0;

    filterButtons.forEach(function (button) {
      var isActive = button.getAttribute("data-filter") === currentFilter;
      button.classList.toggle("is-active", isActive);
      button.setAttribute("aria-pressed", String(isActive));
    });

    priceFilterButtons.forEach(function (button) {
      var isActive =
        button.getAttribute("data-price-filter") === currentPriceFilter;
      button.classList.toggle("is-active", isActive);
      button.setAttribute("aria-pressed", String(isActive));
    });

    productCards.forEach(function (card) {
      var show =
        matchesFilter(card, currentFilter) &&
        matchesPrice(card, currentPriceFilter) &&
        matchesSearch(card) &&
        (!onlyAvailable || !cardSoldOut(card));
      card.hidden = !show;
      card.classList.remove("is-filtering");

      if (show) {
        // Reinicia la animación de entrada de la tarjeta.
        void card.offsetWidth;
        card.classList.add("is-filtering");
        visibleCount += 1;
      }
    });

    if (emptyState) {
      emptyState.hidden = visibleCount !== 0;
    }

    if (settings.scroll) {
      var catalog = document.getElementById("tienda");
      if (catalog) {
        catalog.scrollIntoView({
          behavior: prefersReducedMotion ? "auto" : "smooth",
          block: "start"
        });
      }
    }

    if (settings.focus) {
      var activeButton = filterButtons.find(function (button) {
        return button.getAttribute("data-filter") === currentFilter;
      });
      if (activeButton) {
        activeButton.focus({ preventScroll: true });
      }
    }
  }

  function applyFilter(filter, options) {
    currentFilter = filter;
    applyCatalogFilters(options);
  }

  // Delegación: también cubre las categorías nuevas del catálogo remoto.
  var filtersEl = document.querySelector(".filters");
  if (filtersEl) {
    filtersEl.addEventListener("click", function (event) {
      var button = event.target.closest("[data-filter]");
      if (button && filtersEl.contains(button)) {
        applyFilter(button.getAttribute("data-filter"));
      }
    });
  }

  document.querySelectorAll("[data-filter-link]").forEach(function (link) {
    link.addEventListener("click", function (event) {
      event.preventDefault();
      applyFilter(link.getAttribute("data-filter-link"), {
        scroll: true,
        focus: event.detail === 0
      });
    });
  });

  if (catalogSearchInput) {
    catalogSearchInput.addEventListener("input", function () {
      currentSearch = normalizeSearchText(catalogSearchInput.value);
      applyCatalogFilters();
    });
  }

  if (catalogAvailableInput) {
    catalogAvailableInput.addEventListener("change", function () {
      onlyAvailable = Boolean(catalogAvailableInput.checked);
      applyCatalogFilters();
    });
  }

  var priceFiltersEl = document.querySelector(".price-filters");
  if (priceFiltersEl) {
    priceFiltersEl.addEventListener("click", function (event) {
      var button = event.target.closest("[data-price-filter]");
      if (!button || !priceFiltersEl.contains(button)) {
        return;
      }
      currentPriceFilter = button.getAttribute("data-price-filter") || "all";
      applyCatalogFilters();
    });
  }

  function resetCatalogFilters() {
    currentFilter = "all";
    currentPriceFilter = "all";
    currentSearch = "";
    onlyAvailable = false;
    if (catalogSearchInput) catalogSearchInput.value = "";
    if (catalogAvailableInput) catalogAvailableInput.checked = false;
    applyCatalogFilters();
  }

  document.querySelectorAll("[data-clear-filter]").forEach(function (button) {
    button.addEventListener("click", function () {
      resetCatalogFilters();
    });
  });

  // Activa las ofertas del día y las renueva al cruzar la medianoche.
  // Un solo temporizador largo en vez de revisar cada minuto.
  function scheduleNextDayRefresh() {
    var now = new Date();
    var next = new Date(
      now.getFullYear(),
      now.getMonth(),
      now.getDate() + 1,
      0, 0, 2, 0
    );
    var delay = Math.max(1000, next.getTime() - now.getTime());

    window.setTimeout(function () {
      refreshOffersIfNewDay();
      scheduleNextDayRefresh();
    }, delay);
  }

  applyDailyOffers();
  scheduleNextDayRefresh();
  document.addEventListener("visibilitychange", function () {
    if (!document.hidden) {
      refreshOffersIfNewDay();
    }
  });

  /* ----------------------------------------------------------------------
     Menú móvil
     ---------------------------------------------------------------------- */
  var header = document.getElementById("site-header");
  var menuToggle = document.querySelector("[data-menu-toggle]");
  var siteNav = document.getElementById("primary-nav");
  var navBackdrop = document.querySelector("[data-nav-close]");
  var lastFocusedElement = null;

  function isMenuOpen() {
    return siteNav && siteNav.classList.contains("is-open");
  }

  function positionMobileMenu() {
    if (!siteNav || !header) {
      return;
    }

    if (window.innerWidth > 980) {
      siteNav.style.removeProperty("top");
      siteNav.style.removeProperty("height");
      return;
    }

    // El encabezado usa backdrop-filter, así que el panel fijo se posiciona
    // respecto al encabezado: top es su alto y el alto restante se mide
    // hasta el borde inferior de la ventana.
    var headerRect = header.getBoundingClientRect();
    var menuTop = Math.max(0, Math.round(headerRect.height));
    var headerBottom = Math.max(0, Math.round(headerRect.bottom));
    siteNav.style.top = menuTop + "px";
    siteNav.style.height = Math.max(0, window.innerHeight - headerBottom) + "px";
  }

  function openMenu(focusFirstLink) {
    if (!siteNav || !menuToggle) {
      return;
    }

    lastFocusedElement = document.activeElement;
    siteNav.classList.add("is-open");
    positionMobileMenu();
    menuToggle.setAttribute("aria-expanded", "true");
    menuToggle.setAttribute("aria-label", "Cerrar menú de navegación");
    document.body.classList.add("menu-open");

    if (navBackdrop) {
      navBackdrop.hidden = false;
    }

    var firstLink = siteNav.querySelector("a");
    if (focusFirstLink && firstLink) {
      window.setTimeout(function () {
        if (isMenuOpen()) {
          firstLink.focus({ preventScroll: true });
        }
      }, 120);
    }
  }

  function closeMenu(restoreFocus) {
    if (!siteNav || !menuToggle) {
      return;
    }

    var wasOpen = isMenuOpen();
    siteNav.classList.remove("is-open");
    menuToggle.setAttribute("aria-expanded", "false");
    menuToggle.setAttribute("aria-label", "Abrir menú de navegación");
    document.body.classList.remove("menu-open");

    if (navBackdrop) {
      navBackdrop.hidden = true;
    }

    if (
      wasOpen &&
      restoreFocus !== false &&
      lastFocusedElement &&
      typeof lastFocusedElement.focus === "function"
    ) {
      lastFocusedElement.focus({ preventScroll: true });
    }
  }

  if (menuToggle && siteNav) {
    menuToggle.addEventListener("click", function (event) {
      if (isMenuOpen()) {
        closeMenu();
      } else {
        // Solo movemos el foco al primer enlace cuando se abre con teclado.
        openMenu(event.detail === 0);
      }
    });

    siteNav.querySelectorAll("a").forEach(function (link) {
      link.addEventListener("click", function () {
        closeMenu(false);
      });
    });

    if (navBackdrop) {
      navBackdrop.addEventListener("click", function () {
        closeMenu();
      });
    }

    document.addEventListener("keydown", function (event) {
      if (event.key === "Escape" && isMenuOpen()) {
        closeMenu();
      }
    });

    window.addEventListener("resize", function () {
      if (window.innerWidth > 980) {
        if (isMenuOpen()) {
          closeMenu(false);
        }
        positionMobileMenu();
      } else if (isMenuOpen()) {
        positionMobileMenu();
      }
    });
  }

  /* ----------------------------------------------------------------------
     Sombra del encabezado al hacer scroll
     ---------------------------------------------------------------------- */
  function updateHeader() {
    if (header) {
      header.classList.toggle("is-scrolled", window.scrollY > 6);
    }
  }

  updateHeader();
  window.addEventListener("scroll", updateHeader, { passive: true });

  /* ----------------------------------------------------------------------
     Animaciones de entrada
     ---------------------------------------------------------------------- */
  var revealElements = Array.prototype.slice.call(
    document.querySelectorAll("[data-reveal], .section-head")
  );

  if (
    !prefersReducedMotion &&
    "IntersectionObserver" in window &&
    revealElements.length
  ) {
    var revealObserver = new IntersectionObserver(
      function (entries, observer) {
        entries.forEach(function (entry) {
          if (entry.isIntersecting) {
            entry.target.classList.add("is-visible");
            observer.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.12, rootMargin: "0px 0px -6% 0px" }
    );

    revealElements.forEach(function (element, index) {
      element.classList.add("reveal");
      element.style.setProperty(
        "--reveal-delay",
        (index % 4) * 0.07 + "s"
      );
      revealObserver.observe(element);
    });
  }

  /* ----------------------------------------------------------------------
     Sección pública «Mis puntos»
     ---------------------------------------------------------------------- */
  var pointsForm = document.querySelector("[data-points-form]");
  var pointsPhoneInput = document.querySelector("[data-points-phone]");
  var pointsResult = document.querySelector("[data-points-result]");
  var pointsSubmit = document.querySelector("[data-points-submit]");
  var pointsQuery = "";

  function renderPointsError(message) {
    if (!pointsResult) {
      return;
    }
    pointsResult.innerHTML = "";
    var paragraph = document.createElement("p");
    paragraph.className = "points-result__error";
    paragraph.textContent = message;
    pointsResult.appendChild(paragraph);
  }

  function renderPointsCard(data) {
    if (!pointsResult) {
      return;
    }

    var disponible = Math.max(0, Number(data.disponible) || 0);
    var pendientes = Math.max(0, Number(data.pendientes) || 0);
    var pedidos = Math.max(0, Number(data.pedidos) || 0);
    var canje = disponible >= Number(puntos.puntosCanje);
    var falta = Math.max(0, Number(puntos.puntosCanje) - disponible);
    var note;

    if (canje) {
      note =
        "Ya puedes cambiar " +
        formatearPuntos(puntos.puntosCanje) +
        " puntos por RD$" +
        formatearPuntos(puntos.descuentoCanje) +
        " en tu próximo pedido.";
    } else if (disponible === 0 && pendientes === 0) {
      note = "Aún no tienes puntos. Pide por la página y empieza a acumular.";
    } else {
      note =
        "Te faltan " +
        formatearPuntos(falta) +
        " puntos para tus RD$" +
        formatearPuntos(puntos.descuentoCanje) +
        ".";
    }

    if (pendientes > 0) {
      note +=
        " Tienes " +
        formatearPuntos(pendientes) +
        " puntos pendientes de acreditar.";
    }

    var vencimiento = data.proximoVencimiento
      ? formatearFechaCorta(data.proximoVencimiento)
      : "—";

    pointsResult.innerHTML =
      '<div class="points-card">' +
        '<div class="points-card__top">' +
          '<div>' +
            '<p class="points-card__label">Saldo disponible</p>' +
            '<p class="points-card__value">' +
              formatearPuntos(disponible) +
              "<small>puntos</small>" +
            "</p>" +
          "</div>" +
          (canje
            ? '<span class="points-card__ok">Listo para canjear</span>'
            : "") +
        "</div>" +
        '<p class="points-card__note">' + note + "</p>" +
        '<div class="points-card__grid">' +
          '<div class="points-card__stat"><span>Pendientes</span><strong>' +
            formatearPuntos(pendientes) +
          "</strong></div>" +
          '<div class="points-card__stat"><span>Pedidos web</span><strong>' +
            formatearPuntos(pedidos) +
          "</strong></div>" +
          '<div class="points-card__stat"><span>Vencen</span><strong>' +
            vencimiento +
          "</strong></div>" +
        "</div>" +
      "</div>";
  }

  function cargarPuntosPublicos(telefono) {
    if (!telefono) {
      renderPointsError(
        "Escribe tu teléfono de WhatsApp de 10 dígitos (809, 829 o 849)."
      );
      if (pointsPhoneInput) {
        pointsPhoneInput.focus();
      }
      return;
    }

    pointsQuery = telefono;
    if (pointsSubmit) {
      pointsSubmit.disabled = true;
      pointsSubmit.textContent = "Consultando…";
    }

    fetch("/api/puntos/saldo?telefono=" + encodeURIComponent(telefono), {
      headers: { Accept: "application/json" },
      credentials: "same-origin"
    })
      .then(function (response) {
        return response.json().then(function (payload) {
          return { ok: response.ok && payload && payload.ok, payload: payload };
        });
      })
      .then(function (result) {
        if (!result.ok) {
          var message =
            result.payload &&
            result.payload.error &&
            result.payload.error.message
              ? result.payload.error.message
              : "No pudimos consultar tus puntos. Inténtalo de nuevo.";
          throw new Error(message);
        }
        renderPointsCard(result.payload.data);
      })
      .catch(function (error) {
        renderPointsError(
          error && error.message
            ? error.message
            : "No pudimos consultar tus puntos. Revisa tu conexión."
        );
      })
      .then(function () {
        if (pointsSubmit) {
          pointsSubmit.disabled = false;
          pointsSubmit.textContent = "Consultar mis puntos";
        }
      });
  }

  if (pointsForm && pointsPhoneInput) {
    if (normalizarTelefono(customer.telefono)) {
      pointsPhoneInput.value = normalizarTelefono(customer.telefono);
    }

    pointsForm.addEventListener("submit", function (event) {
      event.preventDefault();
      var telefono = normalizarTelefono(pointsPhoneInput.value);
      if (telefono) {
        pointsPhoneInput.value = telefono;
      }
      cargarPuntosPublicos(telefono);
    });

    pointsPhoneInput.addEventListener("keydown", function (event) {
      if (event.key === "Enter") {
        event.preventDefault();
        pointsForm.dispatchEvent(new Event("submit", { cancelable: true }));
      }
    });
  }

  document.addEventListener("cueva:puntos", function (event) {
    if (
      pointsForm &&
      pointsPhoneInput &&
      event.detail &&
      event.detail.puntos &&
      event.detail.telefono === normalizarTelefono(pointsPhoneInput.value)
    ) {
      renderPointsCard(event.detail.puntos);
    }
  });

  /* ----------------------------------------------------------------------
     Año del pie de página
     ---------------------------------------------------------------------- */
  var year = document.querySelector("[data-year]");
  if (year) {
    year.textContent = String(new Date().getFullYear());
  }
})();
