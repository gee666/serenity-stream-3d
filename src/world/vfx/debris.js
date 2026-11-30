// Crash debris: a handful of broken planks (opaque, lit, reflected) that float
// away with the current, bobbing and turning, then slowly sink.

export function createDebris(ctx) {
  const { THREE, water, boat } = ctx;
  const N = 9;
  const geo = new THREE.BoxGeometry(1, 0.035, 0.13, 4, 1, 1);
  // splintered ends: jag the end vertices
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i);
    if (Math.abs(x) > 0.49) p.setX(i, x + Math.sign(x) * (Math.sin(p.getZ(i) * 90 + x * 7) * 0.05 + 0.02));
  }
  geo.computeVertexNormals();
  // weathered, wet cedar grain
  const cv = document.createElement('canvas');
  cv.width = 512; cv.height = 64;
  const g = cv.getContext('2d');
  g.fillStyle = '#6a5440'; g.fillRect(0, 0, 512, 64);
  for (let i = 0; i < 70; i++) {
    const y = Math.random() * 64, w = 0.6 + Math.random() * 2.2, l = Math.random() * 0.25;
    g.strokeStyle = `rgba(${40 + l * 80 | 0},${28 + l * 60 | 0},${18 + l * 40 | 0},${0.25 + Math.random() * 0.35})`;
    g.lineWidth = w;
    g.beginPath(); g.moveTo(0, y);
    for (let x = 0; x <= 512; x += 32) g.lineTo(x, y + Math.sin(x * 0.01 + i) * 2.5 + (Math.random() - 0.5));
    g.stroke();
  }
  for (let i = 0; i < 4; i++) {
    const x = Math.random() * 512, y = Math.random() * 64;
    const r = g.createRadialGradient(x, y, 1, x, y, 9);
    r.addColorStop(0, 'rgba(35,22,12,0.9)'); r.addColorStop(1, 'rgba(35,22,12,0)');
    g.fillStyle = r; g.beginPath(); g.ellipse(x, y, 12, 5, 0, 0, 6.3); g.fill();
  }
  g.fillStyle = 'rgba(150,150,140,0.18)'; g.fillRect(0, 0, 512, 64);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
  const material = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.55, metalness: 0 });
  const mesh = new THREE.InstancedMesh(geo, material, N);
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.count = 0;
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.frustumCulled = false;
  mesh.name = 'vfx.debris';
  const c = new THREE.Color();
  for (let i = 0; i < N; i++) { const k = 0.55 + Math.random() * 0.3; mesh.setColorAt(i, c.setRGB(k, k * 0.95, k * 0.9)); }
  ctx.scene.add(mesh);

  const st = [];
  for (let i = 0; i < N; i++) st.push({ x: 0, z: 0, vx: 0, vz: 0, yaw: 0, yawV: 0, len: 1, w: 1, age: 0, life: 14, ph: 0, on: false });
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), v = new THREE.Vector3(), s = new THREE.Vector3();
  const flow = new THREE.Vector2(), nrm = new THREE.Vector3();

  return {
    spawn(cx, cz) {
      const fwd = boat.forward;
      for (let i = 0; i < N; i++) {
        const o = st[i];
        const a = Math.random() * Math.PI * 2, r = 0.3 + Math.random() * 1.2;
        o.x = cx + Math.cos(a) * r + fwd.x * (Math.random() - 0.3) * 2;
        o.z = cz + Math.sin(a) * r + fwd.z * (Math.random() - 0.3) * 2;
        o.vx = Math.cos(a) * (0.6 + Math.random() * 1.2); o.vz = Math.sin(a) * (0.6 + Math.random() * 1.2);
        o.yaw = Math.random() * 6.28; o.yawV = (Math.random() - 0.5) * 1.4;
        o.len = 0.45 + Math.random() * 0.9; o.age = -Math.random() * 0.6; o.life = 12 + Math.random() * 8;
        o.ph = Math.random() * 6.28; o.on = true; o.w = 0.6 + Math.random() * 0.9;
      }
    },
    update(frame) {
      const dt = frame.wdt;
      let n = 0;
      for (let i = 0; i < N; i++) {
        const o = st[i];
        if (!o.on) continue;
        o.age += dt;
        if (o.age > o.life || o.z > boat.position.z + 80) { o.on = false; continue; }
        if (o.age < 0) continue;
        water.flowAt(o.x, o.z, flow);
        const k = Math.exp(-0.6 * dt);
        o.vx = o.vx * k + flow.x * (1 - k); o.vz = o.vz * k + flow.y * (1 - k);
        o.x += o.vx * dt; o.z += o.vz * dt; o.yaw += o.yawV * dt; o.yawV *= Math.exp(-0.3 * dt);
        const sink = Math.max(0, o.age - (o.life - 4)) / 4;
        const y = water.heightAt(o.x, o.z) + 0.005 - sink * 0.25 - Math.max(0, 0.3 - o.age) * 0.4;
        water.normalAt(o.x, o.z, nrm);
        e.set(nrm.z * 0.8 + Math.sin(o.age * 1.3 + o.ph) * 0.05, o.yaw, -nrm.x * 0.8 + Math.sin(o.age * 1.7 + o.ph) * 0.06, 'YXZ');
        q.setFromEuler(e);
        v.set(o.x, y, o.z); s.set(o.len, 1, o.w);
        m4.compose(v, q, s);
        mesh.setMatrixAt(n++, m4);
      }
      mesh.count = n;
      mesh.instanceMatrix.needsUpdate = n > 0;
    },
    reset() { for (const o of st) o.on = false; mesh.count = 0; },
    dispose() { mesh.removeFromParent(); geo.dispose(); material.dispose(); tex.dispose(); },
  };
}
