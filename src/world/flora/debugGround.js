// Debug-only ground (URL ?floraground=1) so flora can be judged while the terrain
// module is still a stub. Built from riverGeo.terrainHeight, like the real terrain.
import * as THREE from 'three';

export function createDebugGround(ctx) {
  const { scene, riverGeo } = ctx;
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 });
  let mesh = null, builtAt = 1e9;
  const NZ = 260, NS = 70, LEN = 640;
  function build(z0) {
    const pos = [], col = [], idx = [];
    const c = new THREE.Color();
    for (const side of [-1, 1]) {
      const base = pos.length / 3;
      for (let i = 0; i <= NZ; i++) {
        const z = z0 + 80 - (i / NZ) * LEN;
        const cx = riverGeo.riverCenter(z), hw = riverGeo.riverHalfWidth(z);
        for (let j = 0; j <= NS; j++) {
          const t = j / NS;
          const s = -hw + (t * t) * (hw + 150) - 0.01;
          const x = cx + side * (hw + s);
          const y = riverGeo.terrainHeight(x, z);
          pos.push(x, y, z);
          if (y < 0) c.setRGB(0.12, 0.1, 0.07); else if (s < 0.8) c.setRGB(0.28, 0.24, 0.17);
          else c.setRGB(0.09 + 0.03 * Math.sin(x * 0.3), 0.14, 0.05);
          col.push(c.r, c.g, c.b);
        }
      }
      for (let i = 0; i < NZ; i++) for (let j = 0; j < NS; j++) {
        const a = base + i * (NS + 1) + j, b = a + NS + 1;
        if (side > 0) idx.push(a, b, a + 1, a + 1, b, b + 1); else idx.push(a, a + 1, b, a + 1, b + 1, b);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    if (mesh) { scene.remove(mesh); mesh.geometry.dispose(); }
    mesh = new THREE.Mesh(g, mat);
    mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    scene.add(mesh);
    builtAt = z0;
  }
  return {
    update() {
      const z = ctx.boat.position.z;
      if (Math.abs(z - builtAt) > 200) build(z);
    },
    reset() { builtAt = 1e9; },
    dispose() { if (mesh) { scene.remove(mesh); mesh.geometry.dispose(); } mat.dispose(); },
  };
}
