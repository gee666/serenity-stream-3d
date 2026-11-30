// Loose gear: shipped oars, rowlocks, lantern pole, coiled mooring line,
// woven basket, folded cloth, rudder and tiller.
import * as THREE from 'three';
import { GeomBuilder, framesFromUp, circleProfile, addDome, roundRect } from './builder.js';
import { sidePoint, sideNormal, sheerY, stemPoint, sAtChineZ, innerHalfAt, solveSV } from './hullShape.js';
import { floorTop, THWART_TOP, THWARTS } from './hull.js';
import { LEN, stripV, endUV, STRIP } from './woodAtlas.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const sm = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/** Cubic Bezier samples. */
function bezier(p0, p1, p2, p3, n) {
  const out = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n, u = 1 - t;
    out.push(V().addScaledVector(p0, u * u * u).addScaledVector(p1, 3 * u * u * t).addScaledVector(p2, 3 * u * t * t).addScaledVector(p3, t * t * t));
  }
  return out;
}

/** Rope sweep: u along (one lay per 0.07 m), v around. */
export function ropeSweep(b, pts, r, sides = 7, twistOffset = 0) {
  const fr = framesFromUp(pts, (i, up) => {
    const a = pts[Math.max(0, i - 1)], c = pts[Math.min(pts.length - 1, i + 1)];
    const t = V().subVectors(c, a).normalize();
    up.set(0, 1, 0); if (Math.abs(t.y) > 0.9) up.set(1, 0, 0);
  });
  b.sweep(pts, fr, circleProfile(r, sides), { smooth: true, uv: (len, f) => [len / 0.07 + twistOffset, f], att: () => [0, 1, 1], caps: [true, true], capUV: () => [0.2, 0.2] });
}

export function buildProps() {
  const wood = new GeomBuilder(), metal = new GeomBuilder(), rope = new GeomBuilder(), fabric = new GeomBuilder();
  const p = V(), n = V(), q = V();

  /* ------------------------------------------------ shipped oars */
  for (const sx of [1, -1]) {
    const A = V(sx * 0.43, THWART_TOP + 0.023, 1.0), B = V(sx * 0.17, THWART_TOP + 0.023, -1.45);
    const pts = [], N = 46;
    for (let i = 0; i <= N; i++) pts.push(V().lerpVectors(A, B, i / N));
    const dir = V().subVectors(B, A).normalize();
    const side = V().crossVectors(dir, V(0, 1, 0)).normalize();
    const fr = pts.map(() => ({ B: side.clone(), N: V(0, 1, 0) }));
    const prof = (t) => {
      if (t < 0.012) return [0.45 + 0.3 * (t / 0.012), 0.45 + 0.3 * (t / 0.012)];
      if (t < 0.07) return [0.76, 0.76];
      if (t < 0.1) { const k = sm(0.07, 0.1, t); return [0.76 + 0.24 * k, 0.76 + 0.24 * k]; }
      if (t < 0.62) return [1 - 0.08 * (t - 0.1), 1 - 0.08 * (t - 0.1)];
      if (t < 0.74) { const k = sm(0.62, 0.74, t); return [0.96 + 2.05 * k, 0.96 - 0.6 * k]; }
      if (t < 0.985) return [3.0 + 0.1 * Math.sin((t - 0.74) * 6), 0.36 - 0.12 * (t - 0.74) / 0.25];
      const k = (t - 0.985) / 0.015; return [3.0 * Math.sqrt(Math.max(0.05, 1 - k * k)), 0.22];
    };
    const u0 = sx > 0 ? 0.13 : 0.61;
    wood.sweep(pts, fr, circleProfile(0.022, 12), {
      smooth: true, scale: (i) => prof(i / N), uv: (len, f) => [u0 + len / LEN, stripV(STRIP.floor[0], f)],
      att: () => [0, 1.08, 1], caps: [true, true], capUV: (a, b) => endUV(sx > 0 ? 1 : 2, a / 0.13 + 0.5, b / 0.13 + 0.5),
    });
    // leather wrap where the oar works in the rowlock (dark rope material)
    const wrap = []; for (let i = 0; i <= 6; i++) wrap.push(V().lerpVectors(A, B, 0.2 + 0.1 * (i / 6)));
    rope.sweep(wrap, wrap.map(() => ({ B: side.clone(), N: V(0, 1, 0) })), circleProfile(0.0245, 12), { smooth: true, uv: (len, f) => [len / 0.02, f], att: () => [0, 0.45, 1] });
  }

  /* ------------------------------------------------ rowlocks */
  for (const sx of [1, -1]) {
    const z = 0.62, sv = solveSV(z, sheerY(0.6));
    sidePoint(sv.s, 1, p);
    const x = sx * (p.x + 0.005), yt = sheerY(sv.s) + 0.023;
    // bronze socket plate
    const plate = [V(x, yt + 0.002, z - 0.04), V(x, yt + 0.002, z + 0.04)];
    metal.sweep(plate, plate.map(() => ({ B: V(1, 0, 0), N: V(0, 1, 0) })), roundRect(0.022, 0.003, 0.002, 1), { caps: [true, true] });
    // U horn
    const arc = [], r = 0.03, cy = yt + 0.045;
    for (let i = 0; i <= 18; i++) { const a = -0.25 + (Math.PI + 0.5) * (i / 18); arc.push(V(x, cy - r * Math.sin(a), z + r * Math.cos(a))); }
    const fr = framesFromUp(arc, (i, up) => up.set(1, 0, 0));
    metal.sweep(arc, fr, circleProfile(0.0062, 8), { smooth: true, caps: [true, true] });
    const sh = [V(x, yt - 0.02, z), V(x, cy - r + 0.002, z)];
    metal.sweep(sh, sh.map(() => ({ B: V(1, 0, 0), N: V(0, 0, 1) })), circleProfile(0.0075, 8), { smooth: true });
    for (const dz of [-0.028, 0.028]) addDome(metal, V(x, yt + 0.0055, z + dz), V(0, 1, 0), 0.004, 0.0015, 5);
  }

  /* ------------------------------------------------ lantern pole (bamboo), port bow quarter */
  const lanternTip = V();
  {
    const z0 = -1.38, y0 = sheerY(0.2);
    const xi = innerHalfAt(z0, y0 - 0.12);
    const P0 = V(-(xi - 0.03), y0 - 0.16, z0), P1 = V(-(xi - 0.01), y0 + 0.55, z0 - 0.04);
    const P2 = V(-0.74, 1.58, -1.72), P3 = V(-0.7, 1.54, -2.02);
    const pts = bezier(P0, P1, P2, P3, 28);
    lanternTip.copy(P3);
    const fr = framesFromUp(pts, (i, up) => up.set(1, 0, 0));
    wood.sweep(pts, fr, circleProfile(0.017, 10), {
      smooth: true, scale: (i) => { const s = 1 - 0.35 * (i / 28); return [s, s]; },
      uv: (len, f) => [0.31 + len / LEN, stripV(STRIP.bamboo, f)], att: () => [0, 1, 1], caps: [true, true],
      capUV: (a, b) => endUV(6, a / 0.04 + 0.5, b / 0.04 + 0.5),
    });
    // rope lashings to the gunwale and a small hook at the tip
    for (const t of [0.12, 0.2]) {
      const c = bezier(P0, P1, P2, P3, 50)[Math.round(t * 50)];
      const ring = [];
      for (let i = 0; i <= 16; i++) { const a = (i / 16) * Math.PI * 2; ring.push(V(c.x + Math.cos(a) * 0.03 - 0.012, c.y + Math.sin(a) * 0.004 + i * 0.0006, c.z + Math.sin(a) * 0.024)); }
      ropeSweep(rope, ring, 0.0045, 5);
    }
    const hook = []; for (let i = 0; i <= 10; i++) { const a = (i / 10) * Math.PI * 1.4; hook.push(V(P3.x, P3.y - 0.02 - 0.018 * Math.sin(a), P3.z - 0.018 + 0.018 * Math.cos(a))); }
    metal.sweep(hook, framesFromUp(hook, (i, up) => up.set(1, 0, 0)), circleProfile(0.0028, 6), { smooth: true, caps: [true, true] });
  }

  /* ------------------------------------------------ coiled mooring line */
  const ropeTailStart = V();
  {
    const cz = -0.98, cx = -0.1, s = sAtChineZ(cz), fy = floorTop(s);
    const pts = [], R0 = 0.128, rr = 0.0105;
    const loops = 5, per = 44;
    for (let k = 0; k <= loops * per; k++) {
      const f = k / per, a = f * Math.PI * 2;
      const rad = R0 - 0.0065 * f + 0.005 * Math.sin(a * 3 + f) + 0.003 * Math.sin(a * 7 + 1.3);
      const y = fy + rr + 0.0175 * f + 0.003 * Math.sin(a * 2 + f * 2.1);
      pts.push(V(cx + Math.cos(a) * rad * 1.05, y, cz + Math.sin(a) * rad * 0.93));
    }
    const E = pts[pts.length - 1];
    const stem = stemPoint(1.07), szc = stem.z + 0.012, sy = stem.y;
    const bhY = sheerY(0.04) + 0.021 + rr;
    const lift = bezier(E, V(E.x + 0.05, E.y + 0.16, E.z - 0.25), V(0.05, bhY + 0.02, -1.95), V(0.045, bhY, -2.07), 16);
    pts.push(...lift.slice(1));
    // two round turns around the stem head
    const turns = [];
    for (let i = 1; i <= 40; i++) {
      const a = 0.05 + (i / 20) * Math.PI * 2;
      turns.push(V(Math.cos(a) * 0.048, sy - 0.035 + i * 0.0012 + 0.025 * (i < 6 ? (i - 6) / 6 : 0), szc + Math.sin(a) * 0.066));
    }
    const join = bezier(pts[pts.length - 1], V(0.06, bhY + 0.02, -2.12), V(0.06, sy - 0.05, szc + 0.03), turns[0], 6);
    pts.push(...join.slice(1), ...turns.slice(1));
    ropeSweep(rope, pts, rr, 7);
    ropeTailStart.copy(pts[pts.length - 1]);
  }

  /* ------------------------------------------------ woven basket (between the fore and mid thwarts) */
  {
    const c = V(0.21, floorTop(sAtChineZ(-0.28)) + 0.002, -0.28), H = 0.15, NA = 36, NH = 8;
    const rad = (t) => 0.085 + 0.032 * Math.sin(Math.PI * Math.min(1, t * 0.85)) - 0.006 * t;
    fabric.grid(NA, NH, (i, j, o) => {
      const a = (i / NA) * Math.PI * 2, t = j / NH, r = rad(t);
      o.p.set(c.x + Math.cos(a) * r, c.y + t * H, c.z + Math.sin(a) * r);
      const dr = (rad(t + 0.01) - r) / 0.01 / H;
      o.n.set(Math.cos(a), -dr, Math.sin(a)).normalize();
      o.u = (i / NA) * 0.5; o.v = 1 - t * 0.25; o.att = [0, 1, 0.7 + 0.3 * t];
    });
    // bottom
    const bc = fabric.vert(c, V(0, 1, 0), 0.25, 0.5);
    const ring = [];
    for (let i = 0; i <= NA; i++) { const a = (i / NA) * Math.PI * 2; ring.push(fabric.vert(V(c.x + Math.cos(a) * rad(0), c.y + 0.004, c.z + Math.sin(a) * rad(0)), V(0, 1, 0), 0.25 + Math.cos(a) * 0.1, 0.5 + Math.sin(a) * 0.2, [0, 0.9, 0.6])); }
    for (let i = 0; i < NA; i++) fabric.tri(bc, ring[i], ring[i + 1]);
    // rolled rim and a bent bamboo handle
    const rim = [];
    for (let i = 0; i <= NA; i++) { const a = (i / NA) * Math.PI * 2; rim.push(V(c.x + Math.cos(a) * rad(1), c.y + H + 0.004, c.z + Math.sin(a) * rad(1))); }
    fabric.sweep(rim, framesFromUp(rim, (i, up) => up.set(0, 1, 0)), circleProfile(0.009, 8), { smooth: true, uv: (len, f) => [len * 0.5 % 0.5, 0.3 + f * 0.04] });
    const hd = [];
    for (let i = 0; i <= 20; i++) { const a = (i / 20) * Math.PI; hd.push(V(c.x + Math.cos(a) * rad(1) * 0.98, c.y + H + Math.sin(a) * 0.12, c.z)); }
    fabric.sweep(hd, framesFromUp(hd, (i, up) => up.set(0, 0, 1)), roundRect(0.008, 0.004, 0.002, 1), { uv: (len, f) => [0.1 + len * 0.4, 0.6 + f * 0.04], caps: [true, true] });
  }

  /* ------------------------------------------------ folded indigo cloth on the fore thwart */
  {
    const th = THWARTS[0];
    const c = V(-0.24, THWART_TOP + 0.024, th.z + 0.01), h = V(0.115, 0.024, 0.085), r = 0.016;
    const inner = V(h.x - r, h.y - r, h.z - r);
    const cl = V(), d = V();
    const faces = [[0, 1, 2, 1], [0, 1, 2, -1], [1, 2, 0, 1], [1, 2, 0, -1], [2, 0, 1, 1], [2, 0, 1, -1]];
    for (const [ax, au, av, sg] of faces) {
      fabric.grid(8, 8, (i, j, o) => {
        const cc = [0, 0, 0]; cc[ax] = sg; cc[au] = -1 + 2 * (i / 8); cc[av] = -1 + 2 * (j / 8);
        const pp = V(cc[0] * h.x, cc[1] * h.y, cc[2] * h.z);
        cl.set(THREE.MathUtils.clamp(pp.x, -inner.x, inner.x), THREE.MathUtils.clamp(pp.y, -inner.y, inner.y), THREE.MathUtils.clamp(pp.z, -inner.z, inner.z));
        d.subVectors(pp, cl).normalize();
        o.p.copy(cl).addScaledVector(d, r);
        // soft sag, wrinkles and a central fold
        const wr = Math.sin(o.p.x * 70 + o.p.z * 30) * 0.0012 + Math.sin(o.p.z * 90) * 0.0008;
        o.p.y += -0.008 * (o.p.x / h.x) ** 2 - (o.p.y > 0 ? 0.004 * Math.exp(-(o.p.x * o.p.x) / 0.0004) : 0);
        o.p.addScaledVector(d, wr);
        o.n.copy(d);
        o.p.add(c);
        o.u = 0.5 + (0.5 + (o.p.x - c.x) / 0.32) * 0.5; o.v = 0.5 + (o.p.z - c.z + (ax === 1 ? 0 : o.p.y - c.y)) / 0.4;
        o.att = [0, 1, o.p.y > c.y ? 1 : 0.75];
      });
    }
    // flap draped over the forward edge of the thwart
    fabric.grid(6, 8, (i, j, o) => {
      const t = j / 8, x = c.x - 0.08 + 0.16 * (i / 6);
      const ang = t * Math.PI * 0.55;
      const z0 = th.z - th.depth / 2 + 0.02;
      o.p.set(x, THWART_TOP + 0.002 + 0.006 * Math.cos(ang) - Math.sin(ang) * 0.05 * t, z0 - Math.sin(ang) * 0.028 - 0.004);
      o.p.y += Math.sin(x * 60) * 0.002 * t;
      o.n.set(0, Math.cos(ang), -Math.sin(ang));
      o.u = 0.5 + (i / 6) * 0.25; o.v = 0.2 + t * 0.15; o.att = [0, 0.95, 0.9];
    });
  }

  /* ------------------------------------------------ rudder (own mesh) */
  const rudder = new GeomBuilder();
  const pivot = V(0, 0.44, 2.085), tilt = Math.atan2(0.15, 0.575);
  {
    const qinv = new THREE.Quaternion().setFromAxisAngle(V(1, 0, 0), -tilt);
    const poly = [[0.085, -0.36], [0.27, -0.52], [0.27, -0.72], [0.19, -0.8], [0.0, -0.8], [0, 0.14], [0.07, 0.14]];
    const TH = 0.024;
    const tb = rudder.count;
    for (const sx of [1, -1]) {
      const base = rudder.count;
      for (const [z, y] of poly) rudder.vert(V(sx * TH / 2, y, z + 0.012), V(sx, 0, 0), 0.6 + z / LEN * 3, stripV(STRIP.dark, (y + 0.8) / 0.95), [0, 1, 1]);
      for (let k = 1; k < poly.length - 1; k++) rudder.tri(base, base + k, base + k + 1);
    }
    for (let k = 0; k < poly.length; k++) {
      const a = poly[k], b = poly[(k + 1) % poly.length];
      const dz = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dz, dy);
      const nn = V(0, -dz / l, dy / l); if (nn.z * ((a[0] + b[0]) / 2 - 0.06) + nn.y * ((a[1] + b[1]) / 2 + 0.4) < 0) nn.negate();
      const i0 = rudder.vert(V(TH / 2, a[1], a[0] + 0.012), nn, 0, stripV(STRIP.dark, 0));
      const i1 = rudder.vert(V(TH / 2, b[1], b[0] + 0.012), nn, l * 0.5, stripV(STRIP.dark, 0));
      const i2 = rudder.vert(V(-TH / 2, b[1], b[0] + 0.012), nn, l * 0.5, stripV(STRIP.dark, 0.04));
      const i3 = rudder.vert(V(-TH / 2, a[1], a[0] + 0.012), nn, 0, stripV(STRIP.dark, 0.04));
      rudder.quad(i0, i1, i2, i3);
    }
    void tb;
    // tiller: world path converted into the rudder frame
    const W = bezier(V(0, 0.58, 2.1), V(0, 0.6, 1.9), V(0, 0.62, 1.7), V(0, 0.66, 1.5), 14);
    const loc = W.map((w) => w.clone().sub(pivot).applyQuaternion(qinv));
    const fr = framesFromUp(loc, (i, up) => up.set(1, 0, 0));
    rudder.sweep(loc, fr, circleProfile(0.02, 10), {
      smooth: true, scale: (i) => { const t = i / 14; const s = 1 - 0.3 * t + (t > 0.85 ? 0.25 * sm(0.85, 1, t) : 0); return [s, s * 1.15]; },
      uv: (len, f) => [0.2 + len / LEN, stripV(STRIP.thwart, f)], att: () => [0, 1, 1], caps: [true, true],
      capUV: (a, b) => endUV(10, a / 0.05 + 0.5, b / 0.05 + 0.5),
    });
    // head stock
    const hs = [V(0, 0.08, 0.035), V(0, 0.19, 0.035)];
    rudder.sweep(hs, hs.map(() => ({ B: V(1, 0, 0), N: V(0, 0, 1) })), roundRect(0.02, 0.035, 0.008, 2), {
      uv: (len, f) => [len, stripV(STRIP.dark, f)], caps: [true, true], capUV: (a, b) => endUV(11, a / 0.05 + 0.5, b / 0.07 + 0.5),
    });
    // gudgeons on the transom (static, metal)
    for (const yl of [0.0, -0.36]) {
      const wp = V(0, yl, 0).applyQuaternion(qinv.clone().invert()).add(pivot);
      const pts = [V(-0.03, wp.y, wp.z - 0.035), V(0.03, wp.y, wp.z - 0.035)];
      metal.sweep(pts, pts.map(() => ({ B: V(0, 0, 1), N: V(0, 1, 0) })), roundRect(0.028, 0.009, 0.004, 1), { caps: [true, true] });
    }
  }

  return { wood, metal, rope, fabric, rudder, rudderPivot: pivot, rudderTilt: tilt, lanternTip, ropeTailStart };
}

