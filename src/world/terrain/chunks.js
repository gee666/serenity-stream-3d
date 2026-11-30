// Streaming terrain chunks that follow the river centre line.
//
// Every chunk uses the same global column layout (lateral samples defined by
// shore distance / fraction of the half width), so neighbouring chunks share
// their boundary rows exactly whatever their row density (LOD). Normals come
// from finite differences on the grid; boundary rows use fixed-offset virtual
// rows so the lighting matches across seams.
import * as THREE from 'three';

export const CHUNK_LEN = 40;
/** Row segments per chunk per LOD (row spacing 0.83, 1.67, 3.33, 6.67 m). */
const LOD_ROWS = [48, 24, 12, 6];
const LOD_DZ = LOD_ROWS.map((r) => CHUNK_LEN / r);
const SEAM_DZ = 0.8;
/** LOD by distance of the chunk to the boat (m). */
const LOD_DIST = [50, 120, 230];

/**
 * Row step of a column at LOD 0, in rows: columns far from the shore keep
 * fewer rows (the strips between columns are zipper-stitched, so there are no
 * T-junctions). Every step divides the row count, so chunk boundary rows are
 * complete and neighbouring chunks of any LOD still share them exactly.
 */
function columnStep0(kind, v) {
  if (kind === 0) return v < 0.45 ? 2 : 1; // bed: the deep middle is smooth
  return v <= 14 ? 1 : v <= 32 ? 2 : v <= 70 ? 4 : v <= 130 ? 8 : 16;
}

/* ---------------- global column layout ---------------- */
function buildColumns() {
  // land shore distances: dense near the shore, then geometric
  const land = [];
  let s = 0;
  while (s < 9.5) { land.push(s); s += s < 1.5 ? 0.3 : 0.4; }
  let step = 0.5;
  while (s < 205) { land.push(s); step = Math.min(step * 1.16, 16); s += step; }
  land.push(205);
  // bed fractions t of the half width (0 centre, 1 shore), denser near the shore
  const NB = 28;
  const bed = [];
  for (let i = 1; i < NB; i++) { const u = i / NB; bed.push(1 - Math.pow(1 - u, 1.35)); }
  const cols = []; // { side, kind: 0 bed / 1 land, v }
  for (let i = land.length - 1; i >= 0; i--) cols.push({ side: -1, kind: 1, v: land[i] });
  for (let i = bed.length - 1; i >= 0; i--) cols.push({ side: -1, kind: 0, v: bed[i] });
  cols.push({ side: 0, kind: 0, v: 0 });
  for (let i = 0; i < bed.length; i++) cols.push({ side: 1, kind: 0, v: bed[i] });
  for (let i = 0; i < land.length; i++) cols.push({ side: 1, kind: 1, v: land[i] });
  const n = cols.length;
  const side = new Float32Array(n), kind = new Uint8Array(n), val = new Float32Array(n);
  cols.forEach((c, i) => { side[i] = c.side; kind[i] = c.kind; val[i] = c.v; });
  return { n, side, kind, val };
}

export function createChunkSystem(ctx, material) {
  const { riverGeo, quality, scene } = ctx;
  const COLS = buildColumns();
  const NC = COLS.n;

  const indexByLod = LOD_ROWS.map((R, lod) => {
    let maxStep = 1;
    while (R % (maxStep * 2) === 0) maxStep *= 2;
    const step = new Int32Array(NC);
    for (let j = 0; j < NC; j++) step[j] = Math.min(maxStep, Math.max(1, columnStep0(COLS.kind[j], COLS.val[j]) >> lod));
    const idx = [];
    // zipper between column j (rows multiple of step[j]) and j+1; rows run downstream (-z),
    // columns towards +x, so (L_i, R_i, L_i+1) and (L_i, R_i, R_i+1) are CCW seen from above.
    for (let j = 0; j < NC - 1; j++) {
      const sl = step[j], sr = step[j + 1];
      let l = 0, r = 0, flip = j & 1;
      while (l < R || r < R) {
        const ln = l + sl, rn = r + sr;
        const takeL = r >= R || (l < R && (ln < rn || (ln === rn && flip)));
        if (ln === rn) flip ^= 1;
        if (takeL) { idx.push(l * NC + j, r * NC + j + 1, ln * NC + j); l = ln; }
        else { idx.push(l * NC + j, r * NC + j + 1, rn * NC + j + 1); r = rn; }
      }
    }
    return new THREE.BufferAttribute(new Uint16Array(idx), 1);
  });

  // bank side per vertex (-1 left, +1 right, 0 centre line): same for every chunk of a LOD
  const sideByLod = LOD_ROWS.map((R) => {
    const a = new Float32Array((R + 1) * NC);
    for (let i = 0; i <= R; i++) for (let j = 0; j < NC; j++) a[i * NC + j] = COLS.side[j];
    return new THREE.BufferAttribute(a, 1);
  });

  // pooled geometries per LOD
  const pool = LOD_DZ.map(() => []);
  function takeGeometry(lod) {
    const g = pool[lod].pop();
    if (g) return g;
    const rows = LOD_ROWS[lod] + 1;
    const nv = rows * NC;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(nv * 3), 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(nv * 3), 3));
    geo.setAttribute('aShore', new THREE.BufferAttribute(new Float32Array(nv), 1));
    geo.setAttribute('aSide', sideByLod[lod]);
    geo.setIndex(indexByLod[lod]);
    geo.userData.lod = lod;
    geo.userData.rows = rows;
    return geo;
  }

  // scratch rows for normals
  const rowA = new Float32Array(NC * 3), rowB = new Float32Array(NC * 3);

  /** Fill one row of positions (x,y,z) and optional shore distances. */
  function evalRow(z, out, o, shore, so) {
    const c = riverGeo.riverCenter(z), hw = riverGeo.riverHalfWidth(z);
    for (let j = 0; j < NC; j++) {
      const sd = COLS.side[j], v = COLS.val[j];
      let x, s;
      if (COLS.kind[j] === 0) { x = c + sd * hw * v; s = -hw * (1 - v); }
      else { x = c + sd * (hw + v); s = v; }
      const p = o + j * 3;
      out[p] = x; out[p + 1] = riverGeo.terrainHeight(x, z); out[p + 2] = z;
      if (shore) shore[so + j] = s;
    }
  }

  /** Normals of row `pos[o..]` given the row upstream (+z) `up` and downstream `dn`. */
  function rowNormals(pos, o, up, uo, dn, dno, nrm) {
    for (let j = 0; j < NC; j++) {
      const jl = j > 0 ? j - 1 : j, jr = j < NC - 1 ? j + 1 : j;
      const ax = pos[o + jr * 3] - pos[o + jl * 3];
      const ay = pos[o + jr * 3 + 1] - pos[o + jl * 3 + 1];
      const az = pos[o + jr * 3 + 2] - pos[o + jl * 3 + 2];
      const bx = up[uo + j * 3] - dn[dno + j * 3];
      const by = up[uo + j * 3 + 1] - dn[dno + j * 3 + 1];
      const bz = up[uo + j * 3 + 2] - dn[dno + j * 3 + 2];
      // n = b x a
      let nx = by * az - bz * ay, ny = bz * ax - bx * az, nz = bx * ay - by * ax;
      const inv = 1 / Math.hypot(nx, ny, nz);
      const p = o + j * 3;
      nrm[p] = nx * inv; nrm[p + 1] = ny * inv; nrm[p + 2] = nz * inv;
    }
  }

  /**
   * Incremental chunk build job. step(budgetMs) returns true when done.
   */
  function makeJob(chunk, lod) {
    const geo = takeGeometry(lod);
    const rows = geo.userData.rows;
    const dz = LOD_DZ[lod];
    const pos = geo.attributes.position.array, nrm = geo.attributes.normal.array, sh = geo.attributes.aShore.array;
    const z0 = chunk.z0;
    let phase = 0, i = 0;
    return {
      chunk, lod, geo,
      step(deadline) {
        while (performance.now() < deadline || deadline === Infinity) {
          if (phase === 0) { // positions
            evalRow(z0 - i * dz, pos, i * NC * 3, sh, i * NC);
            if (++i >= rows) { phase = 1; i = 0; }
          } else if (phase === 1) { // normals
            const o = i * NC * 3;
            if (i === 0 || i === rows - 1) {
              const z = z0 - i * dz;
              evalRow(z + SEAM_DZ, rowA, 0);
              evalRow(z - SEAM_DZ, rowB, 0);
              rowNormals(pos, o, rowA, 0, rowB, 0, nrm);
            } else {
              rowNormals(pos, o, pos, o - NC * 3, pos, o + NC * 3, nrm);
            }
            if (++i >= rows) phase = 2;
          } else {
            geo.attributes.position.needsUpdate = true;
            geo.attributes.normal.needsUpdate = true;
            geo.attributes.aShore.needsUpdate = true;
            geo.computeBoundingSphere();
            geo.computeBoundingBox();
            return true;
          }
          if (deadline === Infinity) continue;
        }
        return false;
      },
    };
  }

  /* ---------------- streaming ---------------- */
  const chunks = new Map(); // k -> chunk
  const queue = [];
  let job = null;
  let version = -1;

  function chunkZ0(k) { return -k * CHUNK_LEN; }
  function chunkDist(k, bz) {
    const zA = chunkZ0(k), zB = zA - CHUNK_LEN;
    return Math.max(0, bz - zA, zB - bz);
  }
  function lodFor(dist) { return dist < LOD_DIST[0] ? 0 : dist < LOD_DIST[1] ? 1 : dist < LOD_DIST[2] ? 2 : 3; }

  function newChunk(k) {
    const mesh = new THREE.Mesh(new THREE.BufferGeometry(), material);
    mesh.name = 'terrainChunk' + k;
    mesh.receiveShadow = true;
    mesh.castShadow = false;
    mesh.matrixAutoUpdate = false;
    mesh.visible = false;
    scene.add(mesh);
    const chunk = { k, z0: chunkZ0(k), mesh, lod: -1, wantLod: -1, building: false, ready: false };
    chunks.set(k, chunk);
    return chunk;
  }

  function releaseGeometry(geo) {
    if (geo) pool[geo.userData.lod].push(geo);
  }

  function finish(j) {
    const c = j.chunk;
    c.building = false;
    if (!chunks.has(c.k) || chunks.get(c.k) !== c) { releaseGeometry(j.geo); return; }
    const old = c.ready ? c.mesh.geometry : null;
    c.mesh.geometry = j.geo;
    c.mesh.visible = true;
    c.lod = j.lod;
    c.ready = true;
    if (old && old !== j.geo) releaseGeometry(old);
    api.onChunkReady?.(c);
  }

  function removeChunk(c) {
    if (job && job.chunk === c) { releaseGeometry(job.geo); job = null; }
    if (c.ready) releaseGeometry(c.mesh.geometry);
    scene.remove(c.mesh);
    chunks.delete(c.k);
    api.onChunkRemoved?.(c);
  }

  function range(bz) {
    const a = Math.floor(-(bz + 60) / CHUNK_LEN);
    const b = Math.floor(-(bz - quality.drawDistance) / CHUNK_LEN);
    return [a, b];
  }

  /** Update the wanted set. sync=true builds everything needed right now. */
  function update(bz, sync, budgetMs) {
    const [a, b] = range(bz);
    for (const c of chunks.values()) if (c.k < a || c.k > b) removeChunk(c);
    for (let k = a; k <= b; k++) {
      let c = chunks.get(k);
      if (!c) c = newChunk(k);
      c.wantLod = lodFor(chunkDist(k, bz));
      c.mesh.castShadow = chunkDist(k, bz) < quality.shadowRange + 10;
    }
    // missing chunks near the boat (warp) -> synchronous
    const kb = Math.floor(-bz / CHUNK_LEN);
    for (let k = kb - 1; k <= kb + 1; k++) {
      const c = chunks.get(k);
      if (c && !c.ready) { sync = true; break; }
    }
    const deadline = sync ? Infinity : performance.now() + budgetMs;
    for (;;) {
      if (!job) {
        // pick: not-ready chunks nearest first, then LOD changes nearest first
        let best = null, bestScore = 1e9;
        for (const c of chunks.values()) {
          if (c.ready && c.lod === c.wantLod) continue;
          const d = chunkDist(c.k, bz) + (c.ready ? 1000 : 0);
          if (d < bestScore) { bestScore = d; best = c; }
        }
        if (!best) break;
        best.building = true;
        job = makeJob(best, best.wantLod);
      }
      const done = job.step(deadline);
      if (!done) break;
      finish(job);
      job = null;
      if (!sync && performance.now() >= deadline) break;
    }
  }

  function reset(bz) {
    for (const c of [...chunks.values()]) removeChunk(c);
    if (job) { releaseGeometry(job.geo); job = null; }
    update(bz, true, 0);
  }

  function dispose() {
    for (const c of [...chunks.values()]) removeChunk(c);
    for (const list of pool) for (const g of list) g.dispose();
  }

  const api = { chunks, update, reset, dispose, CHUNK_LEN, onChunkReady: null, onChunkRemoved: null, columns: COLS };
  return api;
}
