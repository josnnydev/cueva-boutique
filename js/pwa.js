/* Cueva Boutique — PWA
   Registra el service worker y gestiona el botón «Instalar app».
   En iOS/Safari no existe beforeinstallprompt, así que se muestran
   las instrucciones de Compartir → Agregar a pantalla de inicio. */

(function () {
  "use strict";

  var button = document.querySelector("[data-install-app]");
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

  function showButton() {
    if (button && !isStandalone()) button.hidden = false;
  }

  function hideButton() {
    if (button) button.hidden = true;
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
    hideButton();
  } else if (isIOS) {
    showButton();
  }

  window.addEventListener("beforeinstallprompt", function (event) {
    event.preventDefault();
    deferredPrompt = event;
    showButton();
  });

  window.addEventListener("appinstalled", function () {
    deferredPrompt = null;
    hideButton();
    closeHint();
  });

  if (standaloneQuery) {
    var onStandaloneChange = function (event) {
      if (event.matches) hideButton();
    };
    if (typeof standaloneQuery.addEventListener === "function") {
      standaloneQuery.addEventListener("change", onStandaloneChange);
    } else if (typeof standaloneQuery.addListener === "function") {
      standaloneQuery.addListener(onStandaloneChange);
    }
  }

  if (button) {
    button.addEventListener("click", function () {
      if (deferredPrompt) {
        deferredPrompt.prompt();
        deferredPrompt.userChoice
          .then(function (choice) {
            if (choice && choice.outcome === "accepted") hideButton();
            deferredPrompt = null;
          })
          .catch(function () {
            deferredPrompt = null;
          });
        return;
      }

      if (isIOS) openHint();
    });
  }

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

  if ("serviceWorker" in navigator) {
    window.addEventListener("load", function () {
      navigator.serviceWorker.register("/sw.js").catch(function () {
        /* Sin service worker la tienda sigue funcionando con normalidad. */
      });
    });
  }
})();
