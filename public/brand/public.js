(() => {
  const root = document.documentElement;
  if (location.hash === "#study-models" && ["/", "/fr", "/ar"].includes(location.pathname)) {
    location.replace(location.pathname === "/ar" ? "/app?lang=ar#study-models" : "/app#study-models");
    return;
  }

  const storage = {
    get(key) {
      try { return localStorage.getItem(key); } catch { return null; }
    },
    set(key, value) {
      try { localStorage.setItem(key, value); } catch { /* Storage is optional. */ }
    },
  };
  const toggle = document.querySelector("[data-theme]");
  if (toggle) {
    const scheme = matchMedia("(prefers-color-scheme: dark)");
    const dark = () => root.dataset.theme ? root.dataset.theme === "dark" : scheme.matches;
    const sync = () => toggle.setAttribute("aria-pressed", String(dark()));
    const preference = storage.get("bpg-theme");
    if (preference === "dark" || preference === "light") root.dataset.theme = preference;
    sync();
    toggle.hidden = false;
    scheme.addEventListener("change", sync);
    toggle.addEventListener("click", () => {
      root.dataset.theme = dark() ? "light" : "dark";
      storage.set("bpg-theme", root.dataset.theme);
      sync();
    });
  }

  if (root.dataset.publicAnalytics !== "true") return;
  const key = "bpg-public-analytics";
  let consent = storage.get(key);
  const analytics = document.querySelector("[data-analytics]");
  const buttons = analytics ? [...analytics.querySelectorAll("[data-consent]")] : [];
  const update = () => buttons.forEach((button) => {
    button.setAttribute("aria-pressed", String(consent === button.dataset.consent));
  });

  function startAnalytics() {
    // Exclude address-bar parameters, anchors, and referrers containing query data.
    if (consent !== "yes" || location.search || location.hash || document.referrer.includes("?") || window.va) return;
    window.va = (...args) => (window.vaq ??= []).push(args);
    window.va("beforeSend", (event) => {
      if (consent !== "yes" || event.type !== "pageview") return null;
      const url = new URL(event.url, location.origin);
      return url.origin === location.origin && url.pathname === location.pathname
        ? { ...event, url: location.origin + location.pathname }
        : null;
    });
    const script = document.createElement("script");
    script.src = "/_vercel/insights/script.js";
    script.defer = true;
    script.referrerPolicy = "no-referrer";
    document.head.append(script);
  }

  if (analytics) analytics.hidden = false;
  for (const button of buttons) {
    button.addEventListener("click", () => {
      consent = button.dataset.consent;
      storage.set(key, consent);
      update();
      startAnalytics();
    });
  }
  update();
  startAnalytics();
})();
