// Small mesh builder for procedural flora. Every vertex carries:
//   position, normal, uv (atlas), color (rgb, baked variation / AO),
//   aWind (x: trunk bend weight in local metres, y: branch / hang weight,
//          z: leaf flutter weight (also marks translucent foliage), w: phase),
//   aTint (how much the per-instance colour applies: 1 petals/leaves, 0 stems).
import * as THREE from 'three';

export class GeoBuilder {
  constructor() {
    this.p = []; this.n = []; this.uv = []; this.c = []; this.w = []; this.t = []; this.i = [];
    this.vc = 0;
    // Current vertex state, set before calling v().
    this.col = [1, 1, 1];
    this.wind = [0, 0, 0, 0];
    this.tint = 1;
  }

  /** Push a vertex with the current colour / wind / tint state. Returns its index. */
  v(x, y, z, nx, ny, nz, u, uv) {
    this.p.push(x, y, z);
    const l = Math.hypot(nx, ny, nz) || 1;
    this.n.push(nx / l, ny / l, nz / l);
    this.uv.push(u, uv);
    this.c.push(this.col[0], this.col[1], this.col[2]);
    this.w.push(this.wind[0], this.wind[1], this.wind[2], this.wind[3]);
    this.t.push(this.tint);
    return this.vc++;
  }

  tri(a, b, c) { this.i.push(a, b, c); }
  quad(a, b, c, d) { this.i.push(a, b, c, a, c, d); }

  get triangles() { return this.i.length / 3; }

  /** Append another builder's content, optionally transformed by a Matrix4. */
  append(o, m) {
    const base = this.vc;
    const v = new THREE.Vector3(), nv = new THREE.Vector3();
    const nm = m ? new THREE.Matrix3().getNormalMatrix(m) : null;
    for (let k = 0; k < o.vc; k++) {
      v.set(o.p[k * 3], o.p[k * 3 + 1], o.p[k * 3 + 2]);
      nv.set(o.n[k * 3], o.n[k * 3 + 1], o.n[k * 3 + 2]);
      if (m) { v.applyMatrix4(m); nv.applyMatrix3(nm).normalize(); }
      this.p.push(v.x, v.y, v.z); this.n.push(nv.x, nv.y, nv.z);
    }
    this.uv.push(...o.uv); this.c.push(...o.c); this.w.push(...o.w); this.t.push(...o.t);
    for (const idx of o.i) this.i.push(idx + base);
    this.vc += o.vc;
  }

  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    g.setAttribute('aWind', new THREE.Float32BufferAttribute(this.w, 4));
    g.setAttribute('aTint', new THREE.Float32BufferAttribute(this.t, 1));
    g.setIndex(this.vc > 65535 ? new THREE.Uint32BufferAttribute(this.i, 1) : new THREE.Uint16BufferAttribute(this.i, 1));
    g.computeBoundingSphere();
    return g;
  }
}

/* ------------------------------------------------------------------ */
/* Shared shape helpers                                                */
/* ------------------------------------------------------------------ */

const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _t = new THREE.Vector3();
const _up = new THREE.Vector3(0, 1, 0), _x = new THREE.Vector3(1, 0, 0);

/** Build an orthonormal frame (u, v) perpendicular to t, continuing `prevU` if given. */
export function frameFor(t, prevU, outU, outV) {
  if (prevU) {
    outU.copy(prevU).addScaledVector(t, -prevU.dot(t));
    if (outU.lengthSq() < 1e-6) outU.copy(Math.abs(t.y) < 0.9 ? _up : _x).cross(t);
  } else {
    outU.copy(Math.abs(t.y) < 0.9 ? _up : _x).cross(t);
  }
  outU.normalize();
  outV.crossVectors(t, outU).normalize();
}

/**
 * Tube along a polyline. pts: Vector3[], radii: number[], per-point wind
 * arrays (bend, branch), uv band [v0, v1] around, `uScale` u per metre along.
 * Optional `windAt(k)` returns [bend, branch, phase]. Capped at the end with a point.
 */
export function tube(b, pts, radii, sides, band, uScale, windAt, uOffset = 0) {
  const n = pts.length;
  const U = new THREE.Vector3(), V = new THREE.Vector3();
  let prevU = null;
  const pu = new THREE.Vector3();
  let along = uOffset;
  const rows = [];
  for (let k = 0; k < n; k++) {
    if (k === 0) _t.subVectors(pts[1], pts[0]);
    else if (k === n - 1) _t.subVectors(pts[k], pts[k - 1]);
    else _t.subVectors(pts[k + 1], pts[k - 1]);
    _t.normalize();
    frameFor(_t, prevU, U, V);
    pu.copy(U); prevU = pu;
    if (k > 0) along += pts[k].distanceTo(pts[k - 1]);
    const w = windAt(k);
    b.wind = [w[0], w[1], 0, w[2]];
    const row = b.vc;
    for (let s = 0; s <= sides; s++) {
      const a = (s / sides) * Math.PI * 2;
      const ca = Math.cos(a), sa = Math.sin(a);
      _a.copy(U).multiplyScalar(ca).addScaledVector(V, sa);
      const r = radii[k];
      b.v(pts[k].x + _a.x * r, pts[k].y + _a.y * r, pts[k].z + _a.z * r, _a.x, _a.y, _a.z,
        along * uScale, band[0] + (band[1] - band[0]) * (s / sides));
    }
    rows.push(row);
  }
  for (let k = 0; k < n - 1; k++) {
    const r0 = rows[k], r1 = rows[k + 1];
    for (let s = 0; s < sides; s++) b.quad(r0 + s, r0 + s + 1, r1 + s + 1, r1 + s);
  }
  return along;
}

/**
 * A leaf card: quad centred on `c` spanning `ax` (half width vector) and
 * running from c - ay*0 (base) to c + ay (tip) when baseAnchored, or centred.
 * uvr: [u0, v0, u1, v1] (v1 = card base). Optional fold gives a V crease (4 tris).
 * normal: shading normal for all verts. flutter weights: base fb, tip ft.
 */
export function card(b, base, ax, ay, uvr, normal, wBase, wTip, fold = 0, centred = false) {
  const [u0, v0, u1, v1] = uvr;
  const o = centred ? -0.5 : 0;
  // base row
  const bx = base.x + ay.x * o, by = base.y + ay.y * o, bz = base.z + ay.z * o;
  const tx = bx + ay.x, ty = by + ay.y, tz = bz + ay.z;
  const nx = normal.x, ny = normal.y, nz = normal.z;
  const um = (u0 + u1) * 0.5;
  if (fold) {
    // crease along the card's axis: lift the centre line along the normal
    _b.crossVectors(ax, ay).normalize().multiplyScalar(fold);
    b.wind = wBase;
    const i0 = b.v(bx - ax.x, by - ax.y, bz - ax.z, nx, ny, nz, u0, v1);
    const i1 = b.v(bx + _b.x, by + _b.y, bz + _b.z, nx, ny, nz, um, v1);
    const i2 = b.v(bx + ax.x, by + ax.y, bz + ax.z, nx, ny, nz, u1, v1);
    b.wind = wTip;
    const i3 = b.v(tx - ax.x, ty - ax.y, tz - ax.z, nx, ny, nz, u0, v0);
    const i4 = b.v(tx + _b.x, ty + _b.y, tz + _b.z, nx, ny, nz, um, v0);
    const i5 = b.v(tx + ax.x, ty + ax.y, tz + ax.z, nx, ny, nz, u1, v0);
    b.quad(i0, i1, i4, i3); b.quad(i1, i2, i5, i4);
  } else {
    b.wind = wBase;
    const i0 = b.v(bx - ax.x, by - ax.y, bz - ax.z, nx, ny, nz, u0, v1);
    const i1 = b.v(bx + ax.x, by + ax.y, bz + ax.z, nx, ny, nz, u1, v1);
    b.wind = wTip;
    const i2 = b.v(tx + ax.x, ty + ax.y, tz + ax.z, nx, ny, nz, u1, v0);
    const i3 = b.v(tx - ax.x, ty - ax.y, tz - ax.z, nx, ny, nz, u0, v0);
    b.quad(i0, i1, i2, i3);
  }
}

/**
 * A curved ribbon (blade, strap leaf, petal strip) along a polyline with width
 * per point. `side` is the width direction per point (Vector3[]), normals given
 * per point. uv: u across [u0,u1], v along from vBase to vTip.
 * windAt(k, t) -> [bend, branch, flutter, phase].
 */
export function ribbon(b, pts, widths, sides, normals, uvr, windAt) {
  const [u0, v0, u1, v1] = uvr;
  const n = pts.length;
  let prev = -1;
  for (let k = 0; k < n; k++) {
    const t = k / (n - 1);
    b.wind = windAt(k, t);
    const p = pts[k], s = sides[k], w = widths[k], nn = normals[k];
    const v = v1 + (v0 - v1) * t;
    const i0 = b.v(p.x - s.x * w, p.y - s.y * w, p.z - s.z * w, nn.x, nn.y, nn.z, u0, v);
    const i1 = b.v(p.x + s.x * w, p.y + s.y * w, p.z + s.z * w, nn.x, nn.y, nn.z, u1, v);
    if (prev >= 0) b.quad(prev, prev + 1, i1, i0);
    prev = i0;
  }
}

export const V3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
