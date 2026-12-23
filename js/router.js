/* ==========================================================================
   U.S.S.S. ELITE TRAINING SYSTEM — ROUTER
   Egyszerű hash-alapú router, hogy a rendszer statikus GitHub Pages
   hosztingon is működjön szerveroldali route-olás nélkül.
   ========================================================================== */

const routes = [];

export function registerRoute(pattern, handler) {
  // pattern e.g. "/personnel/:id"
  const paramNames = [];
  const regex = new RegExp(
    "^" +
      pattern.replace(/:[^/]+/g, (m) => {
        paramNames.push(m.slice(1));
        return "([^/]+)";
      }) +
      "$"
  );
  routes.push({ regex, paramNames, handler });
}

export function navigate(path) {
  window.location.hash = path;
}

/* Külön ablak: ugyanaz az oldal menü nélkül. Névvel nyílik, így ugyanaz a rész nem nyílik meg kétszer; a belépés átöröklődik. */
export const solo = new URLSearchParams(window.location.search).has("ablak");
export function openWindow(path) {
  const w = Math.min(1600, screen.availWidth - 60), h = Math.min(950, screen.availHeight - 80), n = "usss_" + path.replace(/[^a-z0-9]/gi, "_"), o = 30 + Math.floor(Math.random() * 6) * 26;
  const win = window.open(`${window.location.pathname}?ablak=1#${path}`, n, `popup=yes,width=${w},height=${h},left=${o},top=${o}`);
  win?.focus(); return !!win;
}
export function currentPath() {
  return window.location.hash.replace(/^#/, "") || "/dashboard";
}

export function resolve() {
  const path = currentPath();
  for (const r of routes) {
    const match = path.match(r.regex);
    if (match) {
      const params = {};
      r.paramNames.forEach((name, i) => (params[name] = decodeURIComponent(match[i + 1])));
      return { handler: r.handler, params, path };
    }
  }
  return null;
}

export function startRouter(onChange) {
  window.addEventListener("hashchange", onChange);
  onChange();
}
