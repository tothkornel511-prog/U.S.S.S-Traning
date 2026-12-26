/* A valódi város: a játékban felmért és lefényképezett 200 × 200 méteres részek.
   Részenként egy háló (.bin) és ugyanaz a textúra három méretben (az újrafotózott részeknél négyben); mindig csak a közeli rész töltődik be élesen. */
import { COMMON } from "./city.js?v=114";
import { real } from "./geo.js?v=114";
import { CAL } from "./const.js?v=114";

const base = new URL("../../assets/maps/varos/", import.meta.url), V = "?v=114";
const F = (n) => (Number.isInteger(n) ? n + ".0" : String(n));
const VS = `#version 300 es
precision highp float;layout(location=0)in vec4 p;layout(location=1)in vec2 t;uniform mat4 m;uniform vec2 c;out vec2 v;out vec3 P;out float mh;void main(){v=t;mh=p.z*.01+200.;P=vec3(c+p.xy*.01,max(mh,-.3));gl_Position=m*vec4(P,1.);}`;
const FS = `#version 300 es
precision highp float;in vec2 v;in vec3 P;in float mh;out vec4 o;uniform sampler2D q;uniform sampler2D mu;uniform float al;uniform float lit;uniform highp sampler2D hm;uniform vec4 hb;uniform float hk;${COMMON}
float mag(vec2 p){return texture(hm,vec2(p.x-hb.x,hb.y-p.y)/hb.zw).r;}
// térhatás: mennyi eget lát a pont a környező házak között
float eg(vec3 p,vec3 n,float r){vec3 b=p+n*1.6;float s=0.,w=0.;for(int i=0;i<8;i++){float a=(float(i)+r)*.7854;vec2 u=vec2(cos(a),sin(a));float k=n.z>.5?1.:max(0.,dot(u,normalize(n.xy+1e-4))+.15);if(k<=0.)continue;float e=0.;e=max(e,(mag(b.xy+u*2.5)-b.z-.4)/2.5);e=max(e,(mag(b.xy+u*6.)-b.z)/6.);e=max(e,(mag(b.xy+u*14.)-b.z)/14.);e=max(e,(mag(b.xy+u*32.)-b.z)/32.);e=max(e,0.);s+=k*(1.-e/sqrt(1.+e*e));w+=k;}return s/max(w,.01);}
void main(){if(al<.99&&h21(floor(gl_FragCoord.xy)+.5)>al)discard;vec2 tx=1./vec2(textureSize(q,0));vec3 c=texture(q,v,-.6).rgb;float d=length(P-eye);
 // élesítés: a szomszédos képpontokhoz képest, a helyi legsötétebb és legvilágosabb érték között tartva
 {vec3 a1=texture(q,v+vec2(tx.x*1.5,0.),-.6).rgb,a2=texture(q,v-vec2(tx.x*1.5,0.),-.6).rgb,a3=texture(q,v+vec2(0.,tx.y*1.5),-.6).rgb,a4=texture(q,v-vec2(0.,tx.y*1.5),-.6).rgb;vec3 lo=min(c,min(min(a1,a2),min(a3,a4))),hi=max(c,max(max(a1,a2),max(a3,a4)));c=clamp(c+(c-(a1+a2+a3+a4)*.25)*.55,lo-.03,hi+.03);}
vec3 N=normalize(cross(dFdx(P),dFdy(P)));float g=dot(c,vec3(.3,.59,.11));
 if(mode>1.5){c=mix(vec3(g)*vec3(1.05,.9,.62)*.72,c,.1);}
 else if(night()){c=mix(vec3(g),c,.5)*vec3(.13,.165,.28);
  if(abs(N.z)<.35){vec2 w=vec2(dot(P.xy,normalize(vec2(-N.y,N.x))),P.z)/vec2(3.4,3.6);vec2 k=floor(w),f=fract(w);float on=step(.70,h21(k+floor(N.xy*3.)*7.))*step(3.,P.z);float a=smoothstep(.16,.24,f.x)*smoothstep(.16,.24,1.-f.x)*smoothstep(.22,.3,f.y)*smoothstep(.22,.3,1.-f.y);float fw=max(fwidth(w.x),fwidth(w.y));a=mix(a,.32,smoothstep(.25,.9,fw));on=mix(on,.3,smoothstep(.6,1.8,fw));c+=on*a*mix(vec3(1.,.72,.38),vec3(.75,.86,1.),step(.8,h21(k+3.)))*.62;}}
 else c*=1.04+.5*(1.-smoothstep(.0,.34,g));
 // közeli anyagrészlet: szemcse az úton, a tetőn és a falon
 if(mode<1.5){float kz=1.-smoothstep(60.,420.,d);if(kz>0.){vec2 s=abs(N.z)>.5?P.xy:vec2(dot(P.xy,normalize(vec2(-N.y,N.x))),P.z);float z1=vn(s*2.3)-.5,z2=vn(s*7.1)-.5,z3=vn(s*19.)-.5;c*=1.+kz*(z1*.13+z2*.12+z3*.12*(1.-smoothstep(20.,140.,d)));}}
 if(hk>.5&&d<3200.){float a=eg(P,N,abs(N.z)>.5?h21(floor(gl_FragCoord.xy))*.5:.25);a=mix(1.,smoothstep(.12,.92,a),1.-smoothstep(1800.,3200.,d));c*=mix(vec3(.50,.54,.62),vec3(1.06,1.05,1.03),a);}
 if(mode<.5&&N.z>.4&&d<2600.)c*=mix(vec3(.52,.57,.68),vec3(1.),shade(P,N));      // a fák vetett árnyéka
 // a mély víz ugyanaz, mint a műholdas térképen, így nincs látható szegély
 float viz=smoothstep(-.6,-4.,mh);if(viz>0.){vec3 s=texture(mu,vec2((${F(CAL.x0)}+P.x*${F(CAL.kx)})/${F(CAL.w)},(${F(CAL.y0)}-P.y*${F(CAL.ky)})/${F(CAL.h)})).rgb;float h=dot(s,vec3(.3,.59,.11));if(mode>1.5)s=mix(vec3(h)*vec3(1.05,.9,.62)*.8,s,.12);else if(night())s=mix(vec3(h),s,.5)*vec3(.23,.28,.45);
  vec3 W=(P-eye)/d;vec2 w=P.xy*.09;vec3 n=normalize(vec3(vn(w)-.5+(vn(w*3.3)-.5)*.5,vn(w+31.)-.5+(vn(w*3.3+9.)-.5)*.5,7.)),R=reflect(W,n);R.z=abs(R.z);s=mix(s,tone(sky(R)),(.10+.75*pow(1.-max(-W.z,0.),4.))*lit);c=mix(c,s,viz);}
 vec3 D=(P-eye)/d;float f=clamp(1.-exp(-pow(max(0.,d-fogp.x)/fogp.y,1.35)),0.,fogp.z);o=vec4(mix(c,tone(sky(vec3(D.xy,max(D.z,0.)+.015))),f),1.);}`;

export class Varos {
  constructor(gl, small, redraw, tak = 0) {
    this.gl = gl; this.small = small; this.redraw = redraw; this.busy = 0; this.t = 0; this.keret = small ? 70e6 : [600e6, 340e6, 200e6, 120e6][tak]; this.ani = gl.getExtension("EXT_texture_filter_anisotropic");
    const p = (this.p = gl.createProgram()); for (const [t, s] of [[gl.VERTEX_SHADER, VS], [gl.FRAGMENT_SHADER, FS]]) { const o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o); if (!gl.getShaderParameter(o, gl.COMPILE_STATUS) && !gl.isContextLost()) console.error("város-árnyaló:", gl.getShaderInfoLog(o)); gl.attachShader(p, o); } gl.linkProgram(p);
    this.u = Object.fromEntries(["m", "c", "q", "al", "mu", "lit", "mode", "eye", "fogp", "sm", "lm", "shOn", "hm", "hb", "hk"].map((n) => [n, gl.getUniformLocation(p, n)]));
    this.magas().catch(() => { /* árnyékolás nélkül is működik */ });
    const hd = new Set(real().hd || []); this.cells = real().c.map(([x, y], i) => ({ x, y, n: `${x}_${y}`, hd: hd.has(i), tx: [null, null, null, null], st: [0, 0, 0, 0], bin: 0, z0: 0, z1: 120 }));
  }
  /* a felmért magasságkép: ebből számolja az árnyaló a házak közti sötétebb részeket */
  async magas() {
    if (this.small) return; const r = await fetch(new URL("magas.bin" + V, base)); if (!r.ok) return; const j = real().h, d = new Int16Array(await new Response(r.body.pipeThrough(new DecompressionStream("gzip"))).arrayBuffer()), gl = this.gl; if (gl.isContextLost() || !j) return;
    const f = new Float32Array(d.length); for (let y = 0, i = 0; y < j.ny; y++) for (let x = 0, s = 0; x < j.nx; x++, i++) { s = (s + d[i]) << 16 >> 16; f[i] = s / 10; }
    const t = gl.createTexture(); gl.activeTexture(gl.TEXTURE4); gl.bindTexture(gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, gl.R16F, j.nx, j.ny, 0, gl.RED, gl.FLOAT, f); for (const [a, b] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, a, b); gl.activeTexture(gl.TEXTURE0); this.hm = t; this.hb = [j.x0 - j.l / 2, j.y1 + j.l / 2, j.nx * j.l, j.ny * j.l]; this.redraw();
  }
  /* egyszerre legfeljebb nyolc letöltés, mindig a legközelebbi hiányzó rész */
  async job(f) { this.busy++; try { await f(); } catch { /* a következő képkockánál újra sorra kerül */ } this.busy--; this.redraw(); }
  async mesh(c) {
    const r = await fetch(new URL(`${c.n}.bin${V}`, base)); if (!r.ok) { c.bin = 3; return; } const b = await new Response(r.body.pipeThrough(new DecompressionStream("gzip"))).arrayBuffer(), gl = this.gl; if (gl.isContextLost()) return; const [nv, ni, z0, z1] = new Int32Array(b, 0, 4), big = nv > 65535;
    c.va = gl.createVertexArray(); gl.bindVertexArray(c.va); gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Uint8Array(b, 16, nv * 12), gl.STATIC_DRAW); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 4, gl.SHORT, false, 12, 0); gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 2, gl.UNSIGNED_SHORT, true, 12, 8);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint8Array(b, 16 + nv * 12), gl.STATIC_DRAW); gl.bindVertexArray(null); c.ni = ni; c.it = big ? gl.UNSIGNED_INT : gl.UNSIGNED_SHORT; c.z0 = z0; c.z1 = z1; c.bin = 2;
  }
  async tex(c, l) {
    const r = await fetch(new URL(`${c.n}${["", "_m", "_s", "_h"][l]}.webp${V}`, base)); if (!r.ok) { c.st[l] = 3; return; } const i = await createImageBitmap(await r.blob()), gl = this.gl; if (gl.isContextLost() || i.height > gl.getParameter(gl.MAX_TEXTURE_SIZE)) { c.st[l] = 3; return; }
    const t = gl.createTexture(); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB8, gl.RGB, gl.UNSIGNED_BYTE, i); gl.generateMipmap(gl.TEXTURE_2D); t.b = i.width * i.height * 5.33; i.close();
    for (const [a, b] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_MAX_LEVEL, 5]]) gl.texParameteri(gl.TEXTURE_2D, a, b); if (this.ani) gl.texParameterf(gl.TEXTURE_2D, this.ani.TEXTURE_MAX_ANISOTROPY_EXT, 6); c.tx[l] = t; c.st[l] = 2;
  }
  draw(map, common, low) {
    const gl = this.gl, { e, f, r, u, foc, tz } = map.v, cam = map.cam, flat = cam.p < .3, al = Math.max(Math.min(1, (cam.p - .08) / .22), Math.min(1, (2600 - cam.d) / 700)); this.on = al > 0 && cam.d < 16000; if (!this.on) return;
    const hw = map.w / 2 / foc, hh = map.h / 2 / foc, kx = Math.hypot(1, hw), ky = Math.hypot(1, hh), k = foc * [1, .7, .45][low] * (this.small || low ? 1 : Math.max(1, Math.min(1.7, map.k))), near = [k / 1.5, k / .75], far = this.small ? 2600 + cam.d : 1e9, lat = [];
    for (const c of this.cells) {
      const z = (c.z0 + c.z1) / 2, R = Math.hypot(142, (c.z1 - c.z0) / 2), a = c.x - e[0], b = c.y - e[1], h = z - e[2], w = a * f[0] + b * f[1] + h * f[2], sx = a * r[0] + b * r[1], sy = a * u[0] + b * u[1] + h * u[2];
      c.d = Math.hypot(Math.max(0, Math.abs(a) - 100), Math.max(0, Math.abs(b) - 100), Math.max(0, e[2] - (flat ? tz : c.z1))); if (w < -R || Math.abs(sx) - w * hw > R * kx || Math.abs(sy) - w * hh > R * ky || c.d > far) continue; lat.push(c);
    }
    lat.sort((a, b) => a.d - b.d); if (this.small && lat.length > 130) lat.length = 130; this.t++;
    gl.useProgram(this.p); common({ u: this.u }); gl.uniform1i(this.u.q, 0); gl.uniform1i(this.u.mu, 3); gl.uniform1i(this.u.hm, 4); gl.uniform1f(this.u.hk, this.hm && low < 2 ? 1 : 0); if (this.hm) { gl.activeTexture(gl.TEXTURE4); gl.bindTexture(gl.TEXTURE_2D, this.hm); gl.uniform4f(this.u.hb, ...this.hb); } gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_2D, map.tex); gl.uniform1f(this.u.lit, Math.min(1, .25 + cam.p)); gl.uniformMatrix4fv(this.u.m, false, map.m); gl.uniform1f(this.u.al, al); gl.activeTexture(gl.TEXTURE0); let used = 0, terv = 0; const max = this.small ? 5 : 8;
    // előbb mindenhol a ház és a kis kép, csak utána a közeli éles képek
    const kell = (c, l) => { if (!c.st[l] && this.busy < max) { c.st[l] = 1; this.job(async () => { try { await this.tex(c, l); } finally { if (c.st[l] === 1) c.st[l] = 0; } }); } };
    for (const c of lat) {
      let want = c.hd && c.d < k / 3.2 && !this.small ? 3 : c.d < near[0] && !this.small ? 0 : c.d < near[1] ? 1 : 2; c.seen = this.t;
      // a keretbe férő legközelebbi részek kapják a legélesebb képet, a többi a közepeset
      if (want !== 2) { const s = c.tx[2]?.b || 24e5; if (want === 0 && terv + s * 16 > this.keret * .8) want = 1; if (want === 1 && terv + s * 4 > this.keret * .95) want = 2; terv += s * [16, 4, 0, 64][want]; }
      if (!c.bin && this.busy < max) { c.bin = 1; this.job(async () => { try { await this.mesh(c); } finally { if (c.bin === 1) c.bin = 0; } }); }
      kell(c, 2); c.want = want;
      const l = [want, 0, 1, 2, 3].find((i) => c.tx[i]); if (l === undefined || c.bin !== 2) continue; used += c.tx[l].b; c.use = l; gl.bindTexture(gl.TEXTURE_2D, c.tx[l]); gl.uniform2f(this.u.c, c.x, c.y); gl.bindVertexArray(c.va); gl.drawElements(gl.TRIANGLES, c.ni, c.it, 0);
    }
    for (const c of lat) if (c.want !== 2 && used < this.keret) kell(c, c.want);
    gl.bindVertexArray(null); this.count = lat.length;
    // telefonon a kis képekből is csak a legutóbb látott 160 rész marad
    if (this.small) { const k = this.cells.filter((c) => c.tx[2]); if (k.length > 160) k.sort((a, b) => (a.seen || 0) - (b.seen || 0)).slice(0, k.length - 160).forEach((c) => { if (c.seen === this.t) return; gl.deleteTexture(c.tx[2]); c.tx[2] = null; c.st[2] = 0; }); }
    // ami rég nem kellett, annak az éles képe felszabadul
    let sum = 0; const all = []; for (const c of this.cells) for (const l of [0, 1, 3]) if (c.tx[l]) { sum += c.tx[l].b; all.push([c.seen === this.t && c.use === l ? 1e9 : (c.seen || 0) - (l ? 0 : .5), c, l]); }
    if (sum > this.keret) { all.sort((a, b) => a[0] - b[0]); for (const [s, c, l] of all) { if (sum <= this.keret || s === 1e9) break; sum -= c.tx[l].b; gl.deleteTexture(c.tx[l]); c.tx[l] = null; c.st[l] = 0; } }
  }
  get ready() { return !this.busy; }
}
