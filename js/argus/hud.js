/* A PRAETOR-jelvény élő gyűrűkkel és hullámmal; mérete szabadon változhat. */
import { argus } from "./engine.js?v=109";
const IMG = new Image(); IMG.src = new URL("../../assets/argus/jelveny.webp", import.meta.url);
const G = (a) => `rgba(255,190,84,${a})`, still = matchMedia("(prefers-reduced-motion: reduce)");
export function hud(canvas, { wave = true, fill = .5 } = {}) {
  const x = canvas.getContext("2d"); let raf, a = .15, spin = 0, last = 0;
  const arc = (r, s, l, w, c, glow) => { x.beginPath(); x.arc(0, 0, r, s, s + l); x.lineWidth = w; x.strokeStyle = c; x.shadowColor = "#ffb23e"; x.shadowBlur = glow || 0; x.stroke(); x.shadowBlur = 0; };
  const draw = (t) => {
    if (!document.contains(canvas)) return; raf = requestAnimationFrame(draw); if (document.hidden || t - last < 24) return; const dt = Math.min(.1, (t - last) / 1000); last = t;
    const k = Math.min(2, devicePixelRatio || 1), W = canvas.clientWidth, H = canvas.clientHeight; if (!W) return; if (canvas.width !== Math.round(W * k) || canvas.height !== Math.round(H * k)) { canvas.width = Math.round(W * k); canvas.height = Math.round(H * k); }
    const st = argus.state, goal = st === "listen" ? .45 + argus.level * .5 : st === "speak" ? .5 + .35 * Math.abs(Math.sin(t / 130) * Math.sin(t / 310)) + argus.level * .2 : st === "think" ? .3 : .13; argus.level *= .93; a += (goal - a) * .16; spin += dt * (still.matches ? 0 : st === "think" ? 2.6 : st === "idle" ? .35 : .9);
    x.setTransform(k, 0, 0, k, 0, 0); x.clearRect(0, 0, W, H); const R = Math.min(W * (wave ? .37 : .48), H * .48), cy = H / 2; x.save(); x.translate(W / 2, cy); const alarm = argus.feed.some((f) => f.lvl === "hiba" && !f.key.startsWith("terv:"));
    if (R > 60) {
      arc(R * .99, 0, 7, 1, G(.13)); arc(R * .9, 0, 7, 1, G(.22)); arc(R * .72, 0, 7, 1.4, G(.5)); arc(R * .66, 0, 7, 1, G(.25)); arc(R * .8, 0, 7, 1, G(.13));
      x.strokeStyle = G(.3); x.lineWidth = 1; x.beginPath(); for (let i = 0; i < 180; i++) { const q = (i / 180) * 6.2832 - spin * .12, r = i % 15 ? .925 : .96; x.moveTo(Math.cos(q) * R * .9, Math.sin(q) * R * .9); x.lineTo(Math.cos(q) * R * r, Math.sin(q) * R * r); } x.stroke();
      x.strokeStyle = G(.16); x.lineWidth = R * .045; x.setLineDash([2, 5]); x.beginPath(); x.arc(0, 0, R * .85, spin * .1, spin * .1 + 6.2832); x.stroke(); x.setLineDash([]);
      [[.755, 0, .8, 5], [.755, 2.3, .5, 5], [.755, 4.1, .9, 5], [.69, 1.1, 1.3, 2.4], [.69, 3.9, .7, 2.4]].forEach(([r, s, l, w], i) => arc(R * r, s + spin * (i > 2 ? -.8 : .6), l, w * R / 230, G(.95), 14)); [0, 1.5708, 3.1416, 4.7124].forEach((q) => arc(R * .985, q - .03, .06, 5 * R / 230, G(.9), 8));
      if (st === "think") arc(R * .945, spin * 1.7, 1.1, 3, G(1), 18); if (alarm) arc(R * .99, 0, 7, 3, `rgba(255,74,60,${.5 + .5 * Math.sin(t / 160)})`, 20);
    } else { arc(R * .95, 0, 7, 1.2, G(.4)); arc(R * .95, spin, 1.3, 2.4, G(1), 8); arc(R * .95, spin + 3.1, 1, 2.4, G(1), 8); if (alarm) arc(R * .98, 0, 7, 3, `rgba(255,74,60,${.5 + .5 * Math.sin(t / 160)})`, 10); }
    if (IMG.complete) { const s = R * (R > 60 ? 1.2 : 1.7) * (1 + a * .035); x.drawImage(IMG, -s / 2, -s / 2, s, s); }
    x.restore();
    if (wave) for (const d of [-1, 1]) { const x0 = W / 2 + d * R * .76, len = W / 2 - R * .76 - 6; if (len < 24) continue; const g = x.createLinearGradient(x0, 0, x0 + d * len, 0); g.addColorStop(0, G(1)); g.addColorStop(1, G(0)); x.strokeStyle = g; x.lineWidth = 1.2; x.shadowColor = "#ff9d1e"; x.shadowBlur = 8; x.beginPath(); x.moveTo(x0, cy); x.lineTo(x0 + d * len, cy); x.stroke(); x.lineWidth = 2; x.beginPath(); for (let i = 6; i < len; i += 5) { const u = i / len, env = Math.exp(-(((u - .3) / .1) ** 2)) + .6 * Math.exp(-(((u - .55) / .08) ** 2)) + .22 * (1 - u), n = .35 + .65 * Math.abs(Math.sin(i * 12.9898 + Math.floor(t / 70) * 1.7) * Math.cos(i * 3.1 + t / 210)), h = Math.max(1, env * n * a * H * .34); x.moveTo(x0 + d * i, cy - h); x.lineTo(x0 + d * i, cy + h); } x.stroke(); x.shadowBlur = 0; }
  };
  raf = requestAnimationFrame(draw); return () => cancelAnimationFrame(raf);
}
