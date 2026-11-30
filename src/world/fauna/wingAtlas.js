// Butterfly wing atlas, painted on canvas once at load.
//
// Layout: 4 columns (fore upper, hind upper, fore under, hind under) x SPECIES rows.
// Tile coordinates are wing-model units: u = span outward from the body (0..0.54),
// w = chord towards the tail (fore: -0.16..0.38, hind: -0.04..0.50). Wingspan = 1.
//
// main texture (linear, RGBA): R base-hue brightness, G ink (black scales, veins),
//                              B pale scales (white dots), A coverage (cut-out alpha).
// extra texture (linear, RGB): R accent 1, G accent 2, B structural sheen (morpho).
// The shader composes them with the per-entity colour (see butterflies.js).

export const SPECIES = { MONARCH: 0, MORPHO: 1, SWALLOWTAIL: 2, PIERIS: 3, PEACOCK: 4 };
export const SPECIES_COUNT = 5;
export const TILE_SPAN = 0.54;
export const FORE_TOP = -0.16;
export const HIND_TOP = -0.04;

/* ------------------------------------------------------------------ */
/* outlines                                                            */
/* ------------------------------------------------------------------ */
// pts: closed control polygon (root -> costa -> apex -> outer margin -> inner margin).
// ms..me: control indices of the outer margin. cell: discal cell quad.
const FORE_CELL = [[0.045, -0.005], [0.25, -0.05], [0.265, 0.03], [0.05, 0.035]];
const HIND_CELL = [[0.035, 0.035], [0.165, 0.04], [0.18, 0.12], [0.045, 0.085]];

const WINGS = [
  { // monarch
    fore: { pts: [[0.03, -0.03], [0.15, -0.085], [0.30, -0.125], [0.44, -0.145], [0.49, -0.125], [0.47, -0.06], [0.42, 0.04], [0.35, 0.12], [0.30, 0.165], [0.20, 0.13], [0.10, 0.08], [0.035, 0.04]], ms: 4, me: 8, veins: 9 },
    hind: { pts: [[0.025, 0.0], [0.12, -0.01], [0.24, 0.0], [0.32, 0.05], [0.345, 0.13], [0.31, 0.22], [0.23, 0.29], [0.14, 0.31], [0.07, 0.27], [0.035, 0.17], [0.02, 0.07]], ms: 3, me: 7, veins: 8, scallop: [0.004, 8] },
  },
  { // morpho
    fore: { pts: [[0.03, -0.035], [0.16, -0.09], [0.31, -0.12], [0.43, -0.13], [0.485, -0.10], [0.475, -0.02], [0.44, 0.07], [0.39, 0.15], [0.33, 0.19], [0.21, 0.15], [0.10, 0.09], [0.035, 0.045]], ms: 4, me: 8, veins: 9 },
    hind: { pts: [[0.025, 0.0], [0.14, -0.015], [0.27, 0.01], [0.35, 0.07], [0.37, 0.16], [0.34, 0.25], [0.27, 0.32], [0.17, 0.35], [0.09, 0.31], [0.04, 0.2], [0.02, 0.08]], ms: 3, me: 7, veins: 8, scallop: [0.006, 7] },
  },
  { // swallowtail (with tails)
    fore: { pts: [[0.03, -0.03], [0.17, -0.09], [0.33, -0.14], [0.46, -0.16], [0.505, -0.14], [0.48, -0.05], [0.42, 0.05], [0.35, 0.12], [0.29, 0.15], [0.19, 0.12], [0.10, 0.08], [0.035, 0.04]], ms: 4, me: 8, veins: 9 },
    hind: { pts: [[0.025, 0.0], [0.12, -0.005], [0.23, 0.01], [0.30, 0.06], [0.305, 0.14], [0.275, 0.205], [0.25, 0.26], [0.238, 0.33], [0.245, 0.42], [0.228, 0.458], [0.206, 0.432], [0.203, 0.335], [0.175, 0.29], [0.11, 0.30], [0.06, 0.285], [0.035, 0.24], [0.03, 0.17], [0.02, 0.07]], ms: 3, me: 13, veins: 8, scallop: [0.008, 6] },
  },
  { // pieris
    fore: { pts: [[0.03, -0.03], [0.15, -0.08], [0.29, -0.11], [0.40, -0.115], [0.455, -0.085], [0.46, -0.01], [0.42, 0.07], [0.36, 0.14], [0.30, 0.165], [0.19, 0.13], [0.10, 0.08], [0.035, 0.04]], ms: 4, me: 8, veins: 9 },
    hind: { pts: [[0.025, 0.0], [0.12, -0.01], [0.22, 0.0], [0.29, 0.05], [0.31, 0.13], [0.28, 0.21], [0.21, 0.27], [0.13, 0.285], [0.07, 0.25], [0.035, 0.16], [0.02, 0.07]], ms: 3, me: 7, veins: 8 },
  },
  { // peacock
    fore: { pts: [[0.03, -0.03], [0.16, -0.09], [0.31, -0.13], [0.44, -0.14], [0.485, -0.11], [0.46, -0.04], [0.432, 0.02], [0.425, 0.08], [0.36, 0.15], [0.31, 0.175], [0.20, 0.14], [0.10, 0.085], [0.035, 0.045]], ms: 4, me: 9, veins: 9, scallop: [0.004, 9] },
    hind: { pts: [[0.025, 0.0], [0.13, -0.01], [0.25, 0.01], [0.32, 0.06], [0.335, 0.14], [0.30, 0.20], [0.285, 0.255], [0.22, 0.29], [0.14, 0.31], [0.08, 0.28], [0.04, 0.19], [0.02, 0.07]], ms: 3, me: 8, veins: 8, scallop: [0.007, 8] },
  },
];

/** Closed Catmull-Rom through control points. Returns { p: [[u,w]..], idx: control -> sample index }. */
function spline(pts, n = 14) {
  const out = [], idx = [];
  const N = pts.length;
  for (let i = 0; i < N; i++) {
    idx.push(out.length);
    const p0 = pts[(i - 1 + N) % N], p1 = pts[i], p2 = pts[(i + 1) % N], p3 = pts[(i + 2) % N];
    for (let k = 0; k < n; k++) {
      const t = k / n, t2 = t * t, t3 = t2 * t;
      const f = (a, b, c, d) => 0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3);
      out.push([f(p0[0], p1[0], p2[0], p3[0]), f(p0[1], p1[1], p2[1], p3[1])]);
    }
  }
  return { p: out, idx };
}

function buildWing(def) {
  const { p, idx } = spline(def.pts);
  let cu = 0, cw = 0;
  for (const q of p) { cu += q[0]; cw += q[1]; }
  cu /= p.length; cw /= p.length;
  const i0 = idx[def.ms], i1 = idx[def.me];
  const normals = p.map((q, i) => {
    const a = p[(i - 1 + p.length) % p.length], b = p[(i + 1) % p.length];
    let nx = -(b[1] - a[1]), nw = b[0] - a[0];
    const l = Math.hypot(nx, nw) || 1; nx /= l; nw /= l;
    if (nx * (cu - q[0]) + nw * (cw - q[1]) < 0) { nx = -nx; nw = -nw; }
    return [nx, nw];
  });
  if (def.scallop) {
    const [amp, lobes] = def.scallop;
    for (let i = i0; i <= i1; i++) {
      const t = (i - i0) / (i1 - i0);
      const s = Math.sin(t * lobes * Math.PI);
      const d = amp * s * s;
      p[i][0] += normals[i][0] * d; p[i][1] += normals[i][1] * d;
    }
  }
  const margin = [];
  for (let i = i0; i <= i1; i++) margin.push(i);
  return { p, normals, margin, centroid: [cu, cw], def };
}

/* ------------------------------------------------------------------ */
/* painter                                                             */
/* ------------------------------------------------------------------ */
const CH = ['base', 'ink', 'pale', 'alpha', 'acc1', 'acc2', 'sheen'];

function makePainter(T) {
  const cv = {}, cx = {};
  for (const name of CH) {
    const c = document.createElement('canvas');
    c.width = c.height = T;
    cv[name] = c;
    cx[name] = c.getContext('2d', { willReadFrequently: true });
  }
  const k = T / TILE_SPAN;
  let wing = null, cell = null;

  const g = {
    T, k,
    begin(w, top, cellQuad) {
      wing = w; cell = cellQuad;
      for (const name of CH) {
        const c = cx[name];
        c.setTransform(1, 0, 0, 1, 0, 0);
        c.globalAlpha = 1; c.filter = 'none';
        c.globalCompositeOperation = 'source-over';
        c.fillStyle = '#000'; c.fillRect(0, 0, T, T);
        c.setTransform(k, 0, 0, k, 0, -top * k);
        c.lineCap = 'round'; c.lineJoin = 'round';
      }
      // coverage with a slightly soft edge, then clip every other channel to the wing
      const a = cx.alpha;
      a.save(); a.filter = `blur(${Math.max(0.6, T / 640)}px)`; a.fillStyle = '#fff'; g.path(a); a.fill(); a.restore();
      for (const name of CH) if (name !== 'alpha') { cx[name].save(); g.path(cx[name]); cx[name].clip(); }
    },
    end() { for (const name of CH) if (name !== 'alpha') cx[name].restore(); },
    path(c) {
      const p = wing.p;
      c.beginPath(); c.moveTo(p[0][0], p[0][1]);
      for (let i = 1; i < p.length; i++) c.lineTo(p[i][0], p[i][1]);
      c.closePath();
    },
    style(ch, v, a = 1) { const c = cx[ch]; const s = Math.round(255 * Math.min(1, v)); c.fillStyle = c.strokeStyle = `rgb(${s},${s},${s})`; c.globalAlpha = a; return c; },
    blur(ch, px) { cx[ch].filter = px > 0 ? `blur(${px * T / 512}px)` : 'none'; },
    fillWing(ch, v, a = 1) { const c = g.style(ch, v, a); g.path(c); c.fill(); c.globalAlpha = 1; },
    circle(ch, u, w, r, v, a = 1) { const c = g.style(ch, v, a); c.beginPath(); c.arc(u, w, r, 0, Math.PI * 2); c.fill(); c.globalAlpha = 1; },
    ellipse(ch, u, w, ru, rw, rot, v, a = 1) { const c = g.style(ch, v, a); c.beginPath(); c.ellipse(u, w, ru, rw, rot, 0, Math.PI * 2); c.fill(); c.globalAlpha = 1; },
    poly(ch, pts, v, a = 1) { const c = g.style(ch, v, a); c.beginPath(); c.moveTo(pts[0][0], pts[0][1]); for (let i = 1; i < pts.length; i++) c.lineTo(pts[i][0], pts[i][1]); c.closePath(); c.fill(); c.globalAlpha = 1; },
    radial(ch, u, w, r0, r1, v0, v1, a = 1) {
      const c = cx[ch]; const gr = c.createRadialGradient(u, w, r0, u, w, r1);
      // v1 === 0 fades to transparent (a dusting); otherwise it paints the whole wing
      const s0 = Math.round(255 * v0), s1 = Math.round(255 * v1);
      gr.addColorStop(0, `rgba(${s0},${s0},${s0},${a})`);
      gr.addColorStop(1, v1 === 0 ? `rgba(${s0},${s0},${s0},0)` : `rgba(${s1},${s1},${s1},${a})`);
      c.fillStyle = gr; c.globalAlpha = 1; g.path(c); c.fill();
    },
    /** Dark band along the outer margin, `width` inside the edge. */
    margin(ch, v, width, a = 1, all = false) {
      const c = g.style(ch, v, a); c.lineWidth = width * 2;
      const p = wing.p, m = wing.margin;
      c.beginPath();
      if (all) { g.path(c); } else { c.moveTo(p[m[0]][0], p[m[0]][1]); for (const i of m) c.lineTo(p[i][0], p[i][1]); }
      c.stroke(); c.globalAlpha = 1;
    },
    /** Point on the outer margin at parameter t (0 apex .. 1 tornus), moved inward by `inset`. */
    marginAt(t, inset, out = [0, 0]) {
      const m = wing.margin, f = t * (m.length - 1), i = Math.floor(f), j = Math.min(m.length - 1, i + 1), r = f - i;
      const a = wing.p[m[i]], b = wing.p[m[j]], na = wing.normals[m[i]], nb = wing.normals[m[j]];
      out[0] = a[0] + (b[0] - a[0]) * r + (na[0] + (nb[0] - na[0]) * r) * inset;
      out[1] = a[1] + (b[1] - a[1]) * r + (na[1] + (nb[1] - na[1]) * r) * inset;
      return out;
    },
    /** Spots between the veins along the margin. */
    marginSpots(ch, v, inset, r, { t0 = 0, t1 = 1, n = null, a = 1, stretch = 1 } = {}) {
      const K = n ?? wing.def.veins - 1;
      const q = [0, 0];
      for (let i = 0; i < K; i++) {
        const t = t0 + (t1 - t0) * (i + 0.5) / K;
        g.marginAt(t, inset, q);
        const m = wing.margin, s = m[Math.min(m.length - 1, Math.round(t * (m.length - 1)))];
        const nn = wing.normals[s];
        g.ellipse(ch, q[0], q[1], r * stretch, r, Math.atan2(nn[1], nn[0]) + Math.PI / 2, v, a);
      }
    },
    /** Crescent lunules between the veins (swallowtail). */
    lunules(ch, v, inset, r, a = 1) {
      const K = wing.def.veins - 1, q = [0, 0];
      const c = g.style(ch, v, a); c.lineWidth = r * 0.7;
      for (let i = 0; i < K; i++) {
        const t = (i + 0.5) / K; g.marginAt(t, inset, q);
        const m = wing.margin, nn = wing.normals[m[Math.round(t * (m.length - 1))]];
        const ang = Math.atan2(nn[1], nn[0]);
        c.beginPath(); c.arc(q[0] + nn[0] * r, q[1] + nn[1] * r, r, ang + Math.PI - 1.0, ang + Math.PI + 1.0); c.stroke();
      }
      c.globalAlpha = 1;
    },
    /** Veins: cell outline, radial veins to the margin, costa and anal veins. */
    veins(ch, v, width, a = 1, { cellToo = true, taper = true } = {}) {
      const c = g.style(ch, v, a);
      const K = wing.def.veins, q = [0, 0];
      const [c0, c1, c2, c3] = cell;
      for (let i = 0; i < K; i++) {
        const t = i / (K - 1);
        g.marginAt(t, -0.004, q);
        let su, sw;
        if (i < K - 2) {
          const f = i / (K - 3);
          su = c1[0] + (c2[0] - c1[0]) * f; sw = c1[1] + (c2[1] - c1[1]) * f;
        } else { su = c3[0] + (i - K + 2) * 0.004; sw = c3[1] + (i - K + 2) * 0.03; }
        const mu = (su + q[0]) * 0.5 - (q[1] - sw) * 0.06, mw = (sw + q[1]) * 0.5 + (q[0] - su) * 0.06;
        if (taper) {
          // two passes: thick inner half, thinner outer half
          c.lineWidth = width * 1.25; c.beginPath(); c.moveTo(su, sw); c.quadraticCurveTo(mu, mw, (mu + q[0]) * 0.5, (mw + q[1]) * 0.5); c.stroke();
          c.lineWidth = width * 0.8; c.beginPath(); c.moveTo(mu, mw); c.quadraticCurveTo((mu + q[0]) * 0.5, (mw + q[1]) * 0.5, q[0], q[1]); c.stroke();
        } else {
          c.lineWidth = width; c.beginPath(); c.moveTo(su, sw); c.quadraticCurveTo(mu, mw, q[0], q[1]); c.stroke();
        }
      }
      c.lineWidth = width * 1.4;
      if (cellToo) { c.beginPath(); c.moveTo(c0[0], c0[1]); c.lineTo(c1[0], c1[1]); c.lineTo(c2[0], c2[1]); c.lineTo(c3[0], c3[1]); c.stroke(); }
      // costa (leading edge) and inner margin veins follow the outline
      const p = wing.p, m0 = wing.margin[0];
      c.lineWidth = width * 2.2;
      c.beginPath(); c.moveTo(p[0][0], p[0][1]); for (let i = 1; i <= m0; i++) c.lineTo(p[i][0], p[i][1]); c.stroke();
      c.globalAlpha = 1;
    },
    eyespot(u, w, r, { ring = 'acc2', ringV = 1, core = 'ink', pupil = true, outer = 'ink', rot = 0, squash = 1 } = {}) {
      if (outer) g.ellipse(outer, u, w, r * 1.18, r * 1.18 * squash, rot, 1, 0.9);
      g.ellipse('ink', u, w, r, r * squash, rot, 0, 1);
      g.ellipse(ring, u, w, r, r * squash, rot, ringV, 1);
      if (core) g.ellipse(core, u, w, r * 0.62, r * 0.62 * squash, rot, 1, 1);
      if (core === 'ink') g.ellipse(ring, u, w, r * 0.62, r * 0.62 * squash, rot, 0, 1);
      if (pupil) g.ellipse('pale', u - r * 0.15, w - r * 0.15, r * 0.22, r * 0.22 * squash, rot, 1, 1);
    },
    /** Fine fringe of pale/dark cilia along the outer margin. */
    fringe(v = 0.8) {
      const c = g.style('pale', v, 0.7); c.lineWidth = 0.003; c.setLineDash([0.006, 0.006]);
      const p = wing.p; c.beginPath(); g.path(c); c.stroke(); c.setLineDash([]); c.globalAlpha = 1;
    },
    read() { const out = {}; for (const name of CH) out[name] = cx[name].getImageData(0, 0, T, T).data; return out; },
  };
  return g;
}

/* ------------------------------------------------------------------ */
/* species patterns                                                    */
/* ------------------------------------------------------------------ */
function paintMonarch(g, hind, under) {
  if (!hind) {
    g.fillWing('base', under ? 0.75 : 0.95);
    g.radial('base', 0.06, 0.02, 0.0, 0.4, under ? 0.55 : 0.75, 1.0, 0.8);
    if (under) { g.poly('acc1', [[0.3, -0.2], [0.55, -0.2], [0.55, 0.05], [0.38, -0.02]], 1, 0.85); g.blur('acc1', 0); }
    g.veins('ink', 1, 0.009);
    g.margin('ink', 1, 0.034);
    // black apex with a band of pale and orange spots
    g.poly('ink', [[0.30, -0.2], [0.56, -0.2], [0.56, 0.03], [0.43, 0.0], [0.36, -0.08]], 1);
    for (let i = 0; i < 5; i++) g.ellipse(i < 2 ? 'acc1' : 'pale', 0.38 + i * 0.022, -0.11 + i * 0.018, 0.011, 0.007, 0.6, 1);
    g.ellipse('pale', 0.44, -0.125, 0.006, 0.006, 0, 1);
    g.ellipse('pale', 0.455, -0.09, 0.007, 0.005, 0, 1);
    g.radial('ink', 0.03, 0.0, 0.0, 0.09, 0.9, 0.0, 0.9);
    g.marginSpots('pale', 1, 0.012, 0.0055, { t0: 0.1 });
    g.marginSpots('pale', 1, 0.026, 0.0045, { t0: 0.2 });
    g.veins('ink', 1, 0.016, 0.7, { cellToo: false, taper: false });
  } else {
    g.fillWing('base', under ? 0.7 : 0.92);
    g.radial('base', 0.05, 0.05, 0.0, 0.35, under ? 0.5 : 0.72, 1.0, 0.8);
    if (under) g.fillWing('acc1', 1, 0.6);
    g.veins('ink', 1, under ? 0.016 : 0.012);
    if (under) g.veins('pale', 0.8, 0.028, 0.25, { cellToo: false });
    g.margin('ink', 1, 0.04);
    g.marginSpots('pale', 1, 0.012, 0.0055, { n: 12 });
    g.marginSpots('pale', 1, 0.028, 0.006, { n: 8 });
    if (!under) g.ellipse('ink', 0.15, 0.13, 0.012, 0.008, 0.6, 1);
    g.radial('ink', 0.02, 0.04, 0.0, 0.07, 0.8, 0.0, 0.8);
  }
}

function paintMorpho(g, hind, under) {
  if (!under) {
    g.fillWing('base', 0.92);
    g.fillWing('sheen', 1);
    g.radial('sheen', hind ? 0.12 : 0.15, hind ? 0.12 : 0.02, 0.0, 0.4, 1, 0.55);
    g.veins('ink', 0.55, 0.006);
    g.margin('ink', 1, hind ? 0.05 : 0.075);
    g.radial('ink', 0.02, hind ? 0.04 : 0.0, 0.0, 0.08, 0.9, 0.0, 0.8);
    if (!hind) {
      const c = g.style('ink', 1); c.lineWidth = 0.05; c.beginPath(); c.moveTo(0.05, -0.06); c.quadraticCurveTo(0.3, -0.14, 0.5, -0.13); c.stroke();
      for (let i = 0; i < 3; i++) g.circle('pale', 0.425 - i * 0.02, -0.09 + i * 0.035, 0.0085 - i * 0.0015, 1);
      g.marginSpots('pale', 1, 0.02, 0.0045, { t0: 0.15 });
    } else {
      g.marginSpots('pale', 0.9, 0.02, 0.005);
      g.marginSpots('pale', 0.5, 0.036, 0.004, { a: 0.6 });
    }
    g.fringe(0.9);
  } else {
    g.fillWing('acc1', 1);
    g.fillWing('base', 0.35);
    // wavy cryptic lines
    for (let i = 0; i < 4; i++) {
      const c = g.style('ink', 0.8, 0.55); c.lineWidth = 0.006; c.beginPath();
      for (let t = 0; t <= 1.0001; t += 0.05) { const q = g.marginAt(t, 0.03 + i * 0.05); const wv = Math.sin(t * 22 + i) * 0.006; c.lineTo(q[0] + wv, q[1] + wv); }
      c.stroke();
    }
    g.veins('ink', 0.7, 0.006, 0.6);
    g.margin('ink', 0.9, 0.018, 0.7);
    const n = hind ? 4 : 3;
    for (let i = 0; i < n; i++) {
      const t = (i + 0.6) / (n + 0.4), q = g.marginAt(t, hind ? 0.075 : 0.085);
      g.eyespot(q[0], q[1], hind ? 0.026 - (i === 1 || i === 2 ? 0 : 0.006) : 0.024 - i * 0.003, { ring: 'acc2', core: 'ink', outer: 'ink' });
    }
    g.radial('pale', 0.05, 0.05, 0.0, 0.3, 0.3, 0.0, 0.5);
  }
}

function paintSwallowtail(g, hind, under) {
  const s = under ? 0.7 : 1;
  g.fillWing('base', under ? 0.82 : 0.97);
  g.radial('base', 0.1, 0.05, 0.0, 0.45, 0.85, 1.0, 0.7);
  if (!hind) {
    // tiger stripes from the costa
    const st = [[0.07, 0.012], [0.13, 0.016], [0.21, 0.012], [0.29, 0.022], [0.36, 0.01]];
    for (const [u0, wd] of st) g.poly('ink', [[u0 - wd, -0.2], [u0 + wd, -0.2], [u0 - 0.05 + wd * 0.6, 0.14], [u0 - 0.05 - wd * 0.6, 0.14]], s);
    g.veins('ink', s, 0.008);
    g.margin('ink', s, 0.06);
    g.marginSpots('acc1', 1, 0.022, 0.009, { a: under ? 0.9 : 0.4, stretch: 1.6 });
    g.marginSpots('pale', 1, 0.022, 0.0075, { stretch: 1.7 });
    g.marginSpots('pale', 0.8, 0.006, 0.004, { n: 16, a: 0.8 });
    g.radial('ink', 0.02, 0.0, 0.0, 0.07, 0.85, 0.0, 0.85);
  } else {
    g.poly('ink', [[0.0, 0.08], [0.09, 0.02], [0.13, 0.1], [0.08, 0.32], [0.0, 0.3]], s * 0.9);
    g.veins('ink', s, 0.009);
    g.margin('ink', s, 0.062);
    // tail is all ink, with a pale edge
    g.poly('ink', [[0.19, 0.30], [0.27, 0.30], [0.26, 0.48], [0.19, 0.48]], s);
    g.marginSpots('acc1', 1, 0.045, 0.012, { t0: 0.0, t1: 0.75, n: 5, a: 0.95, stretch: 1.3 });
    g.lunules('pale', 1, 0.012, 0.012);
    g.lunules('acc2', 1, 0.012, 0.012, under ? 0.8 : 0.0);
    // anal eyespot
    g.eyespot(0.085, 0.27, 0.022, { ring: 'acc2', core: 'ink', outer: false, pupil: false });
    g.ellipse('acc1', 0.088, 0.262, 0.009, 0.007, 0, 1, 0.9);
    if (under) for (let i = 0; i < 5; i++) { const q = g.marginAt((i + 0.5) / 6.5, 0.06); g.ellipse('acc2', q[0], q[1], 0.01, 0.006, 0.4, 1, 0.9); }
  }
  g.fringe(0.9);
}

function paintPieris(g, hind, under) {
  g.fillWing('base', 0.9);
  g.fillWing('pale', under ? 0.42 : 0.62);
  g.radial('pale', 0.25, 0.08, 0.0, 0.4, 0.15, 0.0, 0.6);
  if (!hind) {
    if (under) { g.poly('acc1', [[0.32, -0.2], [0.56, -0.2], [0.56, 0.05], [0.42, 0.0]], 1, 0.7); }
    else {
      g.poly('ink', [[0.36, -0.2], [0.56, -0.2], [0.56, 0.0], [0.45, -0.02], [0.40, -0.08]], 0.85);
      g.blur('ink', 2.5); g.poly('ink', [[0.41, -0.2], [0.56, -0.2], [0.56, 0.1], [0.43, 0.06]], 0.7); g.blur('ink', 0);
      g.poly('acc2', [[0.30, -0.2], [0.44, -0.2], [0.44, 0.04], [0.33, 0.02]], 1, 0.0);
    }
    g.ellipse('ink', 0.3, 0.03, 0.019, 0.017, 0, 0.9);
    g.ellipse('ink', 0.24, 0.1, 0.016, 0.014, 0, under ? 0.9 : 0.5);
    g.radial('ink', 0.02, -0.02, 0.0, 0.12, 0.6, 0.0, under ? 0.3 : 0.65);
    g.veins('ink', 0.35, 0.005);
  } else {
    if (under) { g.fillWing('acc1', 1, 0.55); g.blur('acc1', 3); g.veins('acc1', 1, 0.02); g.blur('acc1', 0); g.veins('ink', 0.35, 0.006); }
    else { g.ellipse('ink', 0.19, 0.03, 0.016, 0.012, 0, 0.8); g.veins('ink', 0.3, 0.005); g.radial('ink', 0.02, 0.04, 0.0, 0.1, 0.6, 0.0, 0.6); }
  }
  g.fringe(0.95);
}

function paintPeacock(g, hind, under) {
  if (!under) {
    g.fillWing('base', 0.88);
    g.radial('base', 0.04, 0.04, 0.0, 0.32, 0.45, 1.0, 0.9);
    g.margin('ink', 0.75, 0.035);
    g.veins('ink', 0.4, 0.005);
    g.radial('ink', 0.02, 0.03, 0.0, 0.14, 0.95, 0.0, 0.9);
    if (!hind) {
      // costa bars and the great apical eye
      for (let i = 0; i < 4; i++) g.poly(i % 2 ? 'acc2' : 'ink', [[0.14 + i * 0.05, -0.2], [0.19 + i * 0.05, -0.2], [0.18 + i * 0.05, -0.07], [0.15 + i * 0.05, -0.07]], 1, 0.95);
      const eu = 0.385, ew = -0.05;
      g.ellipse('ink', eu, ew, 0.088, 0.074, 0.5, 1);
      g.ellipse('ink', eu - 0.006, ew - 0.003, 0.074, 0.061, 0.5, 0);
      g.ellipse('acc2', eu - 0.006, ew - 0.003, 0.074, 0.061, 0.5, 1, 0.9);
      g.ellipse('acc2', eu, ew, 0.054, 0.044, 0.5, 0);
      g.ellipse('acc1', eu, ew, 0.054, 0.044, 0.5, 1);
      g.ellipse('ink', eu + 0.004, ew + 0.004, 0.032, 0.026, 0.5, 1);
      g.ellipse('acc1', eu + 0.004, ew + 0.004, 0.022, 0.018, 0.5, 0.45);
      for (let i = 0; i < 4; i++) g.circle('pale', eu - 0.02 + i * 0.012, ew - 0.012 + i * 0.009, 0.0055, 1);
    } else {
      const eu = 0.215, ew = 0.15;
      g.ellipse('ink', eu, ew, 0.085, 0.075, 0.3, 1);
      g.ellipse('ink', eu, ew, 0.066, 0.057, 0.3, 0);
      g.ellipse('acc1', eu, ew, 0.066, 0.057, 0.3, 1);
      g.ellipse('ink', eu, ew, 0.045, 0.038, 0.3, 0.85);
      g.ellipse('acc1', eu - 0.01, ew - 0.008, 0.03, 0.026, 0.3, 0.55);
      for (let i = 0; i < 5; i++) g.circle('pale', eu - 0.03 + i * 0.014, ew - 0.02 + Math.sin(i) * 0.01, 0.004, 1);
    }
    g.fringe(0.6);
  } else {
    g.fillWing('ink', 0.72);
    g.radial('pale', 0.2, 0.06, 0.0, 0.3, 0.25, 0.0, 0.7);
    for (let i = 0; i < 9; i++) {
      const c = g.style('ink', 1, 0.5); c.lineWidth = 0.004; c.beginPath();
      for (let t = 0; t <= 1.0001; t += 0.04) { const q = g.marginAt(t, 0.02 + i * 0.03); const wv = Math.sin(t * 31 + i * 2.1) * 0.005; c.lineTo(q[0] + wv, q[1] - wv); }
      c.stroke();
    }
    g.radial('pale', 0.3, 0.1, 0.0, 0.25, 0.12, 0.0, 0.6);
    g.margin('pale', 0.3, 0.012, 0.5);
  }
}

const PAINT = [paintMonarch, paintMorpho, paintSwallowtail, paintPieris, paintPeacock];

/* ------------------------------------------------------------------ */
/* atlas                                                               */
/* ------------------------------------------------------------------ */
/**
 * @param {typeof import('three')} THREE
 * @param {number} T tile size in pixels
 */
export function buildWingAtlas(THREE, T = 512) {
  const cols = 4, rows = SPECIES_COUNT;
  const W = T * cols, H = T * rows;
  const main = new Uint8Array(W * H * 4);
  const extra = new Uint8Array(W * H * 4);
  const g = makePainter(T);
  const wings = WINGS.map((s) => ({ fore: buildWing(s.fore), hind: buildWing(s.hind) }));
  let seed = 1;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let sp = 0; sp < rows; sp++) {
    for (let col = 0; col < cols; col++) {
      const hind = (col & 1) === 1, under = col >= 2;
      g.begin(hind ? wings[sp].hind : wings[sp].fore, hind ? HIND_TOP : FORE_TOP, hind ? HIND_CELL : FORE_CELL);
      PAINT[sp](g, hind, under);
      g.end();
      const d = g.read();
      for (let y = 0; y < T; y++) {
        let row = ((sp * T + y) * W + col * T) * 4;
        for (let x = 0; x < T; x++, row += 4) {
          const i = (y * T + x) * 4;
          // scale texture: fine grain plus faint rows of scales
          const n = 0.9 + 0.1 * rnd() + 0.04 * Math.sin((x * 0.9 + y * 0.35));
          main[row] = Math.min(255, d.base[i] * n);
          main[row + 1] = d.ink[i];
          main[row + 2] = d.pale[i];
          main[row + 3] = d.alpha[i];
          extra[row] = d.acc1[i];
          extra[row + 1] = d.acc2[i];
          extra[row + 2] = d.sheen[i];
          extra[row + 3] = 255;
        }
      }
    }
  }
  const mk = (data) => {
    const t = new THREE.DataTexture(data, W, H, THREE.RGBAFormat);
    t.flipY = false;
    t.generateMipmaps = true;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    t.magFilter = THREE.LinearFilter;
    t.anisotropy = 4;
    t.colorSpace = THREE.NoColorSpace;
    t.needsUpdate = true;
    return t;
  };
  return { main: mk(main), extra: mk(extra), cols, rows };
}

/** Debug helper: draws the atlas composited roughly to a canvas (for screenshots). */
export function atlasPreview(atlas, scale = 0.25) {
  const img = atlas.main.image, W = img.width, H = img.height;
  const c = document.createElement('canvas');
  c.width = W * scale; c.height = H * scale;
  const cx = c.getContext('2d');
  const id = cx.createImageData(c.width, c.height);
  for (let y = 0; y < c.height; y++) for (let x = 0; x < c.width; x++) {
    const si = ((Math.floor(y / scale) * W) + Math.floor(x / scale)) * 4, di = (y * c.width + x) * 4;
    const m = img.data, e = atlas.extra.image.data;
    let r = 230 * m[si] / 255, gg = 140 * m[si] / 255, b = 90 * m[si] / 255;
    r = r * (1 - e[si] / 255) + 90 * e[si] / 255; gg = gg * (1 - e[si] / 255) + 130 * e[si] / 255; b = b * (1 - e[si] / 255) + 255 * e[si] / 255;
    const k = m[si + 1] / 255; r *= 1 - k; gg *= 1 - k; b *= 1 - k;
    const p = m[si + 2] / 255; r += (245 - r) * p; gg += (240 - gg) * p; b += (230 - b) * p;
    id.data[di] = r; id.data[di + 1] = gg; id.data[di + 2] = b; id.data[di + 3] = m[si + 3];
  }
  cx.putImageData(id, 0, 0);
  return c;
}
