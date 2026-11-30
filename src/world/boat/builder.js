// Small mesh builder used for every static boat part. Collects vertices with
// position, normal, uv and a per-vertex `aWood` triple:
//   x = exterior hull flag (waterline/wet effects), y = tone multiplier, z = baked AO.
// Triangle winding is fixed automatically against the vertex normals.
import * as THREE from 'three';

const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3();
const _e1 = new THREE.Vector3(), _e2 = new THREE.Vector3();

export class GeomBuilder {
  constructor() {
    this.pos = []; this.nor = []; this.uv = []; this.att = []; this.idx = [];
    /** default aWood value for following vertices */
    this.attr = [0, 1, 1];
  }
  get count() { return this.pos.length / 3; }

  vert(p, n, u, v, att = this.attr) {
    this.pos.push(p.x, p.y, p.z);
    this.nor.push(n.x, n.y, n.z);
    this.uv.push(u, v);
    this.att.push(att[0], att[1], att[2]);
    return this.pos.length / 3 - 1;
  }

  /** Triangle with winding chosen so the face normal agrees with the vertex normals. */
  tri(i, j, k) {
    const P = this.pos, N = this.nor;
    _a.fromArray(P, i * 3); _b.fromArray(P, j * 3); _c.fromArray(P, k * 3);
    _e1.subVectors(_b, _a); _e2.subVectors(_c, _a); _e1.cross(_e2);
    const d = _e1.x * (N[i * 3] + N[j * 3] + N[k * 3]) + _e1.y * (N[i * 3 + 1] + N[j * 3 + 1] + N[k * 3 + 1])
      + _e1.z * (N[i * 3 + 2] + N[j * 3 + 2] + N[k * 3 + 2]);
    if (d >= 0) this.idx.push(i, j, k); else this.idx.push(i, k, j);
  }
  quad(a, b, c, d) { this.tri(a, b, c); this.tri(a, c, d); }

  /**
   * Regular grid. fn(i, j, o) must set o.p (Vector3), o.n (Vector3), o.u, o.v and optionally o.att.
   * i in [0, nu], j in [0, nv].
   */
  grid(nu, nv, fn) {
    const o = { p: new THREE.Vector3(), n: new THREE.Vector3(), u: 0, v: 0, att: null };
    const base = this.count;
    for (let i = 0; i <= nu; i++) {
      for (let j = 0; j <= nv; j++) {
        o.att = null;
        fn(i, j, o);
        this.vert(o.p, o.n, o.u, o.v, o.att ?? this.attr);
      }
    }
    const row = nv + 1;
    for (let i = 0; i < nu; i++) {
      for (let j = 0; j < nv; j++) {
        const a = base + i * row + j;
        this.quad(a, a + row, a + row + 1, a + 1);
      }
    }
    return base;
  }

  /**
   * Sweep a 2D profile along a path.
   *  pts: Vector3[]; frames: [{ B, N }] per point (profile point (a, b) -> P + B*a + N*b)
   *  profile: [[a, b], ...] closed polygon
   *  opts.smooth: smooth normals around (round profiles); otherwise flat facets
   *  opts.uv(len, perimFrac, edgeIndex) -> [u, v]
   *  opts.scale(i) -> [sa, sb] per-point profile scale
   *  opts.caps: [startCap, endCap] booleans; opts.capUV(a, b, end) -> [u, v]
   *  opts.att(i) -> aWood for point i
   */
  sweep(pts, frames, profile, opts = {}) {
    const n = pts.length, m = profile.length;
    const lens = [0];
    for (let i = 1; i < n; i++) lens.push(lens[i - 1] + pts[i].distanceTo(pts[i - 1]));
    let perim = 0; const pl = [0];
    for (let k = 0; k < m; k++) {
      const p0 = profile[k], p1 = profile[(k + 1) % m];
      perim += Math.hypot(p1[0] - p0[0], p1[1] - p0[1]); pl.push(perim);
    }
    const uvf = opts.uv ?? ((len, f) => [len, f]);
    const P = new THREE.Vector3(), Nn = new THREE.Vector3();
    const edgeN = profile.map((p0, k) => {
      const p1 = profile[(k + 1) % m];
      const dx = p1[0] - p0[0], dy = p1[1] - p0[1], l = Math.hypot(dx, dy) || 1;
      return [dy / l, -dx / l];
    });
    // orient: profile centroid -> make normals point away from centroid
    let cx = 0, cy = 0; for (const p of profile) { cx += p[0]; cy += p[1]; } cx /= m; cy /= m;
    for (let k = 0; k < m; k++) {
      const p = profile[k], e = edgeN[k];
      if ((p[0] - cx) * e[0] + (p[1] - cy) * e[1] < 0) { e[0] = -e[0]; e[1] = -e[1]; }
    }
    const vn = profile.map((_, k) => {
      const e0 = edgeN[(k + m - 1) % m], e1 = edgeN[k];
      const x = e0[0] + e1[0], y = e0[1] + e1[1], l = Math.hypot(x, y) || 1;
      return [x / l, y / l];
    });
    const place = (i, a, b, out) => {
      const f = frames[i], s = opts.scale ? opts.scale(i) : null;
      const sa = s ? s[0] : 1, sb = s ? s[1] : 1;
      return out.copy(pts[i]).addScaledVector(f.B, a * sa).addScaledVector(f.N, b * sb);
    };
    const dirN = (i, na, nb, out) => out.copy(frames[i].B).multiplyScalar(na).addScaledVector(frames[i].N, nb).normalize();
    if (opts.smooth) {
      const base = this.count;
      for (let i = 0; i < n; i++) {
        const att = opts.att ? opts.att(i) : this.attr;
        for (let k = 0; k <= m; k++) {
          const kk = k % m, p = profile[kk];
          place(i, p[0], p[1], P); dirN(i, vn[kk][0], vn[kk][1], Nn);
          const uv = uvf(lens[i], pl[k] / perim, kk, pl[k]);
          this.vert(P, Nn, uv[0], uv[1], att);
        }
      }
      const row = m + 1;
      for (let i = 0; i < n - 1; i++) for (let k = 0; k < m; k++) {
        const a = base + i * row + k; this.quad(a, a + row, a + row + 1, a + 1);
      }
    } else {
      for (let k = 0; k < m; k++) {
        const p0 = profile[k], p1 = profile[(k + 1) % m], e = edgeN[k];
        const base = this.count;
        for (let i = 0; i < n; i++) {
          const att = opts.att ? opts.att(i) : this.attr;
          dirN(i, e[0], e[1], Nn);
          place(i, p0[0], p0[1], P); let uv = uvf(lens[i], pl[k] / perim, k, pl[k]); this.vert(P, Nn, uv[0], uv[1], att);
          place(i, p1[0], p1[1], P); uv = uvf(lens[i], pl[k + 1] / perim, k, pl[k + 1]); this.vert(P, Nn, uv[0], uv[1], att);
        }
        for (let i = 0; i < n - 1; i++) { const a = base + i * 2; this.quad(a, a + 2, a + 3, a + 1); }
      }
    }
    const caps = opts.caps ?? [false, false];
    for (let c = 0; c < 2; c++) {
      if (!caps[c]) continue;
      const i = c === 0 ? 0 : n - 1;
      const t = c === 0 ? _a.subVectors(pts[0], pts[1]) : _a.subVectors(pts[n - 1], pts[n - 2]);
      const nrm = t.normalize().clone();
      const att = opts.att ? opts.att(i) : this.attr;
      const capUV = opts.capUV ?? ((a, b) => [a, b]);
      const base = this.count;
      for (let k = 0; k < m; k++) {
        place(i, profile[k][0], profile[k][1], P);
        const uv = capUV(profile[k][0], profile[k][1], c);
        this.vert(P, nrm, uv[0], uv[1], att);
      }
      for (let k = 1; k < m - 1; k++) this.tri(base, base + k, base + k + 1);
    }
  }

  /** Append a mirrored (x -> -x) copy of vertices [from, count). */
  mirrorX(from = 0) {
    const end = this.count, P = this.pos, N = this.nor, map = new Map();
    for (let i = from; i < end; i++) {
      map.set(i, this.count);
      P.push(-P[i * 3], P[i * 3 + 1], P[i * 3 + 2]);
      N.push(-N[i * 3], N[i * 3 + 1], N[i * 3 + 2]);
      this.uv.push(this.uv[i * 2] + 0.375, this.uv[i * 2 + 1]);
      this.att.push(this.att[i * 3], this.att[i * 3 + 1], this.att[i * 3 + 2]);
    }
    const I = this.idx, ni = I.length;
    for (let t = 0; t < ni; t += 3) {
      const a = I[t], b = I[t + 1], c = I[t + 2];
      if (a >= from && b >= from && c >= from) I.push(map.get(a), map.get(c), map.get(b));
    }
  }

  /** Append another builder's content. */
  append(o) {
    const off = this.count;
    this.pos.push(...o.pos); this.nor.push(...o.nor); this.uv.push(...o.uv); this.att.push(...o.att);
    for (const i of o.idx) this.idx.push(i + off);
  }

  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute('aWood', new THREE.Float32BufferAttribute(this.att, 3));
    g.setIndex(this.count > 65535 ? new THREE.Uint32BufferAttribute(this.idx, 1) : new THREE.Uint16BufferAttribute(this.idx, 1));
    g.computeBoundingSphere();
    g.computeBoundingBox();
    return g;
  }
}

/** Frames for a path given an "up" hint: B = side (perp to tangent and up), N = up-ish. */
export function framesFromUp(pts, upFn) {
  const out = [], T = new THREE.Vector3(), up = new THREE.Vector3();
  for (let i = 0; i < pts.length; i++) {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)];
    T.subVectors(b, a).normalize();
    upFn(i, up);
    const B = new THREE.Vector3().crossVectors(T, up).normalize();
    const N = new THREE.Vector3().crossVectors(B, T).normalize();
    out.push({ B, N, T: T.clone() });
  }
  return out;
}

export function circleProfile(r, n, rb = r) {
  const p = [];
  for (let k = 0; k < n; k++) { const a = (k / n) * Math.PI * 2; p.push([Math.cos(a) * r, Math.sin(a) * rb]); }
  return p;
}

/** Rounded rectangle profile (half sizes ha, hb, corner radius r). */
export function roundRect(ha, hb, r, seg = 2) {
  const p = [];
  const cs = [[ha - r, hb - r, 0], [-ha + r, hb - r, 1], [-ha + r, -hb + r, 2], [ha - r, -hb + r, 3]];
  for (const [cx, cy, q] of cs) {
    for (let k = 0; k <= seg; k++) {
      const a = (q + k / seg) * Math.PI / 2;
      p.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]);
    }
  }
  return p;
}

/** Small dome (rivet head) at p facing n. */
export function addDome(bld, p, n, r, h, seg = 6) {
  const t1 = new THREE.Vector3(), t2 = new THREE.Vector3(), P = new THREE.Vector3(), N = new THREE.Vector3();
  t1.set(Math.abs(n.y) < 0.9 ? 0 : 1, Math.abs(n.y) < 0.9 ? 1 : 0, 0).cross(n).normalize();
  t2.crossVectors(n, t1);
  const top = bld.vert(P.copy(p).addScaledVector(n, h), n, 0.5, 0.5);
  const ring1 = [], ring0 = [];
  for (let k = 0; k < seg; k++) {
    const a = (k / seg) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a);
    N.copy(t1).multiplyScalar(c * 0.7).addScaledVector(t2, s * 0.7).addScaledVector(n, 0.7).normalize();
    ring1.push(bld.vert(P.copy(p).addScaledVector(t1, c * r * 0.6).addScaledVector(t2, s * r * 0.6).addScaledVector(n, h * 0.8), N, 0.5 + c * 0.3, 0.5 + s * 0.3));
    N.copy(t1).multiplyScalar(c).addScaledVector(t2, s).addScaledVector(n, 0.3).normalize();
    ring0.push(bld.vert(P.copy(p).addScaledVector(t1, c * r).addScaledVector(t2, s * r), N, 0.5 + c * 0.5, 0.5 + s * 0.5));
  }
  for (let k = 0; k < seg; k++) {
    const k1 = (k + 1) % seg;
    bld.tri(top, ring1[k], ring1[k1]);
    bld.quad(ring1[k], ring0[k], ring0[k1], ring1[k1]);
  }
}
