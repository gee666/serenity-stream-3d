// Drives the lens extras of the post pass (pipeline.grade, high / ultra only):
//   uWetLens    drops on the lens: rain, swift-water spray, splashes close to the camera
//   uSpeedBlur  edge streaks while riding swift water, short pulses on a close pass
//   uDof        gentle depth of field for the cinematic camera and the title screen
// At low / medium the pipeline has no HQ_POST and these stay at 0.

const sat = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);

export function createPost(ctx) {
  const { pipeline, env, water, boat, camera, cameraRig, app } = ctx;
  const g = pipeline.grade;
  const on = !!pipeline.hqPost && !!g.uDof;
  let wet = 0, bump = 0, pulse = 0, dof = 0, blur = 0;

  return {
    /** Water thrown at the lens (0..1). */
    splash(a) { bump = Math.min(1, bump + a); },
    /** A splash at a world position: wets the lens if it is close to the camera. */
    splashNear(x, z, a) {
      const d = Math.hypot(camera.position.x - x, camera.position.z - z);
      if (d < 7) bump = Math.min(1, bump + a * (1 - d / 7));
    },
    /** A short burst of edge streaks (0..1). */
    pulse(a) { pulse = Math.max(pulse, a); },
    update(frame) {
      if (!on) return;
      const dt = frame.dtRaw;
      if (dt <= 0) return;
      const mode = cameraRig.mode;
      // the lens only gets wet when it is out in the weather, low over the water
      const low = sat(1.6 - camera.position.y * 0.18);
      const rap = water.rapid ?? 0;
      const target = Math.max(env.weather.rain * 0.85, rap * 0.5 * low) * (mode === 'top' ? 0.4 : 1);
      wet += (target - wet) * (1 - Math.exp(-dt * (target > wet ? 0.7 : 0.22)));
      bump *= Math.exp(-dt * 0.3);
      g.uWetLens.value = frame.paused ? g.uWetLens.value : Math.min(1, wet + bump);

      const cine = mode === 'cinematic' || app.state === 'title';
      pulse *= Math.exp(-dt * 3);
      const speed = sat((boat.speed - 6) / 10);
      const bt = cine ? 0 : rap * (0.35 + 0.65 * speed) * (mode === 'first' ? 0.85 : 0.5);
      blur += (bt - blur) * (1 - Math.exp(-dt * 1.5));
      g.uSpeedBlur.value = Math.min(1, blur + pulse * 0.5);

      dof += ((cine ? 1 : 0) - dof) * (1 - Math.exp(-dt * 1.2));
      g.uDof.value = Math.max(mode === 'chase' ? .24 : mode === 'bow' ? .3 : 0, dof);
      g.uDofFocus.value = Math.max(2, camera.position.distanceTo(boat.position));
    },
    reset() { wet = 0; bump = 0; pulse = 0; blur = 0; },
    dispose() { if (on) { g.uWetLens.value = 0; g.uSpeedBlur.value = 0; g.uDof.value = 0; } },
  };
}
