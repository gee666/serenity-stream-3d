// Falling sakura petals and the occasional maple or willow leaf: cut-out lit
// geometry (one instanced mesh). Tumbling flight with flutter, carried by the
// wind, landing on the water and drifting with the current before sinking.

const KIND = { PETAL: 0, MAPLE_RED: 1, MAPLE_GOLD: 2, LEAF: 3 };

function drawTexture(THREE) {
  const S = 128, c = document.createElement('canvas');
  c.width = c.height = S * 2;
  const g = c.getContext('2d');
  // sakura petal: notched teardrop, pale pink, deeper at the base
  g.save(); g.translate(S * 0.5, S * 0.5);
  {
    const grd = g.createLinearGradient(0, 52, 0, -52);
    grd.addColorStop(0, '#d97a96'); grd.addColorStop(0.35, '#f2b8c8'); grd.addColorStop(1, '#fde6ec');
    g.fillStyle = grd;
    g.beginPath();
    g.moveTo(0, 54);
    g.bezierCurveTo(-40, 26, -46, -30, -18, -50);
    g.quadraticCurveTo(-6, -56, 0, -42);
    g.quadraticCurveTo(6, -56, 18, -50);
    g.bezierCurveTo(46, -30, 40, 26, 0, 54);
    g.fill();
    g.strokeStyle = 'rgba(200,110,140,0.35)'; g.lineWidth = 1.2;
    for (let i = -2; i <= 2; i++) { g.beginPath(); g.moveTo(0, 50); g.quadraticCurveTo(i * 8, 0, i * 12, -40); g.stroke(); }
  }
  g.restore();
  // maple leaves
  const maple = (ox, oy, a, b) => {
    g.save(); g.translate(ox + S * 0.5, oy + S * 0.54);
    const grd = g.createRadialGradient(0, 10, 4, 0, 0, 60);
    grd.addColorStop(0, a); grd.addColorStop(1, b);
    g.fillStyle = grd;
    g.beginPath();
    const pts = [];
    for (let i = -2; i <= 2; i++) {
      const ang = (-90 + i * 52) * Math.PI / 180, len = i === 0 ? 56 : Math.abs(i) === 1 ? 50 : 34;
      pts.push([Math.cos(ang) * len, Math.sin(ang) * len, ang]);
    }
    g.moveTo(0, 18);
    for (let k = 0; k < pts.length; k++) {
      const [x, y, ang] = pts[k];
      const l = ang - 0.33, r = ang + 0.33;
      g.lineTo(Math.cos(l) * 20, Math.sin(l) * 20);
      g.lineTo(Math.cos(ang - 0.1) * 0.7 * Math.hypot(x, y), Math.sin(ang - 0.1) * 0.7 * Math.hypot(x, y));
      g.lineTo(x, y);
      g.lineTo(Math.cos(ang + 0.1) * 0.7 * Math.hypot(x, y), Math.sin(ang + 0.1) * 0.7 * Math.hypot(x, y));
      g.lineTo(Math.cos(r) * 20, Math.sin(r) * 20);
    }
    g.closePath(); g.fill();
    g.strokeStyle = 'rgba(80,20,10,0.35)'; g.lineWidth = 1.5;
    for (const [x, y] of pts) { g.beginPath(); g.moveTo(0, 10); g.lineTo(x * 0.85, y * 0.85); g.stroke(); }
    g.strokeStyle = 'rgba(90,40,20,0.8)'; g.lineWidth = 2.2;
    g.beginPath(); g.moveTo(0, 10); g.lineTo(0, 54); g.stroke();
    g.restore();
  };
  maple(S, 0, '#c8321e', '#8e1a12');
  maple(0, S, '#f0a028', '#c0601a');
  // willow leaf: long ellipse, green with midrib
  g.save(); g.translate(S * 1.5, S * 1.5); g.rotate(0.15);
  {
    const grd = g.createLinearGradient(-20, 0, 20, 0);
    grd.addColorStop(0, '#5f7d2c'); grd.addColorStop(0.5, '#8aa84a'); grd.addColorStop(1, '#5a7428');
    g.fillStyle = grd;
    g.beginPath(); g.moveTo(0, -58); g.bezierCurveTo(24, -26, 22, 30, 0, 58); g.bezierCurveTo(-22, 30, -24, -26, 0, -58); g.fill();
    g.strokeStyle = 'rgba(220,235,170,0.55)'; g.lineWidth = 1.6;
    g.beginPath(); g.moveTo(0, -54); g.lineTo(0, 56); g.stroke();
  }
  g.restore();
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

export function createPetals(ctx) {
  const { THREE, env, water, quality, riverGeo, boat, camera } = ctx;
  const vd = new THREE.Vector3();
  const CAP = Math.max(60, Math.round(320 * quality.density));

  const geo = new THREE.PlaneGeometry(1, 1, 2, 2);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i);
    pos.setZ(i, -0.18 * (x * x * 2 + y * y * 0.6));
  }
  geo.computeVertexNormals();
  const cellAttr = new THREE.InstancedBufferAttribute(new Float32Array(CAP * 2), 2);
  cellAttr.setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute('iCell', cellAttr);

  const tex = drawTexture(THREE);
  const material = new THREE.MeshStandardMaterial({
    map: tex, alphaTest: 0.5, alphaToCoverage: quality.level >= 2, side: THREE.DoubleSide,
    roughness: 0.62, metalness: 0,
  });
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uLightColorV = env.uniforms.uLightColor;
    shader.uniforms.uLightDirV = env.uniforms.uLightDir;
    shader.vertexShader = 'attribute vec2 iCell;\n' + shader.vertexShader.replace('#include <uv_vertex>',
      '#include <uv_vertex>\n#ifdef USE_MAP\n vMapUv = vMapUv * 0.5 + iCell;\n#endif');
    shader.fragmentShader = 'uniform vec3 uLightColorV;\nuniform vec3 uLightDirV;\n' + shader.fragmentShader.replace('#include <emissivemap_fragment>',
      `#include <emissivemap_fragment>
      {
        vec3 Lv = normalize((viewMatrix * vec4(uLightDirV, 0.0)).xyz);
        float tr = pow(max(dot(normalize(-vViewPosition), Lv), 0.0), 3.0);
        totalEmissiveRadiance += diffuseColor.rgb * uLightColorV * (0.15 + 0.9 * tr) * 0.3183;
      }`);
  };
  const mesh = new THREE.InstancedMesh(geo, material, CAP);
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.count = 0;
  mesh.frustumCulled = false;
  mesh.castShadow = false;
  mesh.receiveShadow = true;
  mesh.name = 'vfx.petals';
  const col = new THREE.Color();
  for (let i = 0; i < CAP; i++) mesh.setColorAt(i, col.setRGB(1, 1, 1));
  ctx.coords.setLayer(mesh, ctx.LAYERS.DETAIL);
  ctx.scene.add(mesh);

  // state, struct of arrays
  const F = 20;
  const d = new Float32Array(CAP * F);
  // 0-2 pos, 3-5 vel, 6-8 axis, 9 angle, 10 angV, 11 phase, 12 state, 13 age, 14 floatT, 15 scale,
  // 16 kind, 17 yaw, 18 resp, 19 fall
  const tint = new Float32Array(CAP * 3);
  let n = 0;

  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), q2 = new THREE.Quaternion();
  const p3 = new THREE.Vector3(), s3 = new THREE.Vector3(), ax = new THREE.Vector3();
  const flat = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -Math.PI / 2);
  const UP = new THREE.Vector3(0, 1, 0);
  const flow = new THREE.Vector2();
  let spawnAcc = 0;
  const CELLS = [[0, 0.5], [0.5, 0.5], [0, 0], [0.5, 0]]; // canvas: petal TL, maple red TR, gold BL, leaf BR

  function spawn(x, y, z, vx, vy, vz, kind, resp) {
    if (n >= CAP) return -1;
    const i = n++, o = i * F;
    d[o] = x; d[o + 1] = y; d[o + 2] = z; d[o + 3] = vx; d[o + 4] = vy; d[o + 5] = vz;
    ax.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize();
    d[o + 6] = ax.x; d[o + 7] = ax.y; d[o + 8] = ax.z;
    d[o + 9] = Math.random() * 6.28; d[o + 10] = (kind === KIND.PETAL ? 3 : 1.8) * (0.5 + Math.random()) * (Math.random() < 0.5 ? -1 : 1);
    d[o + 11] = Math.random() * 6.28; d[o + 12] = 0; d[o + 13] = 0; d[o + 14] = 3 + Math.random() * 4;
    d[o + 15] = kind === KIND.PETAL ? 0.09 + Math.random() * 0.03 : kind === KIND.LEAF ? 0.13 + Math.random() * 0.04 : 0.12 + Math.random() * 0.05;
    d[o + 16] = kind; d[o + 17] = Math.random() * 6.28; d[o + 18] = resp;
    d[o + 19] = kind === KIND.PETAL ? 0.38 + Math.random() * 0.3 : 0.7 + Math.random() * 0.4;
    const c = CELLS[kind];
    cellAttr.setXY(i, c[0], c[1]);
    const v = 0.85 + Math.random() * 0.3;
    tint[i * 3] = v; tint[i * 3 + 1] = v * (0.94 + Math.random() * 0.08); tint[i * 3 + 2] = v;
    return i;
  }

  function kill(i) {
    const last = --n;
    if (i !== last) {
      d.copyWithin(i * F, last * F, last * F + F);
      cellAttr.setXY(i, cellAttr.getX(last), cellAttr.getY(last));
      tint[i * 3] = tint[last * 3]; tint[i * 3 + 1] = tint[last * 3 + 1]; tint[i * 3 + 2] = tint[last * 3 + 2];
    }
  }

  function pickKind(wind) {
    const r = Math.random();
    const leaves = 0.14 + 0.3 * wind + 0.25 * Math.max(0, env.phase - 1.8) / 2.2 * (env.phase < 4.5 ? 1 : 0);
    if (r > leaves) return KIND.PETAL;
    const k = Math.random();
    return k < 0.4 ? KIND.MAPLE_RED : k < 0.7 ? KIND.MAPLE_GOLD : KIND.LEAF;
  }

  /** Abundance by time of day: blossom at dawn and morning, few at night. */
  function abundance() {
    const p = env.phase;
    const day = p < 1.6 ? 1 : p < 2.8 ? 0.65 : p < 3.6 ? 0.4 : p < 4.6 ? 0.14 : 0.7;
    return day * (1 - 0.5 * env.weather.rain) + 0.7 * env.weather.wind;
  }

  const api = {
    /** A ring of petals lifting off (lotus pickup). */
    burst(x, y, z, count, pink = 1) {
      for (let k = 0; k < count; k++) {
        const a = (k / count) * Math.PI * 2 + Math.random() * 0.3;
        const sp = 0.7 + Math.random() * 0.6;
        const i = spawn(x + Math.cos(a) * 0.35, y + 0.15, z + Math.sin(a) * 0.35,
          Math.cos(a) * sp, 2.2 + Math.random() * 1.4, Math.sin(a) * sp, KIND.PETAL, 0.9);
        if (i >= 0) { tint[i * 3] = 1.05; tint[i * 3 + 1] = 0.72 + 0.2 * (1 - pink); tint[i * 3 + 2] = 0.86; }
      }
    },
    /** Petals lifting gently off a ring around a point (a calm bloom). */
    ring(x, y, z, radius, count) {
      for (let k = 0; k < count; k++) {
        const a = (k / count) * Math.PI * 2 + Math.random() * 0.2;
        const i = spawn(x + Math.cos(a) * radius, y + 0.1 + Math.random() * 0.2, z + Math.sin(a) * radius * 1.35,
          Math.cos(a) * 0.6, 1.4 + Math.random() * 1.2, Math.sin(a) * 0.6, KIND.PETAL, 0.7);
        if (i >= 0) { tint[i * 3] = 1.08; tint[i * 3 + 1] = 0.8 + Math.random() * 0.12; tint[i * 3 + 2] = 0.88; }
      }
    },
    /** Leaves rushing in from one side ahead of a lateral gust. side = -1 (from -X) or +1. */
    stream(side, count) {
      const b = boat.position;
      for (let k = 0; k < count; k++) {
        const z = b.z - 25 + Math.random() * 35;
        const hw = riverGeo.riverHalfWidth(z), cx = riverGeo.riverCenter(z);
        const x = cx + side * (hw + 2 + Math.random() * 6);
        spawn(x, 0.6 + Math.random() * 3.5, z, -side * (5 + Math.random() * 4), 0.5 + Math.random(), (Math.random() - 0.5) * 2,
          pickKind(0.8), 0.45);
      }
    },
    update(frame) {
      const dt = frame.wdt;
      const t = frame.time;
      const w = env.wind, ws = 0.5 + 3.2 * w.strength + 2.5 * w.gust;
      const lateral = env.weather.windX * 6;
      const b = boat.position;
      if (dt > 0) {
        const want = Math.min(CAP, Math.round(CAP * 0.55 * abundance()));
        spawnAcc += dt * (18 + 45 * env.weather.wind) * quality.density;
        while (spawnAcc >= 1 && n < want) {
          spawnAcc -= 1;
          // in front of the camera, denser near it, upwind so they drift into view
          camera.getWorldDirection(vd);
          const r = 2 + Math.pow(Math.random(), 2.2) * 42, a = Math.atan2(vd.x, vd.z) + (Math.random() - 0.5) * 1.6;
          let x = camera.position.x + Math.sin(a) * r - w.x * ws * 1.5, z = camera.position.z + Math.cos(a) * r - w.z * ws * 1.5;
          const hw = riverGeo.riverHalfWidth(z), cx = riverGeo.riverCenter(z);
          x = Math.min(cx + hw + 4, Math.max(cx - hw - 4, x));
          const y = Math.max(1.2, camera.position.y + 0.5 + Math.random() * 6 + r * 0.08);
          spawn(x, y, z, w.x * ws, -0.5, w.z * ws, pickKind(env.weather.wind), 2.2);
        }
        if (spawnAcc > 3) spawnAcc = 3;
      }
      let i = 0;
      while (i < n) {
        const o = i * F;
        let x = d[o], y = d[o + 1], z = d[o + 2];
        if (z > b.z + 30 || Math.abs(z - b.z) > 110 || Math.abs(x - b.x) > 60) { kill(i); continue; }
        const state = d[o + 12];
        d[o + 13] += dt;
        const age = d[o + 13];
        let sc = d[o + 15] * Math.min(1, age * 3);
        if (state === 0) {
          if (dt > 0) {
            const ph = d[o + 11] + t * (d[o + 16] === 0 ? 3.1 : 2.1);
            const fall = d[o + 19] * (1 + 0.55 * Math.sin(ph * 2));
            const tx = w.x * ws + lateral + Math.sin(ph) * 0.7;
            const tz = w.z * ws + Math.cos(ph * 0.8) * 0.6;
            const k = 1 - Math.exp(-d[o + 18] * dt);
            d[o + 3] += (tx - d[o + 3]) * k;
            d[o + 4] += (-fall - d[o + 4]) * k;
            d[o + 5] += (tz - d[o + 5]) * k;
            x += d[o + 3] * dt; y += d[o + 4] * dt; z += d[o + 5] * dt;
            d[o + 9] += d[o + 10] * dt * (1 + 0.5 * Math.sin(ph));
          }
          const h = water.heightAt(x, z);
          const ground = riverGeo.shoreDistance(x, z) > 0 ? riverGeo.terrainHeight(x, z) : -1e9;
          if (ground > h && y < ground + 0.02) { kill(i); continue; }
          if (y <= h + 0.005) { d[o + 12] = 1; d[o + 13] = 0; y = h; }
          ax.set(d[o + 6], d[o + 7], d[o + 8]);
          q.setFromAxisAngle(ax, d[o + 9]);
        } else {
          if (dt > 0) {
            water.flowAt(x, z, flow);
            x += (flow.x + w.x * 0.25 * ws) * dt; z += (flow.y + w.z * 0.25 * ws) * dt;
            d[o + 17] += dt * 0.25 * Math.sign(d[o + 10]);
          }
          const ft = d[o + 14];
          let sink = 0;
          if (age > ft) {
            sink = (age - ft) / 1.4;
            if (sink >= 1) { kill(i); continue; }
          }
          y = water.heightAt(x, z) + 0.006 - sink * 0.05;
          sc *= 1 - sink * 0.4;
          q2.setFromAxisAngle(UP, d[o + 17]);
          q.copy(q2).multiply(flat);
        }
        d[o] = x; d[o + 1] = y; d[o + 2] = z;
        p3.set(x, y, z); s3.set(sc, sc, sc);
        m4.compose(p3, q, s3);
        mesh.setMatrixAt(i, m4);
        mesh.setColorAt(i, col.setRGB(tint[i * 3], tint[i * 3 + 1], tint[i * 3 + 2]));
        i++;
      }
      mesh.count = n;
      mesh.instanceMatrix.clearUpdateRanges(); mesh.instanceMatrix.addUpdateRange(0, n * 16); mesh.instanceMatrix.needsUpdate = true;
      mesh.instanceColor.clearUpdateRanges(); mesh.instanceColor.addUpdateRange(0, n * 3); mesh.instanceColor.needsUpdate = true;
      cellAttr.clearUpdateRanges(); cellAttr.addUpdateRange(0, n * 2); cellAttr.needsUpdate = true;
    },
    reset() { n = 0; mesh.count = 0; },
    get count() { return n; },
    dispose() { mesh.removeFromParent(); geo.dispose(); material.dispose(); tex.dispose(); },
  };
  return api;
}
