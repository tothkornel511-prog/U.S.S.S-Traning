/* Műholdas, dönthető 3D-s taktikai térkép – saját WebGL-motor, külső könyvtár nélkül.
   Ugyanaz a nézet a felülnézet (döntés 0°) és a 3D is; a rajzok a domborzatra simulnak. */
import { loadGeo, terrain, heightAt, toUV, dist, fmtDist } from "./geo.js?v=105";

const IMG = new URL("../../assets/maps/", import.meta.url), FOV = .62, EX = 1.35;
const VS = `attribute vec3 p;attribute vec2 t;attribute float l;uniform mat4 m;uniform float ex;varying vec2 v;varying float s;varying float d;void main(){v=t;s=l;gl_Position=m*vec4(p.xy,p.z*ex,1.);d=gl_Position.w;}`;
const FS = `precision mediump float;varying vec2 v;varying float s;varying float d;uniform sampler2D q;uniform float mode;uniform float fog;uniform float lit;void main(){vec3 c=texture2D(q,v).rgb;c*=mix(1.,s,lit);float g=dot(c,vec3(.3,.59,.11));if(mode>1.5)c=mix(vec3(g)*vec3(1.05,.9,.62)*.8,c,.12);else if(mode>.5)c=mix(vec3(g),c,.55)*vec3(.34,.42,.62);float f=clamp((d-fog)/(fog*2.2),0.,.92);gl_FragColor=vec4(mix(c,vec3(.024,.035,.055),f),1.);}`;

export class TacMap {
  constructor(box, { onDraw, onClick, onMove, onView } = {}) {
    this.box = box; this.cb = { onDraw, onClick, onMove, onView };
    box.classList.add("tacmap");
    box.innerHTML = `<canvas class="tm-gl"></canvas><canvas class="tm-ov"></canvas>`;
    [this.gc, this.oc] = box.querySelectorAll("canvas");
    this.ctx = this.oc.getContext("2d");
    this.cam = { x: 0, y: 0, d: 16000, p: 0, b: 0 }; this.goal = null; this.mode = 0; this.ready = false; this.dirty = true; this.anim = false; this.dead = false;
    this.initGl(); this.input();
    this.ro = new ResizeObserver(() => this.resize()); this.ro.observe(box); this.resize();
    loadGeo().then(() => { if (!this.dead) { this.mesh(); this.ready = true; this.redraw(); } }).catch(() => { box.insertAdjacentHTML("beforeend", `<div class="tm-err">A térképadat nem töltődött be. Frissítsd az oldalt.</div>`); });
    const loop = (t) => { if (this.dead) return; this.raf = requestAnimationFrame(loop); this.tick(t); };
    this.raf = requestAnimationFrame(loop);
  }
  destroy() { this.dead = true; cancelAnimationFrame(this.raf); this.ro.disconnect(); this.off.forEach((f) => f()); const e = this.gl && this.gl.getExtension("WEBGL_lose_context"); if (e) e.loseContext(); this.box.innerHTML = ""; }
  redraw() { this.dirty = true; }

  initGl() {
    const gl = (this.gl = this.gc.getContext("webgl2", { antialias: true }) || this.gc.getContext("webgl", { antialias: true }));
    if (!gl) { this.img = new Image(); this.img.onload = () => this.redraw(); this.img.src = new URL("sat-2048.webp", IMG); return; }
    const sh = (t, s) => { const o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o); return o; }, pr = (this.pr = gl.createProgram());
    gl.attachShader(pr, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(pr); gl.useProgram(pr);
    this.u = Object.fromEntries(["m", "ex", "mode", "fog", "lit"].map((n) => [n, gl.getUniformLocation(pr, n)]));
    gl.enable(gl.DEPTH_TEST);
    this.tex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, this.tex); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, 1, 1, 0, gl.RGB, gl.UNSIGNED_BYTE, new Uint8Array([14, 26, 40]));
    const load = (f) => new Promise((ok) => { const i = new Image(); i.onload = () => { if (this.dead) return; this.texture(i); ok(); }; i.onerror = ok; i.src = new URL(f, IMG); });
    const max = gl.getParameter(gl.MAX_TEXTURE_SIZE), small = Math.min(screen.width, screen.height) < 600;
    load("sat-2048.webp").then(() => { if (max >= 6000 && !small && !this.dead) load("sat-4096.webp"); });
  }
  texture(i) {
    const gl = this.gl, two = gl instanceof (window.WebGL2RenderingContext || Object), ani = gl.getExtension("EXT_texture_filter_anisotropic");
    gl.bindTexture(gl.TEXTURE_2D, this.tex); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, i);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    if (two) { gl.generateMipmap(gl.TEXTURE_2D); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); if (ani) gl.texParameterf(gl.TEXTURE_2D, ani.TEXTURE_MAX_ANISOTROPY_EXT, 8); } else gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    this.redraw();
  }
  mesh() {
    const gl = this.gl, t = terrain(); if (!gl) return;
    const nx = t.nx + 1, ny = t.ny + 1, a = new Float32Array(nx * ny * 6), ix = new Uint16Array(t.nx * t.ny * 6), W = t.x1 - t.x0, H = t.y1 - t.y0;
    for (let j = 0, k = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      const x = t.x0 + (W * i) / t.nx, y = t.y1 - (H * j) / t.ny, z = heightAt(x, y), [u, v] = toUV(x, y);
      const dx = (heightAt(x + 60, y) - heightAt(x - 60, y)) / 120, dy = (heightAt(x, y + 60) - heightAt(x, y - 60)) / 120, l = 1 / Math.hypot(dx * 1.6, dy * 1.6, 1);
      a[k++] = x; a[k++] = y; a[k++] = z; a[k++] = u; a[k++] = v; a[k++] = .62 + .42 * Math.max(0, (dx * 1.6 * .55 + -dy * 1.6 * .55 + .72) * l) + .08;
    }
    for (let j = 0, k = 0; j < t.ny; j++) for (let i = 0; i < t.nx; i++) { const q = j * nx + i; ix.set([q, q + nx, q + 1, q + 1, q + nx, q + nx + 1], k); k += 6; }
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, a, gl.STATIC_DRAW);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, ix, gl.STATIC_DRAW); this.n = ix.length;
    [["p", 3, 0], ["t", 2, 12], ["l", 1, 20]].forEach(([n, s, o]) => { const q = gl.getAttribLocation(this.pr, n); gl.enableVertexAttribArray(q); gl.vertexAttribPointer(q, s, gl.FLOAT, false, 24, o); });
  }
  resize() {
    const r = this.box.getBoundingClientRect(), k = Math.min(2, window.devicePixelRatio || 1); if (!r.width) return;
    this.w = r.width; this.h = r.height; this.k = k;
    for (const c of [this.gc, this.oc]) { c.width = Math.round(r.width * k); c.height = Math.round(r.height * k); }
    if (this.gl) this.gl.viewport(0, 0, this.gc.width, this.gc.height);
    if (this.want) { const f = this.want; this.want = null; this.fit(...f); }
    this.redraw();
  }

  /* ---- kamera ---- */
  z(x, y) { return this.gl ? heightAt(x, y) * EX : 0; }
  update() {
    const c = this.cam, tz = this.z(c.x, c.y), sp = Math.sin(c.p), cp = Math.cos(c.p), sb = Math.sin(c.b), cb = Math.cos(c.b);
    // f: előre, r: jobbra, u: fel
    const f = [sp * sb, sp * cb, -cp], r = [cb, -sb, 0], u = [cp * sb, cp * cb, sp], e = [c.x - f[0] * c.d, c.y - f[1] * c.d, tz - f[2] * c.d];
    const g = this.z(e[0], e[1]) + 12; if (e[2] < g) e[2] = g;
    this.v = { f, r, u, e, foc: this.h / 2 / Math.tan(FOV / 2), near: Math.max(.5, c.d * .01), tz };
    const n = this.v.near, F = c.d * 12 + 9000, s = 1 / Math.tan(FOV / 2), as = this.w / this.h, D = (a) => -(a[0] * e[0] + a[1] * e[1] + a[2] * e[2]);
    const A = (F + n) / (F - n), B = (-2 * F * n) / (F - n), R = [...r, D(r)], U = [...u, D(u)], Q = [...f, D(f)], m = new Float32Array(16);
    for (let i = 0; i < 4; i++) { m[i * 4] = (R[i] * s) / as; m[i * 4 + 1] = U[i] * s; m[i * 4 + 2] = Q[i] * A; m[i * 4 + 3] = Q[i]; } m[14] += B; this.m = m;
  }
  /* világ → képernyő: [x, y, mélység] vagy null, ha a kamera mögött van */
  pr3(x, y, z) { const { e, r, u, f, foc, near } = this.v, a = x - e[0], b = y - e[1], c = z - e[2], w = a * f[0] + b * f[1] + c * f[2]; if (w < near) return null; return [this.w / 2 + ((a * r[0] + b * r[1]) / w) * foc, this.h / 2 - ((a * u[0] + b * u[1] + c * u[2]) / w) * foc, w]; }
  at(x, y, up = 0) { return this.pr3(x, y, this.z(x, y) + up); }
  world(px, py) {
    const { e, r, u, f, foc, tz } = this.v, a = (px - this.w / 2) / foc, b = (this.h / 2 - py) / foc, d = [f[0] + r[0] * a + u[0] * b, f[1] + r[1] * a + u[1] * b, f[2] + u[2] * b];
    if (d[2] > -.02) d[2] = -.02;
    let z = tz, p; for (let i = 0; i < 14; i++) { const t = (z - e[2]) / d[2]; p = [e[0] + d[0] * t, e[1] + d[1] * t]; z += (this.z(p[0], p[1]) - z) * .7; }
    return p;
  }
  scale() { return this.cam.d / this.v.foc; }                      // méter / képpont a középpontban
  clamp(c) { c.d = Math.max(60, Math.min(30000, c.d)); c.p = Math.max(0, Math.min(this.gl ? 1.32 : 0, c.p)); c.x = Math.max(-4000, Math.min(5200, c.x)); c.y = Math.max(-4100, Math.min(8400, c.y)); return c; }
  fly(g, ms = 700) { const a = { ...this.cam }, b = this.clamp({ ...a, ...g }); let q = (b.b - a.b) % (2 * Math.PI); if (q > Math.PI) q -= 2 * Math.PI; if (q < -Math.PI) q += 2 * Math.PI; b.b = a.b + q; if (document.hidden) { this.cam = b; this.redraw(); return; } this.goal = { a, b, t0: performance.now(), ms }; }
  fit(pts, pad = 1.35, instant) {
    if (!this.w) { this.want = [pts, pad, instant]; return; }
    if (!pts.length) pts = [[-3000, -3500], [4300, 7400]];
    const x = pts.map((p) => p[0]), y = pts.map((p) => p[1]), a = Math.min(...x), b = Math.max(...x), c = Math.min(...y), d = Math.max(...y), foc = this.h / 2 / Math.tan(FOV / 2);
    const g = { x: (a + b) / 2, y: (c + d) / 2, d: Math.max(500, pad * Math.max(((b - a) / this.w) * foc, ((d - c) / this.h) * foc)) };
    if (instant) { this.goal = null; this.cam = this.clamp({ ...this.cam, ...g }); this.redraw(); } else this.fly(g);
  }
  tick(t) {
    if (this.goal) { const g = this.goal, f = Math.min(1, (performance.now() - g.t0) / g.ms), e = f < .5 ? 4 * f ** 3 : 1 - (-2 * f + 2) ** 3 / 2; for (const k of ["x", "y", "p", "b"]) this.cam[k] = g.a[k] + (g.b[k] - g.a[k]) * e; this.cam.d = Math.exp(Math.log(g.a.d) + (Math.log(g.b.d) - Math.log(g.a.d)) * e); if (f >= 1) this.goal = null; this.dirty = true; }
    if (this.anim && t - (this.lt || 0) > 33) this.dirty = true;
    if (!this.dirty || !this.w) return;
    this.lt = t; this.dirty = false; this.paint(t);
  }
  paint(t = performance.now()) {
    this.update(); const gl = this.gl, x = this.ctx;
    x.setTransform(this.k, 0, 0, this.k, 0, 0); x.clearRect(0, 0, this.w, this.h);
    if (gl && this.n) { gl.clearColor(.024, .035, .055, 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); gl.uniformMatrix4fv(this.u.m, false, this.m); gl.uniform1f(this.u.ex, EX); gl.uniform1f(this.u.mode, this.mode); gl.uniform1f(this.u.fog, this.cam.d * 1.6 + 2500); gl.uniform1f(this.u.lit, Math.min(1, .25 + this.cam.p)); gl.drawElements(gl.TRIANGLES, this.n, gl.UNSIGNED_SHORT, 0); }
    else if (!gl && this.img && this.img.width) { const c = [[-3855.5, 8281.7], [5059.8, 8281.7], [-3855.5, -3948]].map((p) => this.pr3(p[0], p[1], 0)); if (c.every(Boolean)) { x.save(); x.transform((c[1][0] - c[0][0]) / this.img.width, (c[1][1] - c[0][1]) / this.img.width, (c[2][0] - c[0][0]) / this.img.height, (c[2][1] - c[0][1]) / this.img.height, c[0][0], c[0][1]); x.drawImage(this.img, 0, 0); x.restore(); } }
    this.rects = [];
    if (this.cb.onDraw) this.cb.onDraw(this, x, t);
    if (this.cb.onView) this.cb.onView(this);
  }

  /* ---- rajzoló segédek ---- */
  path(pts, { closed, up = 0 } = {}) {                              // a terepre simuló vonal képernyőpontjai (szakaszokban)
    const step = Math.max(18, this.scale() * 26), out = [[]], n = pts.length - (closed ? 0 : 1);
    const add = (p) => { const q = this.at(p[0], p[1], up); if (q && Math.abs(q[0]) < 6000 && Math.abs(q[1]) < 6000) out[out.length - 1].push(q); else if (out[out.length - 1].length) out.push([]); };
    if (pts.length) add(pts[0]);
    for (let i = 0; i < n; i++) { const a = pts[i], b = pts[(i + 1) % pts.length], k = this.cam.p > .15 ? Math.min(60, Math.ceil(dist(a, b) / step)) : 1; for (let j = 1; j <= k; j++) add([a[0] + ((b[0] - a[0]) * j) / k, a[1] + ((b[1] - a[1]) * j) / k]); }
    return out.filter((s) => s.length > 1);
  }
  stroke(segs, color, width, dash, offset = 0) { const x = this.ctx; x.lineJoin = x.lineCap = "round"; x.strokeStyle = color; x.lineWidth = width; x.setLineDash(dash || []); x.lineDashOffset = offset; segs.forEach((s) => { x.beginPath(); s.forEach((q, i) => (i ? x.lineTo(q[0], q[1]) : x.moveTo(q[0], q[1]))); x.stroke(); }); x.setLineDash([]); }
  volume(pts, color, height, alpha = .2) {                          // zóna: 3D-ben fala van
    const x = this.ctx, lo = pts.map((p) => this.at(p[0], p[1])); if (lo.some((q) => !q)) return this.stroke(this.path(pts, { closed: true }), color, 2.5);
    const poly = (a) => { x.beginPath(); a.forEach((q, i) => (i ? x.lineTo(q[0], q[1]) : x.moveTo(q[0], q[1]))); x.closePath(); };
    x.fillStyle = color; x.globalAlpha = alpha; poly(lo); x.fill();
    if (this.cam.p > .2) { const hi = pts.map((p) => this.at(p[0], p[1], height)); if (hi.every(Boolean)) { x.globalAlpha = alpha * .8; pts.map((_, i) => i).sort((a, b) => lo[b][2] - lo[a][2]).forEach((i) => { const j = (i + 1) % pts.length; poly([lo[i], lo[j], hi[j], hi[i]]); x.fill(); }); x.globalAlpha = .9; x.strokeStyle = color; x.lineWidth = 1.4; poly(hi); x.stroke(); } }
    x.globalAlpha = 1; this.stroke([[...lo, lo[0]]], color, 2.5);
  }
  label(px, py, text, color = "#d2ae52", size = 12) { const x = this.ctx; x.font = `600 ${size}px Inter, sans-serif`; const w = x.measureText(text).width + 14, h = size + 9, hit = (y) => this.rects.some((r) => px - w / 2 < r[0] + r[2] && px + w / 2 > r[0] && y < r[1] + r[3] && y + h > r[1]); let n = 0; const y0 = py; while (hit(py) && n < 5) { n++; py = y0 + (n % 2 ? -1 : 1) * Math.ceil(n / 2) * (h + 3); } if (hit(py)) return null; this.rects.push([px - w / 2, py, w, h]); x.fillStyle = "rgba(6,8,12,.86)"; x.fillRect(px - w / 2, py, w, h); x.fillStyle = color; x.fillRect(px - w / 2, py, 2.5, h); x.fillStyle = "#f2efe7"; x.textAlign = "center"; x.textBaseline = "middle"; x.fillText(text, px + 1, py + h / 2 + .5); return [px - w / 2, py, w, h]; }
  pin(p, icon, color, { size = 15, text, sel, up } = {}) {          // jelölő, döntött nézetben oszlopon áll
    const g = this.at(p[0], p[1]); if (!g) return null;
    const x = this.ctx, lift = (up ?? 34) * Math.min(1, Math.sin(this.cam.p) * 1.3), a = [g[0], g[1] - lift];
    if (a[0] < -80 || a[1] < -80 || a[0] > this.w + 80 || a[1] > this.h + 80) return null;
    if (lift > 4) { x.strokeStyle = color; x.lineWidth = 1.6; x.beginPath(); x.moveTo(g[0], g[1]); x.lineTo(a[0], a[1]); x.stroke(); x.fillStyle = color; x.beginPath(); x.ellipse(g[0], g[1], 4, 2, 0, 0, 7); x.fill(); }
    x.beginPath(); x.arc(a[0], a[1], size + (sel ? 3 : 0), 0, 7); x.fillStyle = "#0a0d13"; x.fill(); x.lineWidth = sel ? 3 : 2.2; x.strokeStyle = sel ? "#fff" : color; x.stroke();
    if (icon) { const k = size / 19; x.save(); x.translate(a[0] - 12 * k, a[1] - 12 * k); x.scale(k, k); x.lineWidth = 2.1; x.strokeStyle = color; x.lineJoin = x.lineCap = "round"; x.stroke(icon instanceof Path2D ? icon : new Path2D(icon)); x.restore(); }
    if (text) this.label(a[0], a[1] + size + 5, text, color, 11.5);
    return a;
  }
  car(p, ang, len, color) {                                         // jármű: közelről test, távolról nyíl
    const x = this.ctx, px = len / this.scale(), L = px < 15 ? 15 * this.scale() : len, W = L * .42, H = px < 15 ? L * .2 : 1.6, c = Math.cos(ang), s = Math.sin(ang), z = this.z(p[0], p[1]);
    const q = (a, b, h) => this.pr3(p[0] + a * c - b * s, p[1] + a * s + b * c, z + h), B = [[L / 2, W / 2], [L / 2, -W / 2], [-L / 2, -W / 2], [-L / 2, W / 2]], lo = B.map((k) => q(k[0], k[1], 0)), hi = B.map((k) => q(k[0], k[1], H)); if ([...lo, ...hi].some((k) => !k)) return;
    const f = (a, col) => { x.beginPath(); a.forEach((k, i) => (i ? x.lineTo(k[0], k[1]) : x.moveTo(k[0], k[1]))); x.closePath(); x.fillStyle = col; x.fill(); x.stroke(); };
    x.lineWidth = 1; x.strokeStyle = "rgba(255,255,255,.75)"; [0, 1, 2, 3].sort((a, b) => lo[b][2] - lo[a][2]).forEach((i) => f([lo[i], lo[(i + 1) % 4], hi[(i + 1) % 4], hi[i]], "#0c0f15")); f(hi, color);
    const n = [q(L * .32, 0, H), q(L * .05, W * .32, H), q(L * .05, -W * .32, H)]; if (n.every(Boolean)) f(n, "rgba(255,255,255,.85)");
  }

  /* ---- egér, érintés ---- */
  input() {
    const el = this.oc, P = new Map(); let moved = 0, start = null, gest = null, rot = false; this.off = [];
    const on = (t, n, f, o) => { t.addEventListener(n, f, o); this.off.push(() => t.removeEventListener(n, f, o)); }, xy = (e) => { const r = el.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
    const pan = (a, b) => { const p = this.world(...a), q = this.world(...b); this.cam.x += p[0] - q[0]; this.cam.y += p[1] - q[1]; this.clamp(this.cam); this.update(); this.redraw(); };
    this.zoomAt = (f, a) => { this.goal = null; const p = this.world(...a); this.cam.d *= f; this.clamp(this.cam); this.update(); const q = this.world(...a); this.cam.x += p[0] - q[0]; this.cam.y += p[1] - q[1]; this.clamp(this.cam); this.redraw(); };
    on(el, "contextmenu", (e) => e.preventDefault());
    on(el, "pointerdown", (e) => { if (!this.v) return; el.setPointerCapture(e.pointerId); const a = xy(e); P.set(e.pointerId, a); this.goal = null; if (P.size === 1) { moved = 0; start = a; rot = e.button === 2 || e.ctrlKey || e.shiftKey; this.drag = !rot && this.cb.onMove && this.cb.onMove("down", this.world(...a), a, e); } else { gest = null; this.drag = null; moved = 99; } });
    on(el, "pointermove", (e) => {
      if (!this.v) return; const b = xy(e), a = P.get(e.pointerId);
      if (!a) { if (this.cb.onMove) this.cb.onMove("hover", this.world(...b), b, e); return; }
      P.set(e.pointerId, b);
      if (P.size === 1) { moved = Math.max(moved, Math.hypot(b[0] - start[0], b[1] - start[1])); if (moved < 5) return; if (this.drag) this.cb.onMove("drag", this.world(...b), b, e); else if (rot) { this.cam.b += (b[0] - a[0]) * .006; this.cam.p -= (b[1] - a[1]) * .006; this.clamp(this.cam); this.redraw(); } else pan(a, b); return; }
      const [p, q] = [...P.values()], g = { d: Math.hypot(q[0] - p[0], q[1] - p[1]), w: Math.atan2(q[1] - p[1], q[0] - p[0]), c: [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2] };
      if (gest) { this.zoomAt(gest.d / Math.max(20, g.d), g.c); let w = g.w - gest.w; if (Math.abs(w) < .5) this.cam.b -= w; const dy = g.c[1] - gest.c[1]; if (Math.abs(dy) > 1.2 * Math.abs(g.c[0] - gest.c[0]) && Math.abs(g.d - gest.d) < 3) this.cam.p -= dy * .006; else pan(gest.c, g.c); this.clamp(this.cam); this.redraw(); } gest = g;
    });
    const up = (e) => { const a = P.get(e.pointerId); if (!a) return; P.delete(e.pointerId); gest = null; if (this.drag) { this.cb.onMove("up", this.world(...a), a, e, moved >= 5); this.drag = null; if (moved < 5 && this.cb.onClick) this.cb.onClick(this.world(...a), a, e); } else if (moved < 5 && !rot && e.type === "pointerup" && this.cb.onClick) this.cb.onClick(this.world(...a), a, e); };
    on(el, "pointerup", up); on(el, "pointercancel", up);
    on(el, "wheel", (e) => { e.preventDefault(); if (this.v) this.zoomAt(Math.exp(Math.max(-60, Math.min(60, e.deltaY * (e.deltaMode ? 30 : 1))) * .0035), xy(e)); }, { passive: false });
  }
}
