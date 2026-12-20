/* PWA registration and platform-specific install handling */
(() => {
  "use strict";

  const installButton = document.getElementById("btn-install-app");
  let deferredInstallPrompt = null;

  const isIOS =
    /iphone|ipad|ipod/i.test(navigator.userAgent) ||
    (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);

  const isStandalone =
    window.matchMedia("(display-mode: standalone)").matches ||
    navigator.standalone === true;

  if ("serviceWorker" in navigator) {
    window.addEventListener("load", () => {
      navigator.serviceWorker
        .register("./sw.js", { scope: "./" })
        .catch((error) => {
          console.error("Bhagam Bhaag service worker registration failed:", error);
        });
    });
  }

  if (!installButton || isStandalone) return;

  if (isIOS) {
    installButton.classList.remove("hidden");
    installButton.addEventListener("click", () => {
      window.alert(
        'To install Bhagam Bhaag on your iPhone or iPad:\n\n' +
        '1. Open this page in Safari.\n' +
        '2. Tap the Share button.\n' +
        '3. Choose "Add to Home Screen".\n' +
        '4. Tap "Add".'
      );
    });
    return;
  }

  window.addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault();
    deferredInstallPrompt = event;
    installButton.classList.remove("hidden");
  });

  installButton.addEventListener("click", async () => {
    if (!deferredInstallPrompt) return;

    deferredInstallPrompt.prompt();
    const choice = await deferredInstallPrompt.userChoice;
    deferredInstallPrompt = null;

    if (choice && choice.outcome === "accepted") {
      installButton.classList.add("hidden");
    }
  });

  window.addEventListener("appinstalled", () => {
    deferredInstallPrompt = null;
    installButton.classList.add("hidden");
  });
})();
