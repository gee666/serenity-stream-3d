// Canvas painting helpers shared by the atlas painters (no imports, no cycles).

export function mulberry(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export const rgb = (c, a = 1) => `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${a})`;
export const mixc = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
export const scalec = (a, s) => [Math.min(255, a[0] * s), Math.min(255, a[1] * s), Math.min(255, a[2] * s)];

/** Leaf outline with its base at the origin pointing up (-y). w = half width. */
export function leafPath(g, L, w, k = 0.4, tipSharp = 0.35) {
  g.beginPath();
  g.moveTo(0, 0);
  g.bezierCurveTo(w * 1.25, -L * k * 0.45, w * (1.1 - tipSharp * 0.5), -L * (k + 0.38), 0, -L);
  g.bezierCurveTo(-w * (1.1 - tipSharp * 0.5), -L * (k + 0.38), -w * 1.25, -L * k * 0.45, 0, 0);
  g.closePath();
}

/** A shaded leaf with midrib and veins. */
export function drawLeaf(g, x, y, ang, L, w, base, tip, rnd, opt = {}) {
  g.save();
  g.translate(x, y); g.rotate(ang);
  if (opt.petiole) {
    g.strokeStyle = rgb(scalec(base, 0.7)); g.lineWidth = Math.max(1, opt.petiole * 0.6);
    g.beginPath(); g.moveTo(0, opt.petiole); g.lineTo(0, 0); g.stroke();
  }
  leafPath(g, L, w, opt.k ?? 0.4, opt.sharp ?? 0.35);
  const gr = g.createLinearGradient(-w, 0, w * 0.6, -L);
  gr.addColorStop(0, rgb(scalec(base, 0.85)));
  gr.addColorStop(0.55, rgb(mixc(base, tip, 0.5)));
  gr.addColorStop(1, rgb(tip));
  g.fillStyle = gr; g.fill();
  g.save(); g.clip();
  g.fillStyle = 'rgba(255,255,235,0.08)'; g.fillRect(0, -L, w * 1.5, L);
  g.fillStyle = 'rgba(0,0,0,0.07)'; g.fillRect(-w * 1.5, -L, w * 1.5, L);
  const nv = opt.veins ?? 6;
  if (nv > 0) {
    g.strokeStyle = rgb(scalec(mixc(base, tip, 0.6), 1.22), 0.5); g.lineWidth = Math.max(0.8, w * 0.07);
    g.beginPath(); g.moveTo(0, 0); g.quadraticCurveTo(w * 0.08, -L * 0.5, 0, -L * 0.96); g.stroke();
    g.lineWidth = Math.max(0.5, w * 0.035);
    g.strokeStyle = rgb(scalec(mixc(base, tip, 0.6), 1.15), 0.3);
    for (let i = 1; i <= nv; i++) {
      const t = i / (nv + 1), yy = -L * t * 0.92;
      const sp = w * (1 - Math.abs(t - 0.4) * 0.9);
      g.beginPath(); g.moveTo(0, yy); g.quadraticCurveTo(sp * 0.5, yy - L * 0.04, sp * 0.95, yy - L * 0.12); g.stroke();
      g.beginPath(); g.moveTo(0, yy); g.quadraticCurveTo(-sp * 0.5, yy - L * 0.04, -sp * 0.95, yy - L * 0.12); g.stroke();
    }
  }
  g.restore();
  if (opt.rim !== false) {
    leafPath(g, L, w, opt.k ?? 0.4, opt.sharp ?? 0.35);
    g.strokeStyle = rgb(scalec(base, 0.6), 0.45); g.lineWidth = 1; g.stroke();
  }
  if (rnd && rnd() < (opt.spots ?? 0)) {
    g.fillStyle = 'rgba(120,90,40,0.25)';
    g.beginPath(); g.arc((rnd() - 0.5) * w, -L * (0.3 + rnd() * 0.5), 1.5 + rnd() * 2.5, 0, 7); g.fill();
  }
  g.restore();
}

/** Draw `fn` at x and wrapped copies so a band tiles horizontally and vertically. */
export function wrapDraw(x, y, W, H, margin, fn) {
  for (const ox of [0, -W, W]) {
    if (ox && (x + ox < -margin || x + ox > W + margin)) continue;
    for (const oy of [0, -H, H]) {
      if (oy && (y + oy < -margin || y + oy > H + margin)) continue;
      fn(x + ox, y + oy);
    }
  }
}

/**
 * Branching twig spray growing from the bottom centre of a 512 tile.
 * Returns leaf attachment points { x, y, a (outward angle), depth (0 back..1 front), tip }.
 * opt: { width, spread, levels, side, len, col, n, jitter }
 */
export function spray(g, rnd, opt = {}) {
  const pts = [];
  const col = opt.col ?? [92, 70, 50];
  g.lineCap = 'round';
  const grow = (x, y, a, len, w, lvl) => {
    const segs = 4;
    let px = x, py = y, ang = a;
    const bend = (rnd() - 0.5) * (opt.jitter ?? 0.35);
    for (let s = 0; s < segs; s++) {
      const l = len / segs;
      ang += bend;
      const nx = px + Math.cos(ang) * l, ny = py + Math.sin(ang) * l;
      g.strokeStyle = rgb(scalec(col, 0.85 + lvl * 0.1)); g.lineWidth = Math.max(0.8, w * (1 - s / segs * 0.5));
      g.beginPath(); g.moveTo(px, py); g.lineTo(nx, ny); g.stroke();
      px = nx; py = ny;
      const t = (s + 1) / segs;
      if (lvl >= (opt.levels ?? 2)) {
        pts.push({ x: px, y: py, a: ang + (rnd() - 0.5) * 1.2, tip: s === segs - 1, depth: rnd() });
        if (s < segs - 1 || rnd() < 0.7) pts.push({ x: px, y: py, a: ang + (s % 2 ? 1 : -1) * (0.7 + rnd() * 0.6), tip: false, depth: rnd() });
      } else if (s < segs - 1 || lvl === 0) {
        const nb = opt.n ?? 2;
        for (let k = 0; k < nb; k++) {
          const side = (k + s) % 2 ? 1 : -1;
          grow(px, py, ang + side * (opt.side ?? 0.75) * (0.7 + rnd() * 0.6), len * (opt.len ?? 0.62) * (1 - t * 0.35), w * 0.6, lvl + 1);
        }
      }
    }
    pts.push({ x: px, y: py, a: ang, tip: true, depth: rnd() });
  };
  grow(256, 510, -Math.PI / 2 + (rnd() - 0.5) * 0.2, opt.main ?? 330, opt.width ?? 6, 0);
  return pts;
}

/**
 * Leaf positions filling a rounded, ragged clump (tile pixels), each with an angle
 * that radiates from the twig base, sorted back to front. depth 0 back .. 1 front;
 * back leaves are also the ones nearer the clump centre (self-shadowed).
 */
export function clump(rnd, n, opt = {}) {
  const cx = opt.cx ?? 256, cy = opt.cy ?? 250, rx = opt.rx ?? 225, ry = opt.ry ?? 220;
  const bx = opt.bx ?? 256, by = opt.by ?? 520;
  const a1 = rnd() * 6, a2 = rnd() * 6;
  const pts = [];
  let guard = 0;
  while (pts.length < n && guard++ < n * 20) {
    const x = (rnd() * 2 - 1), y = (rnd() * 2 - 1);
    const th = Math.atan2(y, x), rr = Math.hypot(x, y);
    const edge = 1 - 0.14 * (Math.sin(3 * th + a1) + Math.sin(5 * th + a2) + 1);
    if (rr > edge) continue;
    const px = cx + x * rx, py = cy + y * ry;
    const a = Math.atan2(py - by, px - bx) + (rnd() - 0.5) * (opt.jitter ?? 1.1);
    const depth = Math.min(1, Math.max(0, rr / edge * 0.7 + rnd() * 0.45 - (y > 0.3 ? 0.15 : 0)));
    pts.push({ x: px, y: py, a, depth, tip: false });
  }
  return pts.sort((p, q) => p.depth - q.depth);
}

/** Sort points back to front; returns [{p, lum}] with front leaves lighter. */
export function depthOrder(pts, rnd, lo = 0.58, hi = 1.08) {
  return pts.map((p) => ({ p, r: p.depth ?? rnd() })).sort((a, b) => a.r - b.r)
    .map(({ p, r }) => ({ p, lum: lo + (hi - lo) * r }));
}
