// The wooden boat: a lapstrake river skiff with procedural oiled-cedar planking,
// framing and gear, a swivel-mounted butterfly net, a paper lantern, the
// dragonfly shield, impact damage and the spirit dissolve.
// Parented to ctx.boat.root (the lead animates the pose; we never move the root).
import * as THREE from 'three';
import { createWoodAtlas } from './boat/woodAtlas.js';
import { ropeTextures, paperTextures, netTexture, fabricTextures, wingTexture, glowTexture } from './boat/textures.js';
import { createBoatUniforms, createMaterials } from './boat/materials.js';
import { buildHull, buildWaterMask, buildAuraShell, buildSprung, sprungHoles } from './boat/hull.js';
import { buildProps } from './boat/props.js';
import { createNet } from './boat/net.js';
import { createLantern, createRopeTail } from './boat/lantern.js';
import { createDragonfly } from './boat/dragonfly.js';
import { stemPoint } from './boat/hullShape.js';

const sm = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

export async function create(ctx) {
  const { LAYERS, quality } = ctx;
  const root = ctx.boat.root;

  /* ---------------- textures */
  const atlasSize = quality.level >= 1 && !quality.mobile ? 2048 : 1024;
  const tex = {
    wood: createWoodAtlas(ctx.renderer, atlasSize),
    rope: ropeTextures(), paper: paperTextures(), net: netTexture(), fabric: fabricTextures(),
    wing: wingTexture(), glow: glowTexture(),
  };
  const BU = createBoatUniforms(ctx);
  const mats = createMaterials(ctx, BU, tex);
  mats.glowTex = tex.glow;

  /* ---------------- geometry */
  const hull = buildHull({ segments: quality.level >= 1 ? 84 : 56 });
  const props = buildProps();
  hull.wood.append(props.wood);
  hull.metal.append(props.metal);

  const group = new THREE.Group();
  group.name = 'boatModel';
  root.add(group);

  const mk = (geo, mat, name, cast = true, recv = true) => {
    const m = new THREE.Mesh(geo, mat); m.name = name; m.castShadow = cast; m.receiveShadow = recv; group.add(m); return m;
  };
  const woodMesh = mk(hull.wood.build(), mats.wood, 'boatWood');
  const metalMesh = mk(hull.metal.build(), mats.copper, 'boatCopper', true, true);
  const ropeMesh = mk(props.rope.build(), mats.rope, 'boatRope');
  const fabricMesh = mk(props.fabric.build(), mats.fabric, 'boatFabric');

  // rudder: tilt along the transom rake, then steer about its stock
  const rudderTilt = new THREE.Group();
  rudderTilt.position.copy(props.rudderPivot); rudderTilt.rotation.x = props.rudderTilt;
  const rudderSteer = new THREE.Group(); rudderTilt.add(rudderSteer);
  const rudderMesh = new THREE.Mesh(props.rudder.build(), mats.wood);
  rudderMesh.castShadow = rudderMesh.receiveShadow = true; rudderMesh.name = 'rudder';
  rudderSteer.add(rudderMesh);
  group.add(rudderTilt);

  // sprung planks (impact damage), one per side
  const sprung = { 1: mk(buildSprung(1), mats.wood, 'sprungStarboard'), '-1': mk(buildSprung(-1), mats.wood, 'sprungPort') };
  sprung[1].visible = sprung[-1].visible = false;
  const holes = sprungHoles(); BU.uHoleA.value.copy(holes[0]); BU.uHoleB.value.copy(holes[1]);

  // water mask: writes depth just before the water so no water shows inside the hull
  const mask = new THREE.Mesh(buildWaterMask(0.33), new THREE.MeshBasicMaterial({ colorWrite: false }));
  mask.name = 'waterMask';
  mask.layers.set(LAYERS.WATER);
  mask.renderOrder = -10;
  group.add(mask);

  // net
  const net = createNet(ctx, mats, BU);
  group.add(net.group);

  // lantern on its pole
  const lantern = createLantern(ctx, mats, props.lanternTip);
  group.add(lantern.group);

  // rope tail off the stem head
  const tail = createRopeTail(ctx, mats, props.ropeTailStart);
  group.add(tail.mesh);

  // dragonfly shield
  const perch = stemPoint(1.16).add(new THREE.Vector3(0, 0.012, 0.01));
  const dragonfly = createDragonfly(ctx, BU, tex, buildAuraShell(), perch);
  group.add(dragonfly.group);

  /* ---------------- debug view: ?boatview=azimuthDeg,elevationDeg,distance,tx,ty,tz (boat-local target) */
  if (ctx.params.boatview) {
    const [az, el, dist, tx = 0, ty = 0.2, tz = 0] = String(ctx.params.boatview).split(',').map(Number);
    const rig = ctx.cameraRig, orig = rig.update.bind(rig);
    const tgt = new THREE.Vector3(), off = new THREE.Vector3();
    rig.update = (...a) => {
      orig(...a);
      const cam = ctx.camera, A = THREE.MathUtils.degToRad(az), E = THREE.MathUtils.degToRad(el);
      tgt.set(tx, ty, tz); root.localToWorld(tgt);
      off.set(Math.sin(A) * Math.cos(E), Math.sin(E), Math.cos(A) * Math.cos(E)).multiplyScalar(dist).applyQuaternion(root.quaternion);
      cam.position.copy(tgt).add(off); cam.up.set(0, 1, 0); cam.lookAt(tgt);
      cam.fov = 40; cam.updateProjectionMatrix(); cam.updateMatrixWorld();
    };
  }

  // debug: ?boatnetdemo=<slowdown> sweeps the net on a loop in slow motion
  const demo = ctx.params.boatnetdemo ? { active: false, t: 0, slow: Number(ctx.params.boatnetdemo) || 1, clock: 0 } : null;

  // debug: ?boatfake=sink:0.4,side:-1,spirit:0.5,shield:1 overrides those states for inspection
  const fake = {};
  if (ctx.params.boatfake) for (const kv of String(ctx.params.boatfake).split(',')) { const [k, v] = kv.split(':'); fake[k] = Number(v); }
  const fakeSim = { shield: false };

  /* ---------------- events */
  const offs = [
    ctx.events.on('catchAt', (e) => { if (e && e.kind !== 'lotus') net.catchFlash(); }),
  ];

  /* ---------------- per-frame */
  const statics = [woodMesh, metalMesh, ropeMesh, fabricMesh, rudderMesh, lantern.body];
  let wetC = 0, damage = 0;

  function update(frame) {
    const boat = ctx.boat, sim = ctx.sim, env = ctx.env;
    root.updateMatrixWorld();
    BU.uBoatInv.value.copy(root.matrixWorld).invert();

    const spirit = fake.spirit ?? boat.spirit ?? 0;
    BU.uSpirit.value = spirit;
    const sink = fake.sink ?? boat.sink ?? 0;
    const dTarget = sink > 0.001 ? 1 : 0;
    damage += (dTarget - damage) * Math.min(1, frame.dtRaw * (dTarget ? 12 : 3));
    if (!dTarget && !sim.sinking && fake.sink == null) damage = 0;
    BU.uDamage.value = damage;
    const side = (fake.side ?? sim.crashSide) >= 0 ? 1 : -1;
    BU.uDamageSide.value = side;
    sprung[1].visible = damage > 0.05 && side > 0;
    sprung[-1].visible = damage > 0.05 && side < 0;

    // wet wood: darker and glossier in rain (oiled cedar, restrained coat)
    wetC = env.wetness;
    mats.wood.clearcoat = 0.1 + 0.55 * wetC;
    mats.wood.clearcoatRoughness = 0.5 - 0.32 * wetC;
    mats.wood.sheen = 0.3 * (1 - wetC * 0.7);
    mats.copper.roughness = 0.52 - 0.2 * wetC;

    // rudder follows the steering effort (trailing edge to the side of the turn)
    rudderSteer.rotation.y += ((boat.steer ?? 0) * 0.5 - rudderSteer.rotation.y) * Math.min(1, (frame.dt || 0) * 8);

    mask.visible = sink <= 0.12 && spirit < 0.25;
    const castOn = spirit < 0.6;
    for (const m of statics) m.castShadow = castOn;

    if (demo) {
      demo.clock += frame.dtRaw / demo.slow;
      const c = demo.clock % 1.6;
      demo.active = c < 0.34; demo.t = demo.active ? c / 0.34 : 0;
      net.update({ dt: frame.dtRaw / demo.slow, dtRaw: frame.dtRaw, time: frame.time }, boat, demo);
    } else net.update(frame, boat);
    lantern.update(frame, boat, env);
    tail.update(frame, boat);
    if (fake.shield != null) { fakeSim.shield = (frame.time % 12) < 9 ? !!fake.shield : false; dragonfly.update(frame, fakeSim, boat); }
    else dragonfly.update(frame, sim, boat);
    void sm;
  }

  return {
    group,
    netTip: net.tip,
    lantern: lantern.centre,
    lanternLight: lantern.light,
    dragonfly: dragonfly.fly,
    waterMask: mask,
    update,
    reset() { net.reset(); lantern.reset(); tail.reset(); dragonfly.reset(); damage = 0; rudderSteer.rotation.y = 0; },
    dispose() {
      offs.forEach((f) => f());
      group.traverse((o) => { if (o.geometry) o.geometry.dispose(); });
      for (const m of Object.values(mats)) if (m && m.dispose) m.dispose();
      for (const t of [tex.wood.map, tex.wood.normalMap, tex.wood.roughnessMap, tex.rope.map, tex.rope.normalMap, tex.paper.map, tex.paper.emissiveMap, tex.net, tex.fabric.map, tex.fabric.normalMap, tex.wing, tex.glow]) t.dispose();
      root.remove(group);
    },
  };
}
