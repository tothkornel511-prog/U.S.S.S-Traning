/* Műholdas, dönthető 3D-s taktikai térkép – saját WebGL-motor, külső könyvtár nélkül.
   Ugyanaz a nézet a felülnézet (döntés 0°) és a 3D is; a rajzok a domborzatra simulnak. */
import { EX, loadGeo, terrain, heightAt, surfaceAt, realAt, real, toUV, dist, szektor } from "./geo.js?v=113";
import { City, COMMON } from "./city.js?v=113";
import { Varos } from "./varos.js?v=113";

const IMG = new URL("../../assets/maps/", import.meta.url), FOV = .62;
const VS = `#version 300 es
precision highp float;layout(location=0)in vec3 p;layout(location=1)in vec2 t;layout(location=2)in float l;uniform mat4 m;uniform float ex;out vec2 v;out float s;out vec3 P;void main(){v=t;s=l;P=vec3(p.xy,p.z*ex);gl_Position=m*vec4(P,1.);}`;
const FS = `#version 300 es
precision highp float;in vec2 v;in float s;in vec3 P;out vec4 o;uniform sampler2D q;uniform float lit;uniform vec3 px;uniform float flat2;uniform sampler2D rm;uniform vec4 rb;uniform float ra;uniform sampler2D dt;uniform vec4 dw;uniform int dk0;${COMMON}
void main(){if(ra>0.){vec2 k=(P.xy-rb.xy)/rb.zw;if(k.x>0.&&k.y>0.&&k.x<1.&&k.y<1.&&min(texture(rm,k).r,min(min(texture(rm,k+vec2(7.,0.)/rb.zw).r,texture(rm,k-vec2(7.,0.)/rb.zw).r),min(texture(rm,k+vec2(0.,7.)/rb.zw).r,texture(rm,k-vec2(0.,7.)/rb.zw).r)))>.5&&(ra>.99||h21(floor(gl_FragCoord.xy)+.5)<=ra))discard;}vec3 c=texture(q,v).rgb;float d=length(P-eye);
 if(px.z>0.){vec3 b=(texture(q,v+vec2(px.x,0.)).rgb+texture(q,v-vec2(px.x,0.)).rgb+texture(q,v+vec2(0.,px.y)).rgb+texture(q,v-vec2(0.,px.y)).rgb)*.25;c=clamp(c+(c-b)*px.z,0.,1.);}
 // részletes műholdkép: csak a nézett környék szeletei
 if(dk0!=0){vec2 k=v*dw.zw,g4=k/4096.,gx=dFdx(g4),gy=dFdy(g4);ivec2 t=ivec2(floor(k/1024.)),w=t-ivec2(dw.xy);if(w.x>=0&&w.y>=0&&w.x<4&&w.y<4&&(dk0>>((t.y&3)*4+(t.x&3))&1)==1)c=textureGrad(dt,g4,gx,gy).rgb;}
 float g=dot(c,vec3(.3,.59,.11)),near=1.-smoothstep(150.,900.,d);c*=1.+near*((vn(P.xy*1.3)-.5)*.16+(vn(P.xy*4.7)-.5)*.10);c*=mix(1.,s,lit);if(flat2<.5&&mode<.5){float dk=(1.-smoothstep(.12,.36,g))*lit;c=mix(c,mix(vec3(g)*vec3(1.02,1.,.97),c,.35)*1.25+.02,dk*.8);c=mix(c,c*(1.-.24*smoothstep(.45,.95,g)),lit);}
 float sh=shade(P,vec3(0.,0.,1.));c*=mix(vec3(1.),mix(vec3(.40,.45,.56),vec3(1.),sh),smoothstep(.10,.42,g));
 bool wet=c.b>c.r*1.25&&c.b>g*.98&&P.z<4.&&g<.5&&g>.08;
 if(mode>1.5)c=mix(vec3(g)*vec3(1.05,.9,.62)*.8,c,.12);else if(night())c=mix(vec3(g),c,.5)*vec3(.23,.28,.45);
 vec3 V=(P-eye)/d;if(wet&&flat2<.5){vec2 w=P.xy*.09;vec3 n=normalize(vec3(vn(w)-.5+(vn(w*3.3)-.5)*.5,vn(w+31.)-.5+(vn(w*3.3+9.)-.5)*.5,7.));vec3 R=reflect(V,n);R.z=abs(R.z);c=mix(c,tone(sky(R)),(.10+.75*pow(1.-max(-V.z,0.),4.))*lit);}
 float f=flat2>.5?0.:clamp(1.-exp(-pow(max(0.,d-fogp.x)/fogp.y,1.35)),0.,fogp.z);o=vec4(mix(c,tone(sky(vec3(V.xy,max(V.z,0.)+.015))),f),1.);}`;

const SV = "?v=113";
/* Takarékos fokozat (0–3): ha a videókártya memóriája elfogy, például mert fut mellette a játék, eggyel feljebb lép, és újraépíti a képet. */
let tak = +(sessionStorage.getItem("usss_tak") || 0);
const xyText = (q) => { const s = szektor(q); return `${s ? `${s}   ` : ""}X ${q[0].toFixed(1)}   Y ${q[1].toFixed(1)}`; };
export class TacMap {
  constructor(box, { onDraw, onClick, onMove, onView, bar } = {}) {
    this.box = box; this.cb = { onDraw, onClick, onMove, onView };
    box.classList.add("tacmap");
    box.innerHTML = `<canvas class="tm-gl"></canvas><canvas class="tm-ov"></canvas>${bar ? `<div class="tm-bar"><span class="tm-sc"><i></i><b></b></span><span class="tm-xy"></span><button type="button" title="Ennek a helynek a részletes, játékból készült képe a Pleb Masters oldalán, új ablakban">Részletes kép ↗</button><button type="button" data-3d title="Los Santos 3D-ben, a játék eredeti épületeivel, az Electron Services oldalán, új ablakban. A helyet ott az Ugrás ide gombbal keresheted meg.">3D város ↗</button></div>` : ""}`;
    if (bar) { this.bar = box.querySelector(".tm-bar"); this.bar.querySelector("button").onclick = () => window.open(`https://forge.plebmasters.de/map?x=${this.cam.x.toFixed(1)}&y=${this.cam.y.toFixed(1)}&z=${Math.max(1, Math.min(7, Math.round(6 - Math.log2(this.scale() / .37))))}&b=Realmap&o=`, "_blank", "noopener"); this.bar.querySelector("[data-3d]").onclick = () => window.open("https://electron-services.com/hu/tools/gta-5-map", "_blank", "noopener"); }
    [this.gc, this.oc] = box.querySelectorAll("canvas");
    this.ctx = this.oc.getContext("2d");
    this.cam = { x: 0, y: 0, d: 16000, p: 0, b: 0 }; this.goal = null; this.mode = 0; this.ready = false; this.dirty = true; this.anim = false; this.dead = false;
    this.initGl(); if (!this.gl) setTimeout(() => !this.dead && this.lost(), 20000); this.input();
    this.ro = new ResizeObserver(() => this.resize()); this.ro.observe(box); this.resize();
    loadGeo().then(() => { if (!this.dead) { this.ready = true; this.world3d(); } }).catch(() => { box.insertAdjacentHTML("beforeend", `<div class="tm-err">A térképadat nem töltődött be. Frissítsd az oldalt.</div>`); });
    const loop = (t) => { if (this.dead) return; this.raf = requestAnimationFrame(loop); this.tick(t); };
    this.raf = requestAnimationFrame(loop);
  }
  destroy() { this.dead = true; cancelAnimationFrame(this.raf); this.ro.disconnect(); this.off.forEach((f) => f()); const e = this.gl && this.gl.getExtension("WEBGL_lose_context"); if (e) e.loseContext(); this.box.innerHTML = ""; }
  redraw() { this.dirty = true; }
  world3d() {
    this.mesh(); this.redraw(); if (!this.gl) return; const s = Math.min(screen.width, screen.height) < 600 && navigator.maxTouchPoints > 0;
    this.city = new City(this.gl, s, () => this.redraw()); if (real()) { this.varos = new Varos(this.gl, s, () => this.redraw(), tak); this.mask(); }
  }
  /* elveszett a kép a videókártyán: új vászon, kisebb memóriaigénnyel */
  lost() {
    if (this.dead || this.again) return; this.again = true; tak = Math.min(3, tak + 1); try { sessionStorage.setItem("usss_tak", tak); } catch { /* csak erre a lapra érvényes */ }
    this.tries = (this.tries || 0) + 1; this.renew(true); if (this.tries < 7) setTimeout(() => { this.again = false; if (!this.dead) this.renew(false); }, [800, 3000, 8000, 20000, 60000, 120000][this.tries - 1]);
  }
  /* új vászon; flat: 3D nélkül, sík műholdképpel, amíg a videókártya magához nem tér */
  renew(flat) {
    const c = document.createElement("canvas"); c.className = "tm-gl"; this.gc.replaceWith(c); this.gc = c;
    this.city = this.varos = this.mk = this.mt = this.tex = this.va = null; this.n = 0; this.sd = undefined; this.full = null; const p = this.cam.p; this.initGl(flat);
    if (this.gl) { this.img = null; if (this.tilt) { this.cam.p = this.tilt; this.tilt = 0; } this.clamp(this.cam); } else { this.goal = null; this.tilt ||= p; this.clamp(this.cam); if (!flat) this.lost(); }
    this.resize(); if (this.ready && this.gl) this.world3d(); this.redraw();
  }

  initGl(flat) {
    const gl = (this.gl = flat ? null : this.gc.getContext("webgl2", { antialias: true, powerPreference: "high-performance" })), gc = this.gc;
    this.gc.addEventListener("webglcontextlost", (e) => { e.preventDefault(); if (gc === this.gc) this.lost(); });
    if (!gl) { for (const n of ["sat-2048.webp", "sat-4096.webp"]) { const i = new Image(); i.onload = () => { if (!this.gl && !(this.img?.width > i.width)) { this.img = i; this.redraw(); } }; i.src = new URL(n, IMG); } return; }
    const sh = (t, s) => { const o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o); return o; }, pr = (this.pr = gl.createProgram());
    gl.attachShader(pr, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(pr); gl.useProgram(pr);
    this.u = Object.fromEntries(["m", "ex", "mode", "eye", "fogp", "sm", "lm", "shOn", "lit", "px", "flat2", "q", "rm", "rb", "ra", "dt", "dw", "dk0"].map((n) => [n, gl.getUniformLocation(pr, n)]));
    if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) console.error("terep-árnyaló:", gl.getProgramInfoLog(pr));
    gl.enable(gl.DEPTH_TEST);
    this.tex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, this.tex); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, 1, 1, 0, gl.RGB, gl.UNSIGNED_BYTE, new Uint8Array([14, 26, 40]));
    const load = (f) => new Promise((ok) => { const i = new Image(); i.onload = () => { if (this.dead) return; this.texture(i); ok(); }; i.onerror = ok; i.src = new URL(f, IMG); });
    const max = gl.getParameter(gl.MAX_TEXTURE_SIZE), small = Math.min(screen.width, screen.height) < 600 && navigator.maxTouchPoints > 0;
    // A teljes felbontású kép (13 MB) csak akkor töltődik, amikor közel nagyítanak.
    load("sat-2048.webp").then(() => (max >= 6000 && !small && !this.dead ? load("sat-4096.webp") : null)).then(() => { this.full = max >= 8192 && !small && !this.dead ? () => { this.full = null; load("los-santos.webp"); } : null; this.redraw(); });
  }
  /* részletes műholdkép: 4 x 4 szelet a nézett hely körül, körbeforgó helyekkel egyetlen 4096-os képben */
  sat() {
    const gl = this.gl; if (this.sd === undefined) { this.sd = null; if (Math.min(screen.width, screen.height) < 600 && navigator.maxTouchPoints > 0) return; fetch(new URL("sat/index.json" + SV, IMG)).then((r) => (r.ok ? r.json() : null)).then((j) => { if (j && !this.dead) { this.sd = { ...j, set: new Set(j.k), at: new Array(16).fill(""), jo: 0, busy: 0 }; this.redraw(); } }).catch(() => {}); return; }
    const D = this.sd; if (!D) return;
    if (!D.t) { D.t = gl.createTexture(); gl.activeTexture(gl.TEXTURE6); gl.bindTexture(gl.TEXTURE_2D, D.t); gl.texStorage2D(gl.TEXTURE_2D, 11, gl.RGBA8, 4096, 4096); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR); const a = gl.getExtension("EXT_texture_filter_anisotropic"); if (a) gl.texParameterf(gl.TEXTURE_2D, a.TEXTURE_MAX_ANISOTROPY_EXT, 8); gl.activeTexture(gl.TEXTURE0); }
    const [u, v] = toUV(this.cam.x, this.cam.y), cx = (u * D.w) / D.s, cy = (v * D.h) / D.s, w = (D.w0 = [Math.round(cx) - 2, Math.round(cy) - 2]), kell = [];
    for (let j = w[1]; j < w[1] + 4; j++) for (let i = w[0]; i < w[0] + 4; i++) { const n = `${i}_${j}`, h = (j & 3) * 4 + (i & 3); if (D.at[h] !== n) { D.at[h] = n; D.jo &= ~(1 << h); } if (!(D.jo >> h & 1) && D.set.has(n)) kell.push([Math.hypot(i + .5 - cx, j + .5 - cy), n, h, i, j]); }
    kell.sort((a, b) => a[0] - b[0]);
    for (const [, n, h, i, j] of kell) { if (D.busy >= 3) break; if ((D.fut ||= new Set()).has(n)) continue; D.fut.add(n); D.busy++;
      fetch(new URL(`sat/${n}.webp${SV}`, IMG)).then((r) => { if (!r.ok) throw 0; return r.blob(); }).then((b) => createImageBitmap(b)).then((b) => { if (!this.dead && D.at[h] === n) { gl.activeTexture(gl.TEXTURE6); gl.bindTexture(gl.TEXTURE_2D, D.t); gl.texSubImage2D(gl.TEXTURE_2D, 0, (i & 3) * 1024, (j & 3) * 1024, gl.RGBA, gl.UNSIGNED_BYTE, b); gl.generateMipmap(gl.TEXTURE_2D); gl.activeTexture(gl.TEXTURE0); D.jo |= 1 << h; } b.close(); }).catch(() => D.set.delete(n)).finally(() => { D.fut.delete(n); D.busy--; this.redraw(); }); }
  }
  /* maszk: hol van felmért város – ott a műholdas terep kimarad, amint a rész betöltött */
  mask() {
    const gl = this.gl, c = real().c, X = c.map((q) => q[0]), Y = c.map((q) => q[1]), x0 = Math.min(...X) - 300, y0 = Math.min(...Y) - 300, w = (Math.max(...X) + 300 - x0) / 200, h = (Math.max(...Y) + 300 - y0) / 200; this.mk = { w, h, d: new Uint8Array(w * h), b: [x0, y0, w * 200, h * 200], n: -1 };
    this.mt = gl.createTexture(); gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, this.mt); for (const p of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, p, gl.NEAREST); for (const p of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, p, gl.CLAMP_TO_EDGE); gl.activeTexture(gl.TEXTURE0);
  }
  maskUp() {
    const gl = this.gl, M = this.mk; let n = 0; for (const c of this.varos.cells) if (c.bin === 2 && c.tx.some(Boolean)) { M.d[((c.y - 100 - M.b[1]) / 200) * M.w + (c.x - 100 - M.b[0]) / 200] = 255; n++; } gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, this.mt);
    if (n !== M.n) { M.n = n; gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1); gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, M.w, M.h, 0, gl.RED, gl.UNSIGNED_BYTE, M.d); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4); } gl.activeTexture(gl.TEXTURE0);
  }
  texture(i) {
    this.size = [i.width, i.height]; const gl = this.gl, two = true, ani = gl.getExtension("EXT_texture_filter_anisotropic");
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
    gl.bindVertexArray((this.va = gl.createVertexArray())); gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, a, gl.STATIC_DRAW);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, ix, gl.STATIC_DRAW); this.n = ix.length;
    [[3, 0], [2, 12], [1, 20]].forEach(([n, o], i) => { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, n, gl.FLOAT, false, 24, o); }); gl.bindVertexArray(null);
  }
  resize() {
    const r = this.box.getBoundingClientRect(), dp = Math.min(2, window.devicePixelRatio || 1), low = this.still ? 0 : this.city?.low || 0; if (!r.width) return;
    // Asztali gépen a képernyőnél finomabban rajzol, ettől élesek a messzi házak is. Mozgás közben, gyengébb gépen visszavesz.
    const k = !this.gl || (navigator.maxTouchPoints > 0 && Math.min(screen.width, screen.height) < 600) ? dp * [1, .8, .62][low] : low ? dp * [1, .8, .62][low] : Math.max(dp, Math.min(2, Math.sqrt([5e6, 3e6, 0, 0][tak] / (r.width * r.height))));
    this.w = r.width; this.h = r.height; this.k = k;
    this.ok = Math.min(2, window.devicePixelRatio || 1); for (const [c, k] of [[this.gc, this.k], [this.oc, this.ok]]) { c.width = Math.round(r.width * k); c.height = Math.round(r.height * k); }
    if (this.gl) this.gl.viewport(0, 0, this.gc.width, this.gc.height);
    if (this.want) { const f = this.want; this.want = null; this.fit(...f); }
    this.redraw();
  }

  /* ---- kamera ---- */
  z(x, y) { return this.gl ? heightAt(x, y) * EX : 0; }
  zs(x, y) { return this.gl ? surfaceAt(x, y) * EX : 0; }           // járható felszín: híd, alacsony tető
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
  at(x, y, up = 0) { return this.pr3(x, y, this.zs(x, y) + up); }
  world(px, py) {
    const { e, r, u, f, foc, tz } = this.v, a = (px - this.w / 2) / foc, b = (this.h / 2 - py) / foc, d = [f[0] + r[0] * a + u[0] * b, f[1] + r[1] * a + u[1] * b, f[2] + u[2] * b];
    if (d[2] > -.02) d[2] = -.02;
    let z = tz, p; for (let i = 0; i < 14; i++) { const t = (z - e[2]) / d[2]; p = [e[0] + d[0] * t, e[1] + d[1] * t]; z += (this.zs(p[0], p[1]) - z) * .7; }
    return p;
  }
  scale() { return this.cam.d / this.v.foc; }                      // méter / képpont a középpontban
  clamp(c) { c.d = Math.max(60, Math.min(30000, c.d)); c.p = Math.max(0, Math.min(this.gl ? 1.45 : 0, c.p)); c.x = Math.max(-4000, Math.min(5200, c.x)); c.y = Math.max(-4100, Math.min(8400, c.y)); return c; }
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
    // Mozgás közben gyengébb gépen kisebb felbontás; amint megáll a kép, teljes élességgel rajzol.
    const ck = [this.cam.x, this.cam.y, this.cam.d, this.cam.p, this.cam.b].join(); if (ck !== this.ck) { this.ck = ck; this.ct = t; if (this.still) { this.still = false; this.resize(); } } else if (!this.still && this.city?.low && !this.anim && t - this.ct > 220) { this.still = true; this.resize(); }
    if (!this.dirty || !this.w) return;
    // Visszavesz a részletességből, ha a mozgás akadozik. A betöltés közbeni akadás nem számít.
    const gap = t - (this.lp || 0); this.lp = t; if (this.city?.show && !document.hidden && !this.anim && gap < 400 && !this.varos?.busy) { this.slow = gap > 48 ? (this.slow || 0) + 1 : Math.max(0, (this.slow || 0) - 1); if (this.slow > 14 && this.city.low < 2) { this.city.low++; this.slow = 0; this.resize(); } }
    this.lt = t; this.dirty = false; this.paint(t);
  }
  paint(t = performance.now()) {
    this.update(); const gl = this.gl, x = this.ctx, sc = this.scale(); if (this.full && sc < 3.2) this.full();
    if (this.bar) { const m = [5, 10, 20, 30, 50, 100, 200, 300, 500, 1000, 2000, 5000].filter((k) => k / sc < 110).at(-1) || 5, q = this.mouse || [this.cam.x, this.cam.y]; this.bar.querySelector("i").style.width = `${m / sc}px`; this.bar.querySelector("b").textContent = m < 1000 ? `${m} m` : `${m / 1000} km`; this.bar.querySelector(".tm-xy").textContent = xyText(q); }
    x.setTransform(this.ok, 0, 0, this.ok, 0, 0); x.clearRect(0, 0, this.w, this.h);
    if (gl && this.n && this.city) {
      const C = this.city, z = this.size || [2048, 2782], near = 8915 / z[0] / sc; C.frame(this, this.built !== false); C.shadows();
      gl.viewport(0, 0, this.gc.width, this.gc.height); gl.clearColor(.024, .035, .055, 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.tex); C.sky();
      gl.useProgram(this.pr); C.common({ u: this.u }); gl.uniform1i(this.u.q, 0); gl.uniformMatrix4fv(this.u.m, false, this.m); gl.uniform1f(this.u.ex, EX); const vr = this.varos && this.built !== false; if (vr) this.maskUp(); gl.uniform1i(this.u.rm, 2); if (this.cam.d < 6000) this.sat(); gl.uniform1i(this.u.dt, 6); const D = this.sd, dk = D && D.w0 && this.cam.d < 6000; gl.uniform1i(this.u.dk0, dk ? D.jo : 0); if (dk) gl.uniform4f(this.u.dw, D.w0[0], D.w0[1], D.w, D.h); if (this.mk) gl.uniform4f(this.u.rb, ...this.mk.b); gl.uniform1f(this.u.ra, vr && this.cam.d < 16000 ? Math.max(0, Math.min(1, (this.cam.p - .08) / .22), Math.min(1, (2600 - this.cam.d) / 700)) : 0); gl.uniform1f(this.u.flat2, this.cam.p < .08 ? 1 : 0); gl.uniform3f(this.u.px, 1 / z[0], 1 / z[1], near > .8 ? Math.min(.55, near * .45) : 0); gl.uniform1f(this.u.lit, Math.min(1, .25 + this.cam.p));
      gl.bindVertexArray(this.va); gl.drawElements(gl.TRIANGLES, this.n, gl.UNSIGNED_SHORT, 0); if (vr) this.varos.draw(this, C.common, this.still ? 0 : C.low); C.draw(this.m, this.mode === 1);
    }
    else if (!gl && this.img && this.img.width) { const c = [[-3855.5, 8281.7], [5059.8, 8281.7], [-3855.5, -3948]].map((p) => this.pr3(p[0], p[1], 0)); if (c.every(Boolean)) { x.save(); x.transform((c[1][0] - c[0][0]) / this.img.width, (c[1][1] - c[0][1]) / this.img.width, (c[2][0] - c[0][0]) / this.img.height, (c[2][1] - c[0][1]) / this.img.height, c[0][0], c[0][1]); x.drawImage(this.img, 0, 0); x.restore(); } }
    this.rects = []; this.lq = [];
    if (this.cb.onDraw) this.cb.onDraw(this, x, t); this.labels();
    if (this.cb.onView) this.cb.onView(this);
  }

  /* ---- rajzoló segédek ---- */
  path(pts, { closed, up = 0 } = {}) {                              // a terepre simuló vonal képernyőpontjai (szakaszokban)
    const step = Math.max(18, this.scale() * 26), out = [[]], n = pts.length - (closed ? 0 : 1);
    const add = (p) => { const q = this.at(p[0], p[1], up); if (q && this.city && this.city.hidden([p[0], p[1], this.zs(p[0], p[1]) + up + 1])) q.hid = true; if (q && Math.abs(q[0]) < 6000 && Math.abs(q[1]) < 6000) out[out.length - 1].push(q); else if (out[out.length - 1].length) out.push([]); };
    if (pts.length) add(pts[0]);
    for (let i = 0; i < n; i++) { const a = pts[i], b = pts[(i + 1) % pts.length], k = this.cam.p > .15 ? Math.min(60, Math.ceil(dist(a, b) / step)) : 1; for (let j = 1; j <= k; j++) add([a[0] + ((b[0] - a[0]) * j) / k, a[1] + ((b[1] - a[1]) * j) / k]); }
    return out.filter((s) => s.length > 1);
  }
  stroke(segs, color, width, dash, offset = 0) { const x = this.ctx; x.lineJoin = x.lineCap = "round"; x.strokeStyle = color; x.lineWidth = width; x.setLineDash(dash || []); x.lineDashOffset = offset; const a0 = x.globalAlpha; segs.forEach((s) => { for (let i = 0; i < s.length - 1; ) { const h = !!s[i + 1].hid; x.beginPath(); x.moveTo(s[i][0], s[i][1]); for (; i < s.length - 1 && !!s[i + 1].hid === h; i++) x.lineTo(s[i + 1][0], s[i + 1][1]); x.globalAlpha = h ? a0 * .28 : a0; x.stroke(); } }); x.globalAlpha = a0; x.setLineDash([]); }
  volume(pts, color, height, alpha = .2) {                          // zóna: 3D-ben fala van
    const x = this.ctx, lo = pts.map((p) => this.at(p[0], p[1])); if (lo.some((q) => !q)) return this.stroke(this.path(pts, { closed: true }), color, 2.5);
    const poly = (a) => { x.beginPath(); a.forEach((q, i) => (i ? x.lineTo(q[0], q[1]) : x.moveTo(q[0], q[1]))); x.closePath(); };
    x.fillStyle = color; x.globalAlpha = alpha; poly(lo); x.fill();
    if (this.cam.p > .2) { const hi = pts.map((p) => this.at(p[0], p[1], height)); if (hi.every(Boolean)) { x.globalAlpha = alpha * .8; pts.map((_, i) => i).sort((a, b) => lo[b][2] - lo[a][2]).forEach((i) => { const j = (i + 1) % pts.length; poly([lo[i], lo[j], hi[j], hi[i]]); x.fill(); }); x.globalAlpha = .9; x.strokeStyle = color; x.lineWidth = 1.4; poly(hi); x.stroke(); } }
    x.globalAlpha = 1; this.stroke([[...lo, lo[0]]], color, 2.5);
  }
  /* A feliratok sorban állnak, és a kép végén kerülnek fel: a jelölőket és egymást nem takarják, ami nem fér el, az kimarad. */
  label(px, py, text, color = "#d2ae52", size = 12, pri = 2, alt) { this.lq.push({ px, py, text, color, size, pri, alt }); }
  labels() {
    const x = this.ctx; this.lq.sort((a, b) => a.pri - b.pri).forEach(({ px, py, text, color, size, pri, alt }) => {
      x.font = `600 ${size}px Inter, sans-serif`; const w = x.measureText(text).width + 14, h = size + 9, L = px - w / 2, free = ([l, y]) => !this.rects.some((r) => l < r[0] + r[2] && l + w > r[0] && y < r[1] + r[3] && y + h > r[1]);
      const at = (alt ? [[L, py], [px + alt + 6, py - alt - 5 - h / 2], [px - alt - 6 - w, py - alt - 5 - h / 2], [L, py - 2 * alt - 10 - h]] : [[L, py], [L, py - h - 4], [L, py + h + 4]]), q = at.find(free) || (pri === 0 ? at[0] : null); if (!q) return;
      this.rects.push([q[0], q[1], w, h]); x.fillStyle = "rgba(6,8,12,.86)"; x.fillRect(q[0], q[1], w, h); x.fillStyle = color; x.fillRect(q[0], q[1], 2.5, h); x.fillStyle = "#f2efe7"; x.textAlign = "center"; x.textBaseline = "middle"; x.fillText(text, q[0] + w / 2 + 1, q[1] + h / 2 + .5);
    }); this.lq = [];
  }
  pin(p, icon, color, { size = 15, text, sel, up, pri } = {}) {          // jelölő, döntött nézetben oszlopon áll
    const g = this.at(p[0], p[1]); if (!g) return null;
    const x = this.ctx, lift = (up ?? 34) * Math.min(1, Math.sin(this.cam.p) * 1.3), a = [g[0], g[1] - lift];
    if (a[0] < -80 || a[1] < -80 || a[0] > this.w + 80 || a[1] > this.h + 80) return null;
    if (lift > 4) { x.strokeStyle = color; x.lineWidth = 1.6; x.beginPath(); x.moveTo(g[0], g[1]); x.lineTo(a[0], a[1]); x.stroke(); x.fillStyle = color; x.beginPath(); x.ellipse(g[0], g[1], 4, 2, 0, 0, 7); x.fill(); }
    x.beginPath(); x.arc(a[0], a[1], size + (sel ? 3 : 0), 0, 7); x.fillStyle = "#0a0d13"; x.fill(); x.lineWidth = sel ? 3 : 2.2; x.strokeStyle = sel ? "#fff" : color; x.stroke();
    if (icon) { const k = size / 19; x.save(); x.translate(a[0] - 12 * k, a[1] - 12 * k); x.scale(k, k); x.lineWidth = 2.1; x.strokeStyle = color; x.lineJoin = x.lineCap = "round"; x.stroke(icon instanceof Path2D ? icon : new Path2D(icon)); x.restore(); }
    this.rects.push([a[0] - size, a[1] - size, 2 * size, 2 * size]); if (text) this.label(a[0], a[1] + size + 5, text, color, 11.5, pri ?? (sel ? 0 : 1), size);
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
      if (!this.v) return; const b = xy(e), a = P.get(e.pointerId); if (this.bar) { this.mouse = this.world(...b); if (!a) this.bar.querySelector(".tm-xy").textContent = xyText(this.mouse); }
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
