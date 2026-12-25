/* ==========================================================================
   KÖZÖS, ÉLŐ ADATKAPCSOLAT
   Minden felhasználó ugyanazt látja: a mentés a szerveren lévő közös
   adattárba megy, és onnan websocketen azonnal megjelenik mindenkinél.
   Ha a szerveroldal még nincs beüzemelve (lásd worker/worker.js), az oldal
   a régi, böngészőn belüli módon működik tovább.
   ========================================================================== */
export const API = "https://u-s-s-s-traning.tothkornel511.workers.dev/";
const TOKEN_KEY = "usss_ets_live_token";

let ws = null, retry = 0, timer = null, seq = 0, store = null, on = false, wanted = false;
const base = new Map();      // k -> a szerver utolsó ismert értéke
const sent = new Map();      // n -> visszaigazolásra váró módosítás
const dirty = new Map();     // k -> időzítő
const listeners = new Set();
export const live = { mode: "local", connected: false, users: [], ai: false, free: false, active: false, pending: 0, rtt: null };

export const onLive = (f) => { listeners.add(f); return () => listeners.delete(f); };
const emit = (type, data) => [...listeners].forEach((f) => { try { f(type, data); } catch (e) { console.error(e); } });
/* Ugyanannak a böngészőnek egy másik ablaka módosított: helyi módban ez frissíti az élő oldalakat. */
export const poke = (keys) => emit("change", keys);
export const bindStore = (s) => { store = s; };
export const token = () => sessionStorage.getItem(TOKEN_KEY) || "";
export const isLive = () => on;
const copy = (v) => (v === undefined ? undefined : JSON.parse(JSON.stringify(v)));

async function call(body) {
  const res = await fetch(API, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  if (!res.ok) throw new Error(String(res.status));
  return res.json();
}

/* Él-e már a szerveroldal? Hiba vagy régi Worker esetén: helyi mód. */
export async function probe() {
  try {
    const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 6000);
    const res = await fetch(API, { method: "POST", signal: ctl.signal, headers: { "Content-Type": "application/json" }, body: '{"type":"status"}' });
    clearTimeout(t);
    const s = res.ok ? await res.json() : null;
    live.free = !!(s && s.free); live.eros = !!(s && s.eros);
    if (s && s.live) { live.mode = "live"; live.ai = !!s.ai; live.active = !!s.active; }
  } catch { /* marad a helyi mód */ }
  return live.mode;
}
async function auth(body) {
  try {
    const r = await call(body);
    if (r.token) { sessionStorage.setItem(TOKEN_KEY, r.token); live.active = true; }
    return r;
  } catch { return { ok: false, error: "A szerver most nem érhető el. Próbáld újra." }; }
}
export const liveLogin = (usssId, code, pin) => auth({ type: "login", usssId, code, ...(pin === undefined ? {} : { pin }) });
export const liveActivate = (setup, code, pin) => auth({ type: "activate", setup, code, pin });
export function liveLogout() {
  const t = token();
  wanted = false; on = false;
  sessionStorage.removeItem(TOKEN_KEY);
  if (ws) { ws.onclose = null; ws.close(); ws = null; }
  live.connected = false; live.users = [];
  base.clear(); sent.clear(); dirty.forEach(clearTimeout); dirty.clear();
  if (t) call({ type: "logout", token: t }).catch(() => {});
}

/* ---- Módosítás számítása és ráillesztése -------------------------------- */
function idKey(a) {
  if (!Array.isArray(a) || !a.length) return null;
  for (const k of ["id", "usssId", "name"]) {
    const s = new Set();
    if (a.every((r) => r && typeof r === "object" && typeof r[k] === "string" && r[k] && !s.has(r[k]) && s.add(r[k]))) return k;
  }
  return null;
}
function diff(old, now) {
  const k = idKey(now) || (Array.isArray(now) && !now.length ? idKey(old) : null);
  if (!k || (Array.isArray(old) && old.length && idKey(old) !== k)) return JSON.stringify(old) === JSON.stringify(now) ? null : { v: now };
  const was = new Map((old || []).map((r) => [r[k], JSON.stringify(r)])), ids = now.map((r) => r[k]), has = new Set(ids);
  const set = now.filter((r) => was.get(r[k]) !== JSON.stringify(r)), del = [...was.keys()].filter((i) => !has.has(i));
  const reorder = ids.join("\n") !== [...was.keys()].join("\n");
  if (!set.length && !del.length && !reorder) return null;
  return { id: k, set, ...(del.length ? { del } : {}), ...(reorder ? { order: ids } : {}) };
}
function apply(cur, p) {
  if (!p.id) return typeof p.v === "number" && typeof cur === "number" ? Math.max(cur, p.v) : p.v;
  const m = new Map((Array.isArray(cur) ? cur : []).map((r) => [r[p.id], r]));
  (p.del || []).forEach((i) => m.delete(i));
  (p.set || []).forEach((r) => m.set(r[p.id], r));
  const out = [...m.values()];
  if (p.order) {
    const pos = new Map(p.order.map((i, n) => [i, n]));
    out.sort((a, b) => (pos.has(a[p.id]) ? pos.get(a[p.id]) : -1) - (pos.has(b[p.id]) ? pos.get(b[p.id]) : -1));
  }
  return out;
}

function count() { live.pending = sent.size + dirty.size; emit("state"); }

/* A store minden mentésnél ezt hívja. */
export function changed(k, delay = 120) {
  if (!on) return;
  if (!dirty.has(k)) { dirty.set(k, setTimeout(() => flush(k), delay)); count(); }
}
function flush(k) {
  clearTimeout(dirty.get(k)); dirty.delete(k);
  const now = store.get(k), p = now === undefined ? null : diff(base.get(k), now);
  if (p) {
    const msg = { t: "p", n: ++seq, k, ...copy(p) };
    base.set(k, copy(now));
    sent.set(msg.n, msg);
    send(msg);
  }
  count();
}
const send = (m) => { if (ws && ws.readyState === 1 && live.connected) ws.send(JSON.stringify(m)); };

function take(k, server) {
  // a szerver értéke + ami tőlünk még úton van
  let v = server;
  sent.forEach((m) => { if (m.k === k) v = apply(v, m); });
  if (dirty.has(k)) { const p = diff(base.get(k), store.get(k)); base.set(k, copy(v)); if (p) v = apply(v, p); } else base.set(k, copy(v));
  store.set(k, v);
}
function all(m) {
  on = true; live.connected = true; retry = 0;
  Object.entries(m.docs).forEach(([k, v]) => take(k, v));
  m.denied.forEach((k) => { if (k === "audit_log") base.set(k, copy(store.get(k))); else { store.remove(k); base.delete(k); } });
  sent.forEach((x) => send(x));
  // Első beüzemelés: ami a szerveren még nincs, azt a Super Admin böngészője tölti fel.
  if (m.session.super) m.missing.forEach((k) => { if (store.get(k) !== undefined) { base.delete(k); changed(k, 10); } });
  emit("session", m.session);
  emit("change", Object.keys(m.docs));
  count();
}

export function connect() {
  wanted = true;
  return new Promise((done) => {
    let first = true;
    const finish = (r) => { if (first) { first = false; done(r); } };
    const open = () => {
      if (!wanted || !token()) return finish(false);
      ws = new WebSocket(API.replace(/^http/, "ws") + "live");
      ws.onopen = () => ws.send(JSON.stringify({ t: "hi", token: token() }));
      ws.onmessage = (e) => {
        const m = JSON.parse(e.data);
        if (m.t === "all") { all(m); finish(true); }
        else if (m.t === "p") { take(m.k, apply(base.get(m.k), m)); emit("change", [m.k]); }
        else if (m.t === "ok") { sent.delete(m.n); if (!m.ok) emit("error", m.error); count(); }
        else if (m.t === "pong") { live.rtt = Math.round(performance.now() - pinged); emit("rtt"); }
        else if (m.t === "users") { live.users = m.users; emit("state"); }
        else if (m.t === "auth") { wanted = false; sessionStorage.removeItem(TOKEN_KEY); emit("auth"); finish(false); }
      };
      ws.onclose = () => {
        live.connected = false; emit("state");
        clearTimeout(timer);
        if (wanted) timer = setTimeout(open, Math.min(15000, 800 * 2 ** retry++));
        if (retry > 2) finish(false);
      };
    };
    open();
  });
}
let pinged = 0;
export const ping = () => { pinged = performance.now(); send({ t: "ping" }); };
setInterval(ping, 45000);
window.addEventListener("beforeunload", (e) => { [...dirty.keys()].forEach(flush); if (on && !live.connected && sent.size) { e.preventDefault(); e.returnValue = ""; } });
