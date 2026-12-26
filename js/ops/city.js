/* A 3D-s város: háztestek, homlokzatok, vetett árnyék, fák, utcafények, égbolt.
   A TacMap (map3d.js) hívja; minden modell kódból készül, külső modellfájl nincs. */
import { EX, inReal, real, realAt, heightAt, inMap, loadHouses, ears, roads, dist } from "./geo.js?v=114";
import { CAL } from "./const.js?v=114";

const SUN = [.522, .58, .625];                       // a műholdkép árnyékaival egyező irány
const F = (n) => n.toFixed(6);

/* ---- közös árnyaló részek ---- */
export const COMMON = `
uniform float mode;uniform vec3 eye;uniform vec4 fogp;uniform highp sampler2DShadow sm;uniform mat4 lm;uniform float shOn;
const vec3 SUN=vec3(${SUN.map(F).join(",")});
float h21(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y);}
bool night(){return mode>.5&&mode<1.5;}
vec3 sky(vec3 d){float e=max(d.z,0.);if(mode>1.5)return mix(vec3(.05,.06,.075),vec3(.02,.026,.036),sqrt(e));
 if(night()){vec3 c=mix(vec3(.060,.066,.105),vec3(.012,.018,.04),pow(e,.42));return c+vec3(.13,.075,.035)*exp(-e*14.)*.42;}
 vec3 c=mix(vec3(.70,.77,.84),vec3(.20,.38,.66),pow(e,.5));float s=max(dot(d,SUN),0.);return c+vec3(1.,.82,.55)*(pow(s,8.)*.12+pow(s,400.)*2.);}
float shade(vec3 P,vec3 N){if(shOn<.5)return 1.;vec4 q=lm*vec4(P+N*1.1,1.);vec3 c=q.xyz*.5+.5;if(any(lessThan(c,vec3(.002)))||any(greaterThan(c,vec3(.998))))return 1.;
 float t=1./float(textureSize(sm,0).x),s=0.;for(int i=-1;i<2;i++)for(int j=-1;j<2;j++)s+=texture(sm,vec3(c.xy+vec2(i,j)*t*1.1,c.z-.0007));s/=9.;vec2 b=min(c.xy,1.-c.xy);return mix(1.,s,smoothstep(0.,.06,min(b.x,b.y)));}
vec3 fogged(vec3 c,vec3 P){vec3 v=P-eye;float d=length(v),f=1.-exp(-pow(max(0.,d-fogp.x)/fogp.y,1.35));vec3 dir=v/d;return mix(c,sky(vec3(dir.xy,max(dir.z,0.)+.015)),clamp(f,0.,fogp.z));}
vec3 tone(vec3 c){c=max(c,0.);return clamp((c*(2.35*c+.08))/(c*(2.2*c+.62)+.10),0.,1.);}
`;

const VS = `#version 300 es
precision highp float;layout(location=0)in vec3 p;layout(location=1)in vec4 n;layout(location=2)in vec4 w;layout(location=3)in vec4 c;layout(location=4)in vec4 k;
uniform mat4 m;uniform float up;out vec3 P;out vec3 N;out vec2 U;flat out vec2 D;flat out vec4 C;flat out vec4 K;
void main(){P=vec3(p.xy,p.z-w.y*.1*(1.-up));N=n.xyz;U=w.xy*.1;D=w.zw*.1;C=c;K=k*255.;gl_Position=m*vec4(P,1.);}`;

/* K: x stílus (0 üvegtorony, 1 ablaksávos, 2 pillérek, 3 kis ház, 10 lapostető fotóval, 11 sima anyag, 12 tetőcserép, 13 fény), y,z véletlen */
const FS = `#version 300 es
precision highp float;precision highp int;in vec3 P;in vec3 N;in vec2 U;flat in vec2 D;flat in vec4 C;flat in vec4 K;out vec4 o;uniform sampler2D q;${COMMON}
float band(float x,float a,float b,float w){return smoothstep(a-w,a+w,x)*(1.-smoothstep(b-w,b+w,x));}
void main(){
 vec3 n=normalize(N),V=normalize(P-eye),base=C.rgb*C.rgb;float st=floor(K.x+.5),sd=K.y/255.,sd2=K.z/255.,sh=shade(P,n),glow=0.;vec3 em=vec3(0.);float gl=0.;vec3 rn=n;float ao=1.;
 if(st<4.){
  float fh=st<.5?3.9:st>2.5?3.1:3.5,cw=st<.5?1.9:st<1.5?3.2:st<2.5?2.7:3.6,nc=max(1.,floor(D.x/cw+.5)),nf=max(1.,floor(D.y/fh+.5));
  float cu=U.x/max(D.x,.1)*nc,fv=U.y/D.y*nf;vec2 id=vec2(floor(cu),floor(fv)),f=vec2(fract(cu),fract(fv));vec2 aw=vec2(fwidth(cu),fwidth(fv));float far=clamp(max(aw.x,aw.y)*1.5-.35,0.,1.);aw=clamp(aw,.004,.5);
  float win,av;vec3 wall=base;
  if(st<.5){win=band(f.x,.05,.95,aw.x)*band(f.y,.20,.985,aw.y);av=.70;wall=mix(vec3(.16,.18,.21),base*.55,.45);if(sd>.6)wall=mix(wall,base,.6);float fin=mod(id.x,4.);win*=1.-.8*(1.-smoothstep(.10,.10+aw.x*2.,f.x))*step(fin,.5)*(1.-far);}
  else if(st<1.5){win=band(f.y,.34,.86,aw.y)*mix(1.,band(f.x,.03,.97,aw.x),.8);av=.5;wall=mix(base,vec3(dot(base,vec3(.33))),.3);}
  else if(st<2.5){win=band(f.x,.2,.8,aw.x)*band(f.y,.16,.86,aw.y);av=.42;wall=base;}
  else{win=band(f.x,.3,.7,aw.x)*band(f.y,.32,.78,aw.y);av=.18;wall=mix(base,vec3(.62,.57,.5),.35);}
  if(D.x<2.4){win=0.;av=0.;}
  float street=st<2.5&&D.y>7.&&U.y<4.3?1.:0.;if(street>.5){float s2=U.x/5.2,ss=fract(s2);win=band(ss,.06,.94,clamp(fwidth(s2),.004,.5))*band(U.y,.5,3.5,.12);av=.72;id=vec2(floor(s2),-3.);}
  float top=smoothstep(D.y-1.2,D.y-1.,U.y);win*=1.-top;
  win=mix(win,av*(1.-top),far);
  float r=h21(id+vec2(sd*91.,sd2*57.)),r2=h21(id.yx*1.7+sd*13.);
  wall*=.90+.16*vn(U*vec2(.35,.09)+sd*40.)+.05*(r2-.5)*(1.-far);wall*=1.-.18*smoothstep(.94,1.,f.y)*(1.-far);
  ao=mix(.55,1.,smoothstep(0.,9.,U.y));
  rn=normalize(n+vec3(r-.5,r2-.5,(r-.5)*.6)*.035*(1.-far));vec3 R=reflect(V,rn);R.z=abs(R.z)*.9+.02;
  vec3 env=sky(R);float hz=smoothstep(.16,.0,R.z-.10*vn(vec2(atan(R.y,R.x)*7.+sd*5.,1.)));env=mix(env,mix(vec3(.10,.115,.13),vec3(.26,.27,.28),vn(vec2(atan(R.y,R.x)*24.,R.z*30.)))*(night()?.12:1.),hz*.75);
  float fr=.16+.84*pow(1.-max(dot(-V,n),0.),4.);vec3 tint=st<.5?mix(vec3(.055,.085,.115),vec3(.05,.095,.095),sd2):vec3(.045,.06,.075);if(st<.5&&sd>.82)tint=vec3(.10,.075,.045);
  vec3 blind=mix(vec3(.30,.29,.26),vec3(.12,.12,.12),r2);vec3 inn=mix(tint,blind,step(.72,r)*.35*(1.-far)*step(f.y,.35+.6*r2));
  vec3 glass=inn*(.35+.65*sh)+mix(env,vec3(dot(env,vec3(.33))),.35)*(st<.5?.34+.66*fr:.16+.6*fr);
  float dif=max(dot(n,SUN),0.)*sh;vec3 amb=night()?vec3(.045,.055,.095):vec3(.66,.72,.80)*(.72+.28*n.z)+vec3(.20,.175,.14)*(1.-smoothstep(0.,40.,U.y));
  vec3 lit=wall*(amb*ao+(night()?vec3(.02,.03,.055):vec3(1.95,1.72,1.38))*dif);
  // ablakmélyedés árnyéka
  if(st>.5)glass*=1.-.45*smoothstep(.62,.86,f.y)*(1.-far);
  vec3 c=mix(lit,glass*(night()?.55:1.)*mix(.75,1.,ao),win);
  if(night()){float on=step(1.-(street>.5?.75:mix(.14,.46,sd2)),fract(r*7.13+floor(id.y*.5)*.13*step(.5,sd)));vec3 lc=mix(vec3(1.,.70,.36),vec3(.80,.90,1.),step(.66,fract(r2*3.7+sd)));float e=mix(on*(.35+.9*r2),mix(.14,.46,sd2)*.56,far);c+=lc*e*win*(street>.5?1.3:1.25);c+=wall*vec3(1.,.62,.30)*.55*exp(-U.y*.16);}
  if(mode>1.5){float g=max(1.-smoothstep(0.,aw.y*1.6,min(f.y,1.-f.y)),0.)*(1.-far)*.30,ed=1.-smoothstep(.0,.5,min(U.x,D.x-U.x));c=vec3(.075,.09,.115)*(.55+.6*max(dot(n,SUN),0.))+vec3(.72,.58,.28)*(g*.5+ed*.55+smoothstep(D.y-.7,D.y-.3,U.y)*.8);}
  o=vec4(tone(fogged(c,P)),1.);return;}
 if(st>12.5){vec3 c=C.rgb*(night()?2.6:.8+.35*max(dot(n,SUN),0.)*sh);o=vec4(tone(fogged(c,P)),1.);return;}
 vec3 a=base;
 if(st<10.5){vec2 t=vec2((${F(CAL.x0)}+P.x*${F(CAL.kx)})/${F(CAL.w)},(${F(CAL.y0)}-P.y*${F(CAL.ky)})/${F(CAL.h)});vec3 ph=texture(q,t).rgb;ph*=ph;float L=dot(ph,vec3(.3,.59,.11));ph=mix(ph,base*1.0,.35);ph*=max(1.,.10/max(L,.02)*.55);a=ph*(.86+.2*vn(P.xy*1.7)+.1*vn(P.xy*7.));vec2 pn=abs(fract(P.xy/7.)-.5);a*=1.-.07*smoothstep(.485,.5,max(pn.x,pn.y));}
 else if(st>11.5){float r=fract(dot(P.xy,vec2(n.y,-n.x))*.0+P.z*2.6);a*=.8+.3*smoothstep(.0,.5,r)*(1.-smoothstep(.6,1.,r));a*=.85+.3*vn(P.xy*2.);}
 float dif=max(dot(n,SUN),0.)*sh;vec3 amb=night()?vec3(.05,.06,.105):vec3(.52,.58,.66)*(.6+.4*n.z);vec3 c=a*(amb+(night()?vec3(.02,.03,.055):vec3(1.5,1.34,1.1))*dif);
 if(mode>1.5)c=vec3(.09,.105,.13)*(.6+.7*max(dot(n,SUN),0.))+a*.12;
 o=vec4(tone(fogged(c,P)),1.);}`;

const DVS = `#version 300 es
precision highp float;layout(location=0)in vec3 p;layout(location=2)in vec4 w;uniform mat4 m;uniform float up;void main(){gl_Position=m*vec4(p.xy,p.z-w.y*.1*(1.-up),1.);}`;
const DFS = `#version 300 es
precision mediump float;void main(){}`;

const TV = (depth) => `#version 300 es
precision highp float;layout(location=0)in vec4 p;layout(location=1)in vec3 n;layout(location=5)in vec4 i;uniform mat4 m;uniform float up;${depth ? "" : "out vec3 P;out vec3 N;flat out float S;out float W;"}
void main(){float a=i.w*6.2832,c=cos(a),s=sin(a),z=(.75+.6*fract(i.w*7.31))*mix(.25,1.,up);vec3 q=vec3(p.x*c-p.y*s,p.x*s+p.y*c,p.z)*z+i.xyz;${depth ? "" : "P=q;N=vec3(n.x*c-n.y*s,n.x*s+n.y*c,n.z);S=fract(i.w*13.7);W=p.w;"}gl_Position=m*vec4(q,1.);}`;
const TF = `#version 300 es
precision highp float;in vec3 P;in vec3 N;flat in float S;in float W;out vec4 o;${COMMON}
void main(){vec3 n=normalize(N);float lv=vn(P.xy*3.1+P.z*2.3),l2=vn(P.yx*8.7-P.z*7.1),nr=1.-smoothstep(150.,900.,length(P-eye));if(W<.5)n=normalize(n+vec3(lv-.5,l2-.5,vn(P.xz*5.3)-.35)*1.1*nr);
 vec3 a=W>.5?vec3(.17,.125,.085):mix(vec3(.085,.135,.038),vec3(.16,.19,.065),S)*mix(1.,.45+.55*lv+.55*l2,nr);float dif=max(dot(n,SUN)*.75+.25,0.)*shade(P,n);
vec3 c=a*((night()?vec3(.05,.06,.10):vec3(.46,.54,.60)*(.65+.35*n.z))+(night()?vec3(.02,.03,.05):vec3(1.9,1.75,1.25))*dif);if(night())c+=a*vec3(1.,.6,.28)*.25;if(mode>1.5)c=vec3(.05,.075,.07)*(.6+.6*n.z);o=vec4(tone(fogged(c,P)),1.);}`;

const LV = `#version 300 es
precision highp float;layout(location=0)in vec2 p;layout(location=5)in vec3 i;uniform mat4 m;uniform float gnd;uniform float asp;uniform float px;out vec2 u;out float f;
void main(){u=p;if(gnd>.5){gl_Position=m*vec4(i.xy+p*15.,i.z+.9,1.);f=clamp(1.6-gl_Position.w/3600.,0.,1.);}else{vec4 c=m*vec4(i.xy,i.z+8.,1.);float s=max(px,1.1*asp/c.w*1.);c.xy+=p*vec2(s/asp,s)*c.w;gl_Position=c;f=clamp(1.7-c.w/4200.,0.,1.);}}`;
const LF = `#version 300 es
precision highp float;in vec2 u;in float f;out vec4 o;uniform float gnd;void main(){float r=max(0.,1.-length(u));o=vec4(vec3(1.,.66,.33)*(gnd>.5?r*r*.30:pow(r,2.2)*.9)*f,0.);}`;

const SV = `#version 300 es
precision highp float;out vec2 u;void main(){u=vec2((gl_VertexID<<1)&2,gl_VertexID&2)*2.-1.;gl_Position=vec4(u,1.,1.);}`;
const SF = `#version 300 es
precision highp float;in vec2 u;out vec4 o;${COMMON}uniform vec3 cf;uniform vec3 cr;uniform vec3 cu;uniform vec2 tn;
void main(){vec3 d=normalize(cf+cr*u.x*tn.x+cu*u.y*tn.y);vec3 c=sky(vec3(d.xy,max(d.z,0.)));if(mode<1.5&&d.z>0.){float k=smoothstep(.48,.85,vn(d.xy/(d.z+.12)*1.1+3.)*.65+vn(d.xy/(d.z+.12)*3.2)*.35);c=mix(c,night()?vec3(.05,.05,.07):vec3(.93,.94,.96),k*.45*smoothstep(0.,.2,d.z));}o=vec4(tone(c),1.);}`;

/* ---- testek összerakása ---- */
class Mesh {
  constructor(cap = 60000) { this.cap = cap; this.n = 0; this.b = new ArrayBuffer(cap * 32); this.views(); }
  views() { this.f = new Float32Array(this.b); this.i8 = new Int8Array(this.b); this.u8 = new Uint8Array(this.b); this.u16 = new Uint16Array(this.b); }
  v(x, y, z, n, u, v, len, H, col, k) {
    if (this.n === this.cap) { const o = this.u8; this.cap *= 2; this.b = new ArrayBuffer(this.cap * 32); this.views(); this.u8.set(o); }
    const i = this.n++, a = i * 8, b = i * 32, s = i * 16 + 8; this.f[a] = x; this.f[a + 1] = y; this.f[a + 2] = z;
    this.i8[b + 12] = n[0] * 127; this.i8[b + 13] = n[1] * 127; this.i8[b + 14] = n[2] * 127;
    this.u16[s] = Math.max(0, u * 10); this.u16[s + 1] = Math.max(0, v * 10); this.u16[s + 2] = len * 10; this.u16[s + 3] = H * 10;
    this.u8[b + 24] = col[0]; this.u8[b + 25] = col[1]; this.u8[b + 26] = col[2]; this.u8[b + 28] = k[0]; this.u8[b + 29] = k[1]; this.u8[b + 30] = k[2];
  }
  quad(a, b, c, d, n, uv, len, H, col, k) { [a, b, c, a, c, d].forEach((q, i) => { const j = [0, 1, 2, 0, 2, 3][i]; this.v(q[0], q[1], q[2], n, uv[j][0], uv[j][1], len, H, col, k); }); }
  /* fal: p körüljárása óramutató szerinti, g a talaj, v0–v1 a talaj feletti magasság */
  walls(p, g, v0, v1, H, col, k, inward) {
    const n = p.length, total = p.reduce((s, q, i) => s + dist(q, p[(i + 1) % n]), 0), curved = n > 12; let run = 0;
    p.forEach((a, i) => { const b = p[(i + 1) % n], l = dist(a, b); if (l < .05) return; let nx = -(b[1] - a[1]) / l, ny = (b[0] - a[0]) / l; if (inward) { nx = -nx; ny = -ny; } const u0 = curved ? run : 0, L = curved ? total : l, A = [a[0], a[1], g + v0], B = [b[0], b[1], g + v0], C = [b[0], b[1], g + v1], D = [a[0], a[1], g + v1]; this.quad(A, B, C, D, [nx, ny, 0], [[u0, v0], [u0 + l, v0], [u0 + l, v1], [u0, v1]], L, H, col, k); run += l; });
  }
  top(p, z, v, col, k) { for (const i of ears(p)) this.v(p[i][0], p[i][1], z, [0, 0, 1], 0, v, 1, 1, col, k); }
  rim(p, q, z, v, col, k) { p.forEach((a, i) => { const j = (i + 1) % p.length, b = p[j]; this.quad([...a, z], [...b, z], [...q[j], z], [...q[i], z], [0, 0, 1], [[0, v], [0, v], [0, v], [0, v]], 1, 1, col, k); }); }
  box(c, w, d, ang, z, v0, h, col, k = [11, 0, 0]) { const s = Math.sin(ang), e = Math.cos(ang), p = [[-w, d], [w, d], [w, -d], [-w, -d]].map(([x, y]) => [c[0] + (x * e - y * s) / 2, c[1] + (x * s + y * e) / 2]); this.walls(p, z, v0, v0 + h, 1, col, k); this.top(p, z + v0 + h, v0 + h, col, k); }
  cyl(c, r, z, v0, h, col, k = [11, 0, 0], n = 14) { const p = ring(c, r, n); this.walls(p, z, v0, v0 + h, 1, col, k); this.top(p, z + v0 + h, v0 + h, col, k); }
  dome(c, r, z, v, col, k = [11, 0, 0], sq = 1) { const N = 20, M = 7; for (let j = 0; j < M; j++) for (let i = 0; i < N; i++) { const q = (I, J) => { const a = (-I / N) * 6.28318, e = (J / M) * 1.5708; return [Math.cos(a) * Math.cos(e), Math.sin(a) * Math.cos(e), Math.sin(e)]; }, P = [q(i, j), q(i + 1, j), q(i + 1, j + 1), q(i, j + 1)]; [0, 1, 2, 0, 2, 3].forEach((t) => { const e = P[t]; this.v(c[0] + e[0] * r, c[1] + e[1] * r, z + v + e[2] * r * sq, e, 0, v + e[2] * r, 1, 1, col, k); }); } }
  /* gerenda két pont között (z a talajhoz képest értendő magasság) */
  beam(a, b, g, t, col, k = [11, 0, 0]) { const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], l = Math.hypot(...d) || 1, f = d.map((v) => v / l), s = Math.abs(f[2]) > .9 ? [1, 0, 0] : [-f[1], f[0], 0], sl = Math.hypot(...s), r = s.map((v) => v / sl), u = [f[1] * r[2] - f[2] * r[1], f[2] * r[0] - f[0] * r[2], f[0] * r[1] - f[1] * r[0]], h = t / 2, q = (e, i, j) => [e[0] + r[0] * i * h + u[0] * j * h, e[1] + r[1] * i * h + u[1] * j * h, e[2] + r[2] * i * h + u[2] * j * h]; [[1, 1, 1, -1, r], [-1, -1, -1, 1, r.map((v) => -v)], [-1, 1, 1, 1, u], [1, -1, -1, -1, u.map((v) => -v)]].forEach(([i, j, i2, j2, n]) => { [q(a, i, j), q(b, i, j), q(b, i2, j2), q(a, i, j), q(b, i2, j2), q(a, i2, j2)].forEach((p) => this.v(p[0], p[1], g + p[2], n, 0, p[2], 1, 1, col, k)); }); }
}
const ring = (c, r, n) => Array.from({ length: n }, (_, i) => [c[0] + r * Math.cos((-i / n) * 6.28318), c[1] + r * Math.sin((-i / n) * 6.28318)]);
const area = (p) => Math.abs(p.reduce((s, a, i) => { const b = p[(i + 1) % p.length]; return s + a[0] * b[1] - b[0] * a[1]; }, 0) / 2);
const mid = (p) => p.reduce((s, q) => [s[0] + q[0] / p.length, s[1] + q[1] / p.length], [0, 0]);
const inside = (p, q) => { let c = false; for (let i = 0, j = p.length - 1; i < p.length; j = i++) if (p[i][1] > q[1] !== p[j][1] > q[1] && q[0] < ((p[j][0] - p[i][0]) * (q[1] - p[i][1])) / (p[j][1] - p[i][1]) + p[i][0]) c = !c; return c; };
/* behúzás d méterrel: az élek párhuzamos eltolása */
function inset(p, d) { const n = p.length, L = p.map((a, i) => { const b = p[(i + 1) % n], l = dist(a, b) || 1, nx = (b[1] - a[1]) / l, ny = -(b[0] - a[0]) / l; return [a[0] + nx * d, a[1] + ny * d, (b[0] - a[0]) / l, (b[1] - a[1]) / l]; }); return p.map((q, i) => { const a = L[(i + n - 1) % n], b = L[i], k = a[2] * b[3] - a[3] * b[2]; if (Math.abs(k) < .02) return [b[0], b[1]]; const t = ((b[0] - a[0]) * b[3] - (b[1] - a[1]) * b[2]) / k; return [a[0] + a[2] * t, a[1] + a[3] * t]; }); }
const mix = (a, b, t) => a.map((v, i) => Math.round(v + (b[i] - v) * t));

function tower(M, b, rnd) {
  const { p, h } = b, g = Math.min(...p.map((q) => heightAt(q[0], q[1]))) * EX - .5, up = Math.max(...p.map((q) => heightAt(q[0], q[1]))) * EX - g, A = area(p), rad = Math.sqrt(A / Math.PI), H = h + up, sd = [(rnd() * 255) | 0, (rnd() * 255) | 0];
  let col = b.c; const L = col[0] * .3 + col[1] * .59 + col[2] * .11, pal = [[196, 188, 172], [172, 170, 166], [205, 200, 190], [168, 142, 118], [150, 118, 98], [188, 176, 150], [140, 146, 152]];
  col = mix(col.map((v) => Math.min(225, (v * 165) / Math.max(60, L))), pal[(rnd() * pal.length) | 0], .6);
  const glass = h > 62 ? rnd() < .72 : h > 28 ? rnd() < .28 : false, st = h < 10 ? 3 : glass ? 0 : rnd() < .45 ? 1 : 2, k = [st, ...sd], met = [150, 154, 158];
  const cap = (q, v, eq) => {                          // attika, tető, gépészet
    const pr = q.length > 12 || area(q) < 60 ? .8 : 1.1, i = inset(q, .45); M.walls(q, g, v, v + pr, 1, mix(col, [90, 90, 90], .25), [11, 0, 0]); M.rim(q, i, g + v + pr, v + pr, mix(col, [235, 235, 230], .4), [11, 0, 0]); M.walls(i, g, v, v + pr, 1, mix(col, [70, 70, 70], .3), [11, 0, 0], true); M.top(i, g + v + .02, v, col, [10, 0, 0]);
    if (!eq || M.small) return; const a = area(q), e = q.reduce((m, r, j) => { const s = q[(j + 1) % q.length], l = dist(r, s); return l > m[0] ? [l, Math.atan2(s[1] - r[1], s[0] - r[0])] : m; }, [0, 0])[1], X = q.map((r) => r[0]), Y = q.map((r) => r[1]), x0 = Math.min(...X), x1 = Math.max(...X), y0 = Math.min(...Y), y1 = Math.max(...Y);
    const want = Math.min(9, Math.round(a / 190)), safe = inset(q, 3); for (let t = 0, n = 0; t < want * 4 && n < want; t++) { const c = [x0 + (x1 - x0) * rnd(), y0 + (y1 - y0) * rnd()]; if (!inside(safe, c)) continue; n++; const z = rnd(); if (z < .12 && h < 45) M.cyl(c, 1.5 + rnd(), g, v, 2.6 + rnd() * 1.5, [120, 105, 88]); else if (z < .4) { M.box(c, 1.8, 1.8, e, g, v, 1.3, met); M.cyl(c, .7, g, v + 1.3, .25, [60, 62, 64], undefined, 10); } else M.box(c, 2.4 + rnd() * 4, 2 + rnd() * 2.4, e, g, v, 1.6 + rnd() * 1.6, mix(met, [205, 205, 200], rnd() * .7)); }
    if (a > 420 && h > 14) { const c = mid(q); if (inside(safe, c)) M.box(c, Math.min(9, rad * .5), Math.min(6, rad * .35), e, g, v, 3.4, mix(col, [120, 120, 120], .3)); }
  };
  // kis ház nyeregtetővel
  if (h < 11 && p.length === 4 && A < 420 && b.c[0] > b.c[2] * 1.12) {
    const l1 = dist(p[0], p[1]), l2 = dist(p[1], p[2]), q = l1 >= l2 ? p : [p[1], p[2], p[3], p[0]], w = Math.min(l1, l2), rise = w * .24, e = inset(q, -.7), z = g + H, m1 = [(q[0][0] + q[3][0]) / 2, (q[0][1] + q[3][1]) / 2], m2 = [(q[1][0] + q[2][0]) / 2, (q[1][1] + q[2][1]) / 2], t = Math.min(.42, (w * .5) / dist(m1, m2)), r1 = [m1[0] + (m2[0] - m1[0]) * t, m1[1] + (m2[1] - m1[1]) * t, z + rise], r2 = [m2[0] + (m1[0] - m2[0]) * t, m2[1] + (m1[1] - m2[1]) * t, z + rise], E = e.map((x) => [...x, z - .15]), tile = mix(b.c, [168, 92, 62], .55);
    M.walls(q, g, 0, H, H, mix(col, [226, 214, 194], .5), k);
    const f = (...t) => { const [a, bb, c] = t, u = [bb[0] - a[0], bb[1] - a[1], bb[2] - a[2]], v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]]; let n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]; const l = Math.hypot(...n) || 1; n = n.map((x) => x / l); if (n[2] < 0) n = n.map((x) => -x); t.forEach((x) => M.v(x[0], x[1], x[2], n, 0, x[2] - g, 1, 1, tile, [12, 0, 0])); };
    f(E[0], E[1], r2); f(E[0], r2, r1); f(E[2], E[3], r1); f(E[2], r1, r2); f(E[3], E[0], r1); f(E[1], E[2], r2); return;
  }
  if (h === 290) {                                      // Maze Bank torony: lépcsős, bordázott kőtorony koronával
    const c = mid(p), stone = [214, 206, 190], K = [2, 60, 150], tier = [[27, 0, 172], [24.5, 172, 226], [21, 226, 262], [16.5, 262, 284], [11, 284, 296]];
    for (const [R, a, b2] of tier) { const q = ring(c, R, 24); M.walls(q, g, a, b2, 296, stone, K); M.walls(ring(c, R + .5, 24), g, b2 - 2.2, b2 + 1, 1, [236, 230, 216], [11, 0, 0]); M.top(ring(c, R + .5, 24), g + b2 + 1, b2 + 1, [200, 196, 186], [11, 0, 0]); for (let i = 0; i < 12; i++) { const t = (i / 12) * 6.28318, x = c[0] + Math.cos(t) * R, y = c[1] + Math.sin(t) * R; M.beam([x, y, a], [x, y, b2 + 3], g, 1.5, [230, 224, 210]); } M.beam([c[0] + R, c[1], b2 + 1], [c[0] + R, c[1], b2 + 2], g, .4, [255, 210, 140], [13, 0, 0]); }
    for (let i = 0; i < 48; i++) { const t = (i / 48) * 6.28318, u = ((i + 1) / 48) * 6.28318; M.beam([c[0] + Math.cos(t) * 11.7, c[1] + Math.sin(t) * 11.7, 297.4], [c[0] + Math.cos(u) * 11.7, c[1] + Math.sin(u) * 11.7, 297.4], g, .5, [255, 205, 130], [13, 0, 0]); }
    M.cyl(c, 9, g, 297, .5, [70, 74, 80], undefined, 24); M.beam([c[0], c[1], 297], [c[0], c[1], 322], g, .8, [210, 210, 214]); M.beam([c[0], c[1], 322], [c[0], c[1], 324], g, 1.6, [255, 60, 40], [13, 0, 0]);
    for (const [w, d, z] of [[78, 78, 9], [66, 66, 14]]) { const q = ring(c, w / 2, 24); M.walls(q, g, 0, z, z, stone, [2, 60, 150]); M.top(q, g + z, z, [206, 200, 188], [11, 0, 0]); }
    return;
  }
  if (h > 66 && A > 380) {                              // torony: talapzat, törzs, visszalépő korona
    const pod = Math.min(16, H * .12), body = inset(p, Math.min(2.2, rad * .1)), crown = rnd(), c1 = H * (.80 + rnd() * .08), c2 = H * .94;
    M.walls(p, g, 0, pod, pod, mix(col, [150, 145, 138], .4), [2, ...sd]); cap(p, pod, false);
    if (crown < .3) { M.walls(body, g, pod, H, H, col, k); cap(body, H, true); }
    else { const t1 = inset(body, rad * .16), t2 = inset(body, rad * .34); M.walls(body, g, pod, c1, H, col, k); cap(body, c1, false); M.walls(t1, g, c1, crown < .65 ? H : c2, H, col, k); cap(t1, crown < .65 ? H : c2, crown < .65); if (crown >= .65) { M.walls(t2, g, c2, H, H, col, k); cap(t2, H, false); } }
    const c = mid(body); if (inside(body, c)) { const mh = 10 + rnd() * h * .12; M.beam([c[0], c[1], H], [c[0], c[1], H + mh], g, .7, [190, 190, 195]); M.beam([c[0], c[1], H + mh], [c[0], c[1], H + mh + 1.4], g, 1.4, [255, 60, 40], [13, 0, 0]); }
    return;
  }
  M.walls(p, g, 0, H, H, col, k); cap(p, H, A > 120);
}

/* ---- nevezetes épületek ---- */
function landmarks(M) {
  const G = (x, y) => heightAt(x, y) * EX, W = [236, 232, 222], CU = [92, 128, 116];
  { // Galileo csillagvizsgáló
    const x = -407, y = 1093, a = -.07, g = Math.max(G(x, y), G(x - 30, y), G(x + 30, y), G(x, y - 25)) + .5, k = [2, 90, 40], c = [232, 222, 202], e = [Math.cos(a), Math.sin(a)], q = (u, v) => [x + e[0] * u - e[1] * v, y + e[1] * u + e[0] * v], T = [214, 204, 184];
    const slab = (u, v, w, d, h, col, kk) => { const p = [[-w, d], [w, d], [w, -d], [-w, -d]].map(([m, n]) => q(u + m / 2, v + n / 2)); M.walls(p, g, 0, h, h, col, kk); const o = inset(p, -.5); M.walls(o, g, h - .9, h + .8, 1, T, [11, 0, 0]); M.top(o, g + h + .8, h + .8, T, [11, 0, 0]); M.walls(o, g, -14, 0, 1, T, [11, 0, 0]); };
    slab(0, 0, 58, 17, 10, c, k); slab(0, -10, 22, 30, 11.5, c, k); slab(0, 8, 14, 7, 13.5, c, k);
    const rot = (u, v, R, h, n) => { const o = q(u, v); M.cyl(o, R + .8, g, -14, 14, T, [11, 0, 0], 28); M.walls(ring(o, R, 28), g, 0, h, h, c, k); M.walls(ring(o, R + .5, 28), g, h - 1, h + .7, 1, T, [11, 0, 0]); M.top(ring(o, R + .5, 28), g + h + .7, h + .7, T, [11, 0, 0]); M.dome(o, R * .94, g, h + .6, CU, [11, 0, 0], .96); M.beam([...o, h + R * .9], [...o, h + R * .9 + 3], g, .4, [220, 214, 200]); for (let i = 0; i < n; i++) { const t = (i / n) * 6.28318; M.beam([o[0] + Math.cos(t) * R, o[1] + Math.sin(t) * R, 0], [o[0] + Math.cos(t) * R, o[1] + Math.sin(t) * R, h], g, .9, [240, 232, 214]); } };
    rot(-29, 0, 7.5, 11, 14); rot(29, 0, 7.5, 11, 14); rot(0, -25, 13, 15, 20);
  }
  { // Del Perro óriáskerék
    const x = -1631, y = -1139, g = G(x, y) + 4, a = .62, R = 17, z = 21, e = [Math.cos(a), Math.sin(a)], s = [-e[1], e[0]], N = 24, P = (i, r, o) => { const t = (i / N) * 6.28318; return [x + e[0] * Math.cos(t) * r + s[0] * o, y + e[1] * Math.cos(t) * r + s[1] * o, z + Math.sin(t) * r]; };
    for (const o of [-1.4, 1.4]) { for (let i = 0; i < N; i++) { M.beam(P(i, R, o), P(i + 1, R, o), g, .5, W); M.beam(P(i, R * .72, o), P(i + 1, R * .72, o), g, .25, W); if (i % 2 === 0) M.beam(P(i, 0, o), P(i, R, o), g, .28, W); } for (const q of [-1, 1]) M.beam([x + s[0] * o * 2, y + s[1] * o * 2, z], [x + e[0] * q * 9 + s[0] * o * 3, y + e[1] * q * 9 + s[1] * o * 3, 0], g, .9, [200, 204, 210]); }
    for (let i = 0; i < N; i += 2) { const q = P(i, R, 0); M.box([q[0], q[1]], 2, 2, a, g, q[2] - 2.4, 2, i % 4 ? [196, 60, 48] : [54, 104, 178]); M.beam(P(i, R, 1.5), P(i + .18, R, 1.5), g, .6, [255, 190, 90], [13, 0, 0]); }
  }
  { // VINEWOOD felirat
    const L = { V: [[0, 1, .5, 0], [.5, 0, 1, 1]], I: [[.5, 0, .5, 1]], N: [[0, 0, 0, 1], [0, 1, 1, 0], [1, 0, 1, 1]], E: [[0, 0, 0, 1], [0, 1, 1, 1], [0, .5, .8, .5], [0, 0, 1, 0]], W: [[0, 1, .25, 0], [.25, 0, .5, .8], [.5, .8, .75, 0], [.75, 0, 1, 1]], O: [[0, 0, 0, 1], [0, 1, 1, 1], [1, 1, 1, 0], [1, 0, 0, 0]], D: [[0, 0, 0, 1], [0, 1, .7, 1], [.7, 1, 1, .7], [1, .7, 1, .3], [1, .3, .7, 0], [.7, 0, 0, 0]] };
    [..."VINEWOOD"].forEach((ch, i) => { const x0 = 650 + i * 16.5, y0 = 1204 - i * 1.9, g = G(x0 + 5, y0) + 2; for (const [a, b, c, d] of L[ch]) M.beam([x0 + a * 10.5, y0 - a * 1.2, b * 14], [x0 + c * 10.5, y0 - c * 1.2, d * 14], g, 2, [246, 244, 236], [13, 0, 0]); for (const q of [.15, .85]) M.beam([x0 + q * 10.5, y0 + 5, -8], [x0 + q * 10.5, y0 + 1, 10], g, .4, [120, 120, 122]); });
  }
}

/* ---- fák ---- */
function treeMeshes() {
  const out = [], tri = (a, P, w, soft) => { for (let i = 0; i < P.length; i += 3) { const [p, q, r] = [P[i], P[i + 1], P[i + 2]], u = q.map((v, j) => v - p[j]), v = r.map((x, j) => x - p[j]); let n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]; const l = Math.hypot(...n) || 1; n = n.map((x) => x / l); for (const e of [p, q, r]) { const m = soft ? soft(e) : n; a.push(...e, w, ...m); } } };
  const trunk = (a, r, h) => { for (let i = 0; i < 5; i++) { const t = (k, z, R) => [Math.cos((k / 5) * 6.283) * R, Math.sin((k / 5) * 6.283) * R, z]; tri(a, [t(i, -1, r), t(i + 1, -1, r), t(i + 1, h, r * .6), t(i, -1, r), t(i + 1, h, r * .6), t(i, h, r * .6)], 1); } };
  const blob = (a, c, R, sq) => { const N = 8, K = 5, q = (i, j) => { const t = (i / N) * 6.283, e = (j / K - .5) * 3.1416, w = 1 + .16 * Math.sin(i * 2.4 + j * 1.7 + c[0]); return [c[0] + Math.cos(t) * Math.cos(e) * R * w, c[1] + Math.sin(t) * Math.cos(e) * R * w, c[2] + Math.sin(e) * R * sq * w]; }, s = (p) => { const n = [p[0] - c[0], p[1] - c[1], (p[2] - c[2]) / sq], l = Math.hypot(...n) || 1; return n.map((v) => v / l); }; for (let j = 0; j < K; j++) for (let i = 0; i < N; i++) tri(a, [q(i, j), q(i + 1, j), q(i + 1, j + 1), q(i, j), q(i + 1, j + 1), q(i, j + 1)], 0, s); };
  const A = []; trunk(A, .32, 3.4); blob(A, [0, 0, 5.6], 2.9, .85); blob(A, [1.5, .7, 4.7], 1.9, .8); blob(A, [-1.3, -.9, 4.9], 2, .8); out.push(A);
  const B = []; trunk(B, .26, 11); for (let i = 0; i < 11; i++) { const a = i * .5712, c = Math.cos(a), s = Math.sin(a), w = .42, q = (r, z, o) => [c * r - s * o, s * r + c * o, z]; const k = i % 2 ? .5 : 0; tri(B, [q(0, 11, -w * .4), q(1.8, 12 + k, -w), q(1.8, 12 + k, w), q(0, 11, -w * .4), q(1.8, 12 + k, w), q(0, 11, w * .4), q(1.8, 12 + k, -w), q(3.9, 10.4 + k, 0), q(1.8, 12 + k, w)], 0, () => [c * .4, s * .4, .8]); } out.push(B);
  return out;
}

export class City {
  constructor(gl, small, redraw) {
    this.gl = gl; this.small = small; this.redraw = redraw; this.size = small ? 1024 : 3072; this.ready = false; this.low = 0; // low: 0 teljes, 1 kevesebb fa, 2 árnyék nélkül
    const P = (v, f, names) => { const p = gl.createProgram(); for (const [t, s] of [[gl.VERTEX_SHADER, v], [gl.FRAGMENT_SHADER, f]]) { const o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o); if (!gl.getShaderParameter(o, gl.COMPILE_STATUS) && !gl.isContextLost()) console.error("3D-árnyaló:", gl.getShaderInfoLog(o)); gl.attachShader(p, o); } gl.linkProgram(p); return { p, u: Object.fromEntries(names.map((n) => [n, gl.getUniformLocation(p, n)])) }; }, C = ["mode", "eye", "fogp", "sm", "lm", "shOn", "m", "up", "q"];
    this.P = { b: P(VS, FS, C), d: P(DVS, DFS, ["m", "up"]), t: P(TV(0), TF, C), td: P(TV(1), DFS, ["m", "up"]), l: P(LV, LF, ["m", "gnd", "asp", "px"]), s: P(SV, SF, [...C, "cf", "cr", "cu", "tn"]) };
    this.sm = gl.createTexture(); gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, this.sm); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, this.size, this.size);
    for (const [a, b] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE], [gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL]]) gl.texParameteri(gl.TEXTURE_2D, a, b);
    this.fb = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, this.fb); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, this.sm, 0); gl.drawBuffers([gl.NONE]); gl.readBuffer(gl.NONE); gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.activeTexture(gl.TEXTURE0);
    this.va0 = gl.createVertexArray();
    loadHouses().then((d) => { if (!gl.isContextLost()) this.build(d); }).catch(() => {});
  }
  build({ list, trees, fak }) {
    list = list.filter((b) => { const n = b.p.length; return !inReal(b.p.reduce((s, q) => s + q[0], 0) / n, b.p.reduce((s, q) => s + q[1], 0) / n); });
    const gl = this.gl, M = new Mesh(this.small ? 260000 : 600000); M.small = this.small; let s = 20261225; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
    list.forEach((b) => tower(M, b, rnd)); landmarks(M); this.n = M.n;
    this.va = gl.createVertexArray(); gl.bindVertexArray(this.va); gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Uint8Array(M.b, 0, M.n * 32), gl.STATIC_DRAW);
    [[0, 3, gl.FLOAT, 0, 0], [1, 4, gl.BYTE, 1, 12], [2, 4, gl.UNSIGNED_SHORT, 0, 16], [3, 4, gl.UNSIGNED_BYTE, 1, 24], [4, 4, gl.UNSIGNED_BYTE, 1, 28]].forEach(([i, n, t, z, o]) => { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, n, t, !!z, 32, o); });
    // takarás-rács a vonalakhoz: 12 m-es cellánként a legmagasabb pont
    this.grid = new Map(); for (const b of list) { const X = b.p.map((q) => q[0]), Y = b.p.map((q) => q[1]), g = Math.min(...b.p.map((q) => heightAt(q[0], q[1]))) * EX + b.h; for (let x = Math.floor(Math.min(...X) / 12); x <= Math.max(...X) / 12; x++) for (let y = Math.floor(Math.min(...Y) / 12); y <= Math.max(...Y) / 12; y++) if (inside(b.p, [x * 12 + 6, y * 12 + 6])) { const k = x * 4096 + y; if (!(this.grid.get(k) > g)) this.grid.set(k, g); } }
    // fák cellánként rendezve
    const kinds = [[], []]; for (let i = 0; i < trees.length; i += 2) { if (this.small && i % 6) continue; const x = trees[i], y = trees[i + 1]; if (inReal(x, y)) continue; const r = rnd(), palm = y < 700 && (x < -900 ? r < .6 : r < .22); kinds[palm ? 1 : 0].push([x, y, heightAt(x, y) * EX - .3, rnd()]); }
    for (let i = 0; i < (fak ? fak.length : 0); i += 4) { if (this.small && i % 24) continue; kinds[fak[i + 3]].push([fak[i] / 10, fak[i + 1] / 10, fak[i + 2] / 10 - .3, rnd()]); }      // a felmért városban a fotókon ellenőrzött helyek
    this.trees = treeMeshes().map((m, j) => { const l = kinds[j], key = (t) => Math.floor(t[0] / 450) * 1000 + Math.floor(t[1] / 450); l.sort((a, b) => key(a) - key(b)); const cells = []; l.forEach((t, i) => { const k = key(t), c = cells.at(-1); if (c && c.k === k) c.n++; else cells.push({ k, i, n: 1, x: (Math.floor(t[0] / 450) + .5) * 450, y: (Math.floor(t[1] / 450) + .5) * 450 }); }); const va = gl.createVertexArray(); gl.bindVertexArray(va); gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(m), gl.STATIC_DRAW); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 28, 0); gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 28, 16); const ib = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, ib); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(l.flat()), gl.STATIC_DRAW); gl.enableVertexAttribArray(5); gl.vertexAttribDivisor(5, 1); return { va, ib, n: m.length / 7, cells }; });
    // utcalámpák az utak mentén
    const lamps = []; for (const e of roads().edges) { if (e.off) continue; const gap = [46, 38, 44][e.c] || 44, off = [9, 7, 5][e.c] || 5; let run = gap / 2, side = 1; for (let i = 1; i < e.p.length; i++) { const a = e.p[i - 1], b = e.p[i], l = dist(a, b); while (run < l) { const t = run / l, x = a[0] + (b[0] - a[0]) * t - ((b[1] - a[1]) / l) * off * side, y = a[1] + (b[1] - a[1]) * t + ((b[0] - a[0]) / l) * off * side; if (y < 700 || (x > 1300 && y > 3300 && y < 4100) || (y > 5850 && x < 400)) lamps.push(x, y, heightAt(x, y) * EX); side = -side; run += gap; } run -= l; } }
    this.lva = gl.createVertexArray(); gl.bindVertexArray(this.lva); gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0); gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(lamps), gl.STATIC_DRAW); gl.enableVertexAttribArray(5); gl.vertexAttribPointer(5, 3, gl.FLOAT, false, 0, 0); gl.vertexAttribDivisor(5, 1); this.ln = lamps.length / 3;
    gl.bindVertexArray(null); this.ready = true; this.redraw();
  }
  /* a képkocka közös adatai; map: TacMap */
  frame(map, on) {
    const { e, f, r, u } = map.v, c = map.cam, night = map.mode === 1; this.up = Math.max(0, Math.min(1, (c.p - .1) / .35)); this.show = this.ready && on && this.up > 0 && c.d < 14000;
    this.common = (P) => { const gl = this.gl; gl.uniform1f(P.u.mode, map.mode); gl.uniform3f(P.u.eye, ...e); gl.uniform4f(P.u.fogp, c.d * .9 + 500, (night ? 9000 : 8200) + c.d * 1.6, Math.min(1, c.p * 1.6) * .97, 0); gl.uniform1i(P.u.sm, 1); gl.uniformMatrix4fv(P.u.lm, false, this.lm); gl.uniform1f(P.u.shOn, this.show && this.low < 2 ? 1 : 0); };
    const R = Math.max(220, Math.min(3200, c.d * .85 + (c.p > 1.1 ? 500 : 0))), k = Math.min(1, Math.tan(Math.min(c.p, 1.3)) * .35), S = SUN, X = [-S[1], S[0], 0], xl = Math.hypot(X[0], X[1]); X[0] /= xl; X[1] /= xl; const Y = [S[1] * X[2] - S[2] * X[1], S[2] * X[0] - S[0] * X[2], S[0] * X[1] - S[1] * X[0]], tx = (2 * R) / this.size;
    const T = [c.x + Math.sin(c.b) * R * k, c.y + Math.cos(c.b) * R * k, map.v.tz], a = Math.round((T[0] * X[0] + T[1] * X[1]) / tx) * tx, b = Math.round((T[0] * Y[0] + T[1] * Y[1] + T[2] * Y[2]) / tx) * tx, d = T[0] * S[0] + T[1] * S[1] + T[2] * S[2], Z = R + 900;
    this.lm = new Float32Array([X[0] / R, Y[0] / R, -S[0] / Z, 0, X[1] / R, Y[1] / R, -S[1] / Z, 0, X[2] / R, Y[2] / R, -S[2] / Z, 0, -a / R, -b / R, d / Z, 1]); this.cam = { e, f, r, u, c, foc: map.v.foc, w: map.w, h: map.h };
  }
  shadows() {
    if (!this.show || this.low > 1) return; const gl = this.gl, key = this.lm.join() + this.up; if (key === this.last) return; this.last = key;
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, null); gl.bindFramebuffer(gl.FRAMEBUFFER, this.fb); gl.viewport(0, 0, this.size, this.size); gl.clear(gl.DEPTH_BUFFER_BIT); gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(1.5, 3);
    gl.useProgram(this.P.d.p); gl.uniformMatrix4fv(this.P.d.u.m, false, this.lm); gl.uniform1f(this.P.d.u.up, this.up); gl.bindVertexArray(this.va); gl.drawArrays(gl.TRIANGLES, 0, this.n);
    if (this.cam.c.d < 2600) { gl.useProgram(this.P.td.p); gl.uniformMatrix4fv(this.P.td.u.m, false, this.lm); gl.uniform1f(this.P.td.u.up, this.up); this.forest(1800); }
    gl.disable(gl.POLYGON_OFFSET_FILL); gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.bindTexture(gl.TEXTURE_2D, this.sm); gl.activeTexture(gl.TEXTURE0);
  }
  forest(max) { if (this.low) max *= .4; const gl = this.gl, { e, f, c } = this.cam; for (const t of this.trees) { gl.bindVertexArray(t.va); gl.bindBuffer(gl.ARRAY_BUFFER, t.ib); for (const q of t.cells) { const x = q.x - e[0], y = q.y - e[1], d = Math.hypot(x, y); if (d > max + c.d || (d > 900 + c.d * .5 && x * f[0] + y * f[1] < 0)) continue; gl.vertexAttribPointer(5, 4, gl.FLOAT, false, 0, q.i * 16); gl.drawArraysInstanced(gl.TRIANGLES, 0, t.n, q.n); } } }
  sky() { const gl = this.gl, { f, r, u, w, h, foc, c } = this.cam; if (c.p < .5) return; gl.useProgram(this.P.s.p); this.common(this.P.s); gl.uniform3f(this.P.s.u.cf, ...f); gl.uniform3f(this.P.s.u.cr, ...r); gl.uniform3f(this.P.s.u.cu, ...u); gl.uniform2f(this.P.s.u.tn, w / 2 / foc, h / 2 / foc); gl.depthMask(false); gl.disable(gl.DEPTH_TEST); gl.bindVertexArray(this.va0); gl.drawArrays(gl.TRIANGLES, 0, 3); gl.enable(gl.DEPTH_TEST); gl.depthMask(true); }
  draw(m, night) {
    if (!this.show) return; const gl = this.gl;
    if (night && this.cam.c.d < 6500) { gl.useProgram(this.P.l.p); gl.uniformMatrix4fv(this.P.l.u.m, false, m); gl.uniform1f(this.P.l.u.gnd, 1); gl.uniform1f(this.P.l.u.asp, this.cam.w / this.cam.h); gl.uniform1f(this.P.l.u.px, 0); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); gl.depthMask(false); gl.bindVertexArray(this.lva); gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(-4, -40); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, this.ln); gl.disable(gl.POLYGON_OFFSET_FILL); gl.depthMask(true); gl.disable(gl.BLEND); }
    gl.useProgram(this.P.b.p); this.common(this.P.b); gl.uniform1i(this.P.b.u.q, 0); gl.uniformMatrix4fv(this.P.b.u.m, false, m); gl.uniform1f(this.P.b.u.up, this.up); gl.bindVertexArray(this.va); gl.drawArrays(gl.TRIANGLES, 0, this.n);
    if (this.cam.c.d < 3600) { gl.useProgram(this.P.t.p); this.common(this.P.t); gl.uniformMatrix4fv(this.P.t.u.m, false, m); gl.uniform1f(this.P.t.u.up, this.up); this.forest(this.small ? 1400 : 2600); }
    if (night && this.cam.c.d < 5200) { gl.useProgram(this.P.l.p); gl.uniform1f(this.P.l.u.gnd, 0); gl.uniform1f(this.P.l.u.px, 3.2 / this.cam.h); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); gl.depthMask(false); gl.bindVertexArray(this.lva); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, this.ln); gl.depthMask(true); gl.disable(gl.BLEND); }
    gl.bindVertexArray(null);
  }
  /* takarja-e ház a pontot a kamera felől */
  hidden(p) { if (!this.show || !this.grid) return false; const Rl = real(); const e = this.cam.e, dx = e[0] - p[0], dy = e[1] - p[1], dz = e[2] - p[2], l = Math.hypot(dx, dy); if (l < 1) return false; for (let s = 9; s < l; s += 9) { const t = s / l, z = p[2] + dz * t; if (z > p[2] + 330) break; const h = (Rl && realAt(p[0] + dx * t, p[1] + dy * t, 2)) ?? this.grid.get(Math.floor((p[0] + dx * t) / 12) * 4096 + Math.floor((p[1] + dy * t) / 12)); if (h > z + (Rl ? 4 : 0)) return true; } return false; }
}
