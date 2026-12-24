/* Cueva Boutique — Catálogo en vivo
   --------------------------------------------------------------------------
   Lee /api/public/catalog al cargar la página para que productos, precios,
   stock, agotados, colores, micrófono y ofertas flash reflejen el admin sin
   esperar a un redeploy. El HTML generado en el build se queda como respaldo
   y para SEO: si la API falla o responde algo inválido, no se toca la página.
   -------------------------------------------------------------------------- */
(function () {
  "use strict";

  var ENDPOINT = "/api/public/catalog";

  function numberOr(value, fallback) {
    var parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : fallback;
  }

  function currentCategoryOrder() {
    var order = [];
    var buttons = document.querySelectorAll(".filters [data-filter]");
    Array.prototype.forEach.call(buttons, function (button) {
      var slug = button.getAttribute("data-filter") || "";
      if (
        slug &&
        slug !== "all" &&
        slug.indexOf("desc-") !== 0 &&
        order.indexOf(slug) === -1
      ) {
        order.push(slug);
      }
    });
    return order;
  }

  function orderCategories(categories, products) {
    var counts = {};
    products.forEach(function (product) {
      var slug = product.categorySlug;
      if (!slug) return;
      counts[slug] = (counts[slug] || 0) + 1;
    });

    var available = (Array.isArray(categories) ? categories : []).filter(
      function (category) {
        return (
          category &&
          category.slug &&
          category.name &&
          (counts[category.slug] || 0) > 0
        );
      }
    );

    var remaining = {};
    available.forEach(function (category) {
      remaining[category.slug] = category;
    });

    var ordered = [];
    currentCategoryOrder().forEach(function (slug) {
      if (!remaining[slug]) return;
      ordered.push(remaining[slug]);
      delete remaining[slug];
    });
    available.forEach(function (category) {
      if (!remaining[category.slug]) return;
      ordered.push(category);
      delete remaining[category.slug];
    });

    return ordered;
  }

  function formatUpdatedAt(value) {
    var match = String(value || "").match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (!match) return "";
    return match[3] + "/" + match[2] + "/" + match[1];
  }

  function applyLiveCatalog(data) {
    var renderer = window.CuevaCardRenderer;
    if (!renderer || typeof renderer.renderProductGrid !== "function") {
      return false;
    }

    var grid = document.getElementById("product-grid");
    if (!grid || !Array.isArray(data.products)) {
      return false;
    }

    var site = data.site && typeof data.site === "object" ? data.site : {};
    var offers =
      data.dailyOffers && typeof data.dailyOffers === "object"
        ? data.dailyOffers
        : {};

    var products = data.products.map(function (product) {
      return renderer.mapCatalogProduct(product, site);
    });

    var filtersEl = document.querySelector(".filters");
    var orderedCategories = orderCategories(data.categories, products);
    var highDiscount = numberOr(offers.highDiscount, 15);
    var lowDiscount = numberOr(offers.lowDiscount, 10);

    // Se calcula todo antes de tocar el DOM para que un fallo deje intacto el
    // HTML generado en el build.
    var categoryHtml = renderer.renderCategoryFilters(orderedCategories);
    var filtersHtml = [
      '<button class="filter is-active" type="button" data-filter="all" aria-pressed="true">Todo</button>',
      categoryHtml,
      '<button class="filter filter--flash" type="button" data-filter="desc-' +
        highDiscount +
        '" aria-pressed="false">−' +
        highDiscount +
        "%</button>",
      '<button class="filter filter--flash" type="button" data-filter="desc-' +
        lowDiscount +
        '" aria-pressed="false">−' +
        lowDiscount +
        "%</button>"
    ]
      .filter(Boolean)
      .join("\n");

    grid.innerHTML = renderer.renderProductGrid(products);
    if (filtersEl) {
      filtersEl.innerHTML = filtersHtml;
    }

    if (window.CUEVA_CONFIG) {
      if (site.version) window.CUEVA_CONFIG.version = site.version;
      if (site.updatedAt) window.CUEVA_CONFIG.updatedAt = site.updatedAt;
      window.CUEVA_CONFIG.dailyOffers = offers;
    }

    document.querySelectorAll("[data-site-version]").forEach(function (element) {
      if (site.version) element.textContent = String(site.version);
    });
    var updatedLabel = formatUpdatedAt(site.updatedAt);
    if (updatedLabel) {
      document.querySelectorAll("[data-site-updated]").forEach(function (element) {
        element.textContent = updatedLabel;
      });
    }

    if (data.content) {
      if (window.CuevaStore && typeof window.CuevaStore.applyContent === "function") {
        window.CuevaStore.applyContent(data.content);
      } else {
        document.dispatchEvent(new CustomEvent("cueva:content", { detail: data.content }));
      }
    }

    // app.js y gallery.js escuchan estos eventos para recalcular ofertas,
    // filtros, carrito y galerías con las tarjetas nuevas.
    document.dispatchEvent(new CustomEvent("cueva:catalog"));
    document.dispatchEvent(new CustomEvent("cueva:offers", { detail: offers }));
    document.dispatchEvent(new CustomEvent("cueva:settings", { detail: site }));

    if (!products.length && filtersEl) {
      var allButton = filtersEl.querySelector('[data-filter="all"]');
      if (allButton) allButton.click();
    }

    return true;
  }

  function loadLiveCatalog() {
    if (!window.fetch || !document.getElementById("product-grid")) return;

    var controller =
      typeof window.AbortController === "function" ? new AbortController() : null;
    var timer = controller
      ? window.setTimeout(function () {
          controller.abort();
        }, 12000)
      : null;
    var clearTimer = function () {
      if (timer) window.clearTimeout(timer);
    };

    window
      .fetch(ENDPOINT, {
        method: "GET",
        headers: { Accept: "application/json" },
        cache: "no-store",
        credentials: "same-origin",
        signal: controller ? controller.signal : undefined
      })
      .then(function (response) {
        if (!response.ok) throw new Error("HTTP " + response.status);
        return response.json();
      })
      .then(function (payload) {
        clearTimer();
        if (!payload || payload.ok !== true || !payload.data) {
          throw new Error("Respuesta inválida");
        }
        if (!Array.isArray(payload.data.products)) {
          throw new Error("Catálogo inválido");
        }
        applyLiveCatalog(payload.data);
      })
      .catch(function () {
        clearTimer();
        // Respaldo: queda la última versión generada en el HTML del build.
      });
  }

  loadLiveCatalog();

  // Al volver a la página desde la caché del navegador (bfcache), refresca.
  window.addEventListener("pageshow", function (event) {
    if (event.persisted) loadLiveCatalog();
  });
})();
