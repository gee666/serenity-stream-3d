// Catch labels ('+10', '+10 ×3'): italic serif text rendered into slots of a
// small canvas atlas on demand (cached by string+colour), drawn as camera-facing
// instanced quads that rise and fade over 1.1 s.

const COLS = 4, ROWS = 8, SW = 256, SH = 64;
const MAX = 16;

const VERT = /* glsl */ `
attribute vec4 iPos;   // xyz, height (m)
attribute vec4 iRect;  // uv x, y, w, h
attribute vec4 iCol;   // brightness multiplier rgb, alpha
varying vec2 vUv;
varying vec4 vCol;
void main() {
  vec4 mv = viewMatrix * vec4(iPos.xyz, 1.0);
  float aspect = 4.0;
  mv.xy += position.xy * vec2(iPos.w * aspect, iPos.w);
  gl_Position = projectionMatrix * mv;
  vUv = iRect.xy + (position.xy + 0.5) * iRect.zw;
  vCol = iCol;
}`;
const FRAG = /* glsl */ `
uniform sampler2D uMap;
varying vec2 vUv;
varying vec4 vCol;
void main() {
  vec4 t = texture2D(uMap, vUv);
  float a = t.a * vCol.a;
  if (a < 0.003) discard;
  gl_FragColor = vec4(t.rgb * vCol.rgb, a);
}`;

export function createLabels(ctx) {
  const { THREE, camera } = ctx;
  const canvas = document.createElement('canvas');
  canvas.width = COLS * SW; canvas.height = ROWS * SH;
  const g = canvas.getContext('2d');
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;

  const slots = []; // { key, used }
  for (let i = 0; i < COLS * ROWS; i++) slots.push({ key: '', used: 0 });
  let stamp = 0;

  function slotFor(text, css) {
    const key = text + '|' + css;
    for (let i = 0; i < slots.length; i++) if (slots[i].key === key) { slots[i].used = ++stamp; return i; }
    let best = 0;
    for (let i = 1; i < slots.length; i++) if (slots[i].used < slots[best].used) best = i;
    const s = slots[best]; s.key = key; s.used = ++stamp;
    const x = (best % COLS) * SW, y = Math.floor(best / COLS) * SH;
    g.clearRect(x, y, SW, SH);
    g.save();
    g.beginPath(); g.rect(x, y, SW, SH); g.clip();
    g.font = 'italic 500 40px "Cormorant Garamond", "EB Garamond", Georgia, "Times New Roman", serif';
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.shadowColor = 'rgba(0,0,0,0.55)'; g.shadowBlur = 7; g.shadowOffsetY = 2;
    g.fillStyle = css;
    g.fillText(text, x + SW / 2, y + SH / 2 + 2);
    g.shadowBlur = 0; g.shadowOffsetY = 0;
    g.fillText(text, x + SW / 2, y + SH / 2 + 2);
    g.restore();
    tex.needsUpdate = true;
    return best;
  }

  const geo = new THREE.InstancedBufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0]), 3));
  geo.setIndex([0, 1, 2, 0, 2, 3]);
  const mk = (name) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 4), 4); a.setUsage(THREE.DynamicDrawUsage); geo.setAttribute(name, a); return a; };
  const aPos = mk('iPos'), aRect = mk('iRect'), aCol = mk('iCol');
  const attrs = [aPos, aRect, aCol];
  geo.instanceCount = 0;
  const material = new THREE.ShaderMaterial({
    uniforms: { uMap: { value: tex } }, vertexShader: VERT, fragmentShader: FRAG,
    transparent: true, depthWrite: false, depthTest: false,
  });
  const mesh = new THREE.Mesh(geo, material);
  mesh.frustumCulled = false;
  mesh.renderOrder = 20;
  mesh.name = 'vfx.labels';
  ctx.coords.setLayer(mesh, ctx.LAYERS.FX);
  ctx.scene.add(mesh);

  const labels = [];
  for (let i = 0; i < MAX; i++) labels.push({ on: false, x: 0, y: 0, z: 0, age: 0, slot: 0, glow: 1 });
  let next = 0, total = 0;
  const tmp = new THREE.Vector3();

  return {
    /** Spawn a label at a world position. css: CSS colour of the glyphs. glow: HDR multiplier. */
    add(text, x, y, z, css, glow = 1.4) {
      if (ctx.app.attract) return; // no score labels over the title menu
      total++;
      const l = labels[next]; next = (next + 1) % MAX;
      l.on = true; l.x = x; l.y = y; l.z = z; l.age = 0; l.slot = slotFor(text, css); l.glow = glow;
    },
    update(frame) {
      const dt = frame.dt;
      let n = 0;
      const P = aPos.array, R = aRect.array, C = aCol.array;
      for (let i = 0; i < MAX; i++) {
        const l = labels[i];
        if (!l.on) continue;
        l.age += dt;
        if (l.age >= 1.1) { l.on = false; continue; }
        const k = l.age / 1.1;
        tmp.set(l.x, l.y, l.z);
        const dist = tmp.distanceTo(camera.position);
        const h = Math.min(1.6, Math.max(0.22, dist * 0.05));
        const j = n * 4;
        P[j] = l.x; P[j + 1] = l.y + h * 2.2 * (1 - (1 - k) * (1 - k)); P[j + 2] = l.z; P[j + 3] = h * (0.92 + 0.08 * Math.min(1, l.age * 8));
        const sx = l.slot % COLS, sy = Math.floor(l.slot / COLS);
        R[j] = sx / COLS; R[j + 1] = 1 - (sy + 1) / ROWS; R[j + 2] = 1 / COLS; R[j + 3] = 1 / ROWS;
        C[j] = C[j + 1] = C[j + 2] = l.glow;
        C[j + 3] = Math.pow(Math.max(0, 1 - k), 0.8) * Math.min(1, l.age * 10);
        n++;
      }
      geo.instanceCount = n;
      if (n) for (let q = 0; q < 3; q++) { const a = attrs[q]; a.clearUpdateRanges(); a.addUpdateRange(0, n * 4); a.needsUpdate = true; }
    },
    get active() { return geo.instanceCount; },
    get total() { return total; },
    reset() { for (const l of labels) l.on = false; geo.instanceCount = 0; },
    dispose() { mesh.removeFromParent(); geo.dispose(); material.dispose(); tex.dispose(); },
  };
}
