/* Cueva Boutique — PWA y compartir
   Registra el service worker, gestiona los botones «Instalar app» y el
   diálogo para compartir la tienda por WhatsApp o Instagram.
   En iOS/Safari no existe beforeinstallprompt, así que se muestran
   las instrucciones de Compartir → Agregar a pantalla de inicio. */

(function () {
  "use strict";

  var buttons = Array.prototype.slice.call(
    document.querySelectorAll("[data-install-app]")
  );
  var hint = document.querySelector("[data-install-hint]");
  var deferredPrompt = null;

  var standaloneQuery = window.matchMedia
    ? window.matchMedia("(display-mode: standalone)")
    : null;

  function isStandalone() {
    return (
      (standaloneQuery && standaloneQuery.matches) ||
      window.navigator.standalone === true
    );
  }

  var userAgent = window.navigator.userAgent;
  var isIOS =
    (/iphone|ipad|ipod/i.test(userAgent) ||
      (/macintosh/i.test(userAgent) && window.navigator.maxTouchPoints > 1)) &&
    !window.MSStream;

  function closeMobileMenu() {
    var backdrop = document.querySelector("[data-nav-close]");
    if (backdrop && !backdrop.hidden) backdrop.click();
  }

  function showButtons() {
    if (isStandalone()) return;
    buttons.forEach(function (button) {
      button.hidden = false;
    });
  }

  function hideButtons() {
    buttons.forEach(function (button) {
      button.hidden = true;
    });
  }

  function openHint() {
    if (!hint) return;
    hint.hidden = false;
    document.body.classList.add("install-hint-open");
    var close = hint.querySelector("[data-install-hint-close]");
    if (close && typeof close.focus === "function") close.focus();
  }

  function closeHint() {
    if (!hint) return;
    hint.hidden = true;
    document.body.classList.remove("install-hint-open");
  }

  if (isStandalone()) {
    hideButtons();
  } else if (isIOS) {
    showButtons();
  }

  window.addEventListener("beforeinstallprompt", function (event) {
    event.preventDefault();
    deferredPrompt = event;
    showButtons();
  });

  window.addEventListener("appinstalled", function () {
    deferredPrompt = null;
    hideButtons();
    closeHint();
  });

  if (standaloneQuery) {
    var onStandaloneChange = function (event) {
      if (event.matches) hideButtons();
    };
    if (typeof standaloneQuery.addEventListener === "function") {
      standaloneQuery.addEventListener("change", onStandaloneChange);
    } else if (typeof standaloneQuery.addListener === "function") {
      standaloneQuery.addListener(onStandaloneChange);
    }
  }

  buttons.forEach(function (button) {
    button.addEventListener("click", function () {
      closeMobileMenu();

      // En iOS ningún navegador puede instalar desde beforeinstallprompt:
      // siempre mostramos Compartir → Agregar a pantalla de inicio.
      if (isIOS) {
        openHint();
        return;
      }

      if (deferredPrompt) {
        deferredPrompt.prompt();
        deferredPrompt.userChoice
          .then(function (choice) {
            if (choice && choice.outcome === "accepted") hideButtons();
            deferredPrompt = null;
          })
          .catch(function () {
            deferredPrompt = null;
          });
      }
    });
  });

  if (hint) {
    hint.addEventListener("click", function (event) {
      if (
        event.target === hint ||
        (event.target.closest && event.target.closest("[data-install-hint-close]"))
      ) {
        closeHint();
      }
    });

    document.addEventListener("keydown", function (event) {
      if (event.key === "Escape" && !hint.hidden) closeHint();
    });
  }

  /* ----------------------------------------------------------------------
     Compartir la tienda
     ---------------------------------------------------------------------- */
  var shareDialog = document.getElementById("store-share-dialog");
  var shareBackdrop = document.querySelector(".store-share-backdrop");
  var shareStatus = document.querySelector("[data-store-share-status]");
  var shareUrlInput = document.querySelector("[data-store-share-url]");
  var shareWa = document.querySelector("[data-store-share-wa]");
  var shareIg = document.querySelector("[data-store-share-ig]");
  var shareCopy = document.querySelector("[data-store-share-copy]");
  var shareCopyLabel = document.querySelector("[data-store-share-copy-label]");
  var shareTriggers = Array.prototype.slice.call(
    document.querySelectorAll("[data-store-share]")
  );
  var lastShareTrigger = null;
  var copyTimer = null;

  var config = window.CUEVA_CONFIG || {};
  var storeName = config.storeName || "Cueva Boutique";
  var instagramUrl =
    config.instagramUrl || "https://www.instagram.com/cueva_boutique";

  function storeUrl() {
    var canonical = document.querySelector('link[rel="canonical"]');
    if (canonical && canonical.href) return canonical.href;
    return window.location.origin + "/";
  }

  function storeMessage() {
    return (
      "Mira " +
      storeName +
      ": audio HIFI, relojes y tecnología con ofertas flash. Pide por WhatsApp."
    );
  }

  function setShareStatus(text) {
    if (shareStatus) shareStatus.textContent = text;
  }

  function fallbackCopy(value) {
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
  }

  function copyText(value) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      return navigator.clipboard.writeText(value).then(
        function () {
          return true;
        },
        function () {
          return fallbackCopy(value);
        }
      );
    }
    return Promise.resolve(fallbackCopy(value));
  }

  function openStoreShare(trigger) {
    if (!shareDialog) return;

    lastShareTrigger = trigger || document.activeElement;
    closeMobileMenu();

    var url = storeUrl();
    if (shareUrlInput) shareUrlInput.value = url;
    if (shareWa) {
      shareWa.href =
        "https://wa.me/?text=" +
        encodeURIComponent(storeMessage() + "\n\n" + url);
    }
    setShareStatus("");
    if (shareCopyLabel) shareCopyLabel.textContent = "Copiar enlace";
    if (shareCopy) shareCopy.classList.remove("is-copied");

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
      if (
        closeButton &&
        shareDialog.classList.contains("is-open") &&
        !shareDialog.contains(document.activeElement)
      ) {
        closeButton.focus({ preventScroll: true });
      }
    }, 90);
  }

  function closeStoreShare() {
    if (!shareDialog) return;

    shareDialog.classList.remove("is-open");
    shareDialog.setAttribute("aria-hidden", "true");
    document.body.classList.remove("share-open");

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
    if (!shareUrlInput) return;
    shareUrlInput.focus({ preventScroll: true });
    shareUrlInput.select();
  }

  function copyStoreLink() {
    var url = storeUrl();
    copyText(url).then(function (copied) {
      if (!copied) {
        setShareStatus("Copia el enlace manualmente:");
        selectShareUrl();
        return;
      }
      setShareStatus("Enlace de la tienda copiado.");
      if (shareCopyLabel) shareCopyLabel.textContent = "¡Copiado!";
      if (shareCopy) shareCopy.classList.add("is-copied");
      window.clearTimeout(copyTimer);
      copyTimer = window.setTimeout(function () {
        if (!shareDialog || !shareDialog.classList.contains("is-open")) return;
        if (shareCopyLabel) shareCopyLabel.textContent = "Copiar enlace";
        if (shareCopy) shareCopy.classList.remove("is-copied");
      }, 2200);
    });
  }

  function openInstagram(url) {
    try {
      window.open(instagramUrl, "_blank", "noopener");
    } catch (error) {
      /* Si el navegador bloquea la pestaña, el enlace copiado sirve igual. */
    }

    copyText(url).then(function (copied) {
      setShareStatus(
        copied
          ? "Enlace copiado. Pégalo en tu historia o publicación de Instagram."
          : "Abre Instagram y comparte este enlace: " + url
      );
    });
  }

  function shareToInstagram() {
    var url = storeUrl();

    if (typeof navigator.share === "function") {
      navigator
        .share({
          title: storeName,
          text: storeMessage(),
          url: url
        })
        .then(function () {
          setShareStatus("Compartido. ¡Gracias!");
        })
        .catch(function (error) {
          if (error && error.name === "AbortError") return;
          openInstagram(url);
        });
      return;
    }

    openInstagram(url);
  }

  shareTriggers.forEach(function (trigger) {
    trigger.addEventListener("click", function () {
      openStoreShare(trigger);
    });
  });

  if (shareDialog) {
    shareDialog
      .querySelectorAll("[data-store-share-close]")
      .forEach(function (element) {
        element.addEventListener("click", closeStoreShare);
      });

    if (shareBackdrop) {
      shareBackdrop.addEventListener("click", closeStoreShare);
    }

    if (shareCopy) {
      shareCopy.addEventListener("click", copyStoreLink);
    }

    if (shareIg) {
      shareIg.addEventListener("click", shareToInstagram);
    }

    if (shareWa) {
      shareWa.addEventListener("click", function () {
        window.setTimeout(closeStoreShare, 180);
      });
    }

    if (shareUrlInput) {
      shareUrlInput.addEventListener("focus", selectShareUrl);
      shareUrlInput.addEventListener("click", selectShareUrl);
    }

    document.addEventListener("keydown", function (event) {
      if (event.key === "Escape" && shareDialog.classList.contains("is-open")) {
        closeStoreShare();
      }
    });
  }

  if ("serviceWorker" in navigator) {
    window.addEventListener("load", function () {
      navigator.serviceWorker.register("/sw.js").catch(function () {
        /* Sin service worker la tienda sigue funcionando con normalidad. */
      });
    });
  }
})();
