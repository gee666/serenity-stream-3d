// Procedural water around the boat, from filtered noise:
//   flow    a low stereo river bed, slowly breathing
//   wash    hull wash: band-passed pink noise that opens up and brightens with speed
//   spray   a high hiss that only appears when running fast
//   lap     low lapping when slow: noise gated by an irregular, soft wave envelope
//   slaps   short splashes when the hull drops onto a wave or pitches hard
// All of it is soft and sits under the nature bed.
import { slap } from './synth.js';

const TAU = Math.PI * 2;

export function createWaterSynth(ac, dest, noise, vnoise) {
  const out = ac.createGain();
  out.gain.value = 1;
  out.connect(dest);

  function loop(buf, rate = 1) {
    const s = ac.createBufferSource();
    s.buffer = buf; s.loop = true; s.playbackRate.value = rate;
    s.start(ac.currentTime + 0.01, Math.random() * buf.duration * 0.9);
    return s;
  }
  function filter(type, f, q) {
    const n = ac.createBiquadFilter();
    n.type = type; n.frequency.value = f; n.Q.value = q;
    return n;
  }
  function gain(v = 0) { const g = ac.createGain(); g.gain.value = v; return g; }
  function panner(v) { const p = ac.createStereoPanner(); p.pan.value = v; return p; }

  // flow: two decorrelated brown beds, wide
  const flowG = gain(0);
  for (const [pan, rate] of [[-0.65, 1], [0.65, 0.93]]) {
    loop(noise.brown, rate).connect(filter('lowpass', 380, 0.5)).connect(panner(pan)).connect(flowG);
  }
  const flowPeak = filter('peaking', 190, 0.8); flowPeak.gain.value = 3;
  flowG.connect(flowPeak).connect(out);

  // wash
  const washBP = filter('bandpass', 500, 0.8), washLP = filter('lowpass', 2400, 0.4), washG = gain(0);
  loop(noise.pink, 1).connect(washBP).connect(washLP).connect(washG).connect(out);

  // spray
  const sprayHP = filter('highpass', 2600, 0.5), sprayLP = filter('lowpass', 7000, 0.3), sprayG = gain(0);
  loop(noise.pink, 0.97).connect(sprayHP).connect(sprayLP).connect(sprayG).connect(out);

  // lap: separate left/right so the lapping wanders across the hull
  const lapG = [gain(0), gain(0)];
  [-0.45, 0.45].forEach((pan, i) => {
    loop(noise.brown, 1.4 + i * 0.17).connect(filter('bandpass', 300 + i * 60, 0.9)).connect(filter('lowpass', 700, 0.4))
      .connect(lapG[i]).connect(panner(pan)).connect(out);
  });

  const lapPhase = [Math.random(), Math.random()], lapRate = [0.9, 1.15];
  let t = 0, lastHeave = 0, lastPitch = 0, heaveVelS = 0, slapCool = 0, idleSlap = 1.5, primed = false;

  function set(param, v, tc) { param.setTargetAtTime(v, ac.currentTime, tc); }

  return {
    output: out,
    /**
     * @param {number} dt real seconds
     * @param {object} s {relSpeed m/s (signed, through the water), heave m, pitch rad, waves 0..1, level 0..1, active}
     */
    update(dt, s) {
      if (dt <= 0) return;
      t += dt;
      const level = s.level;
      const k = Math.min(1, Math.abs(s.relSpeed) / 14);
      // slow random breathing so it never reads as static
      const m1 = vnoise(t * 0.45, 3.1), m2 = vnoise(t * 1.7, 8.4), m3 = vnoise(t * 0.21, 14.2);
      const breathe = 0.72 + 0.28 * m1;

      set(flowG.gain, level * (0.15 + 0.1 * s.waves) * (0.8 + 0.35 * m3), 0.4);

      const washAmt = (0.04 + 0.3 * k ** 1.3) * (0.6 + 0.4 * m2) * breathe;
      set(washG.gain, level * washAmt, 0.12);
      set(washBP.frequency, 320 + 1500 * k * (0.85 + 0.3 * m2), 0.15);
      set(washLP.frequency, 1200 + 3600 * k, 0.2);

      set(sprayG.gain, level * 0.09 * Math.max(0, k - 0.55) ** 1.4 * 2 * (0.5 + 0.5 * m2), 0.1);

      // lapping: irregular soft waves, strongest when the boat is slow
      const lapAmt = level * (0.14 + 0.08 * s.waves) * (1 - 0.65 * k);
      for (let i = 0; i < 2; i++) {
        lapPhase[i] += dt * lapRate[i] * (0.8 + 0.4 * vnoise(t * 0.3, 20 + i * 7));
        const w = Math.max(0, Math.sin(lapPhase[i] * TAU));
        const env = w * w * w * (0.55 + 0.45 * vnoise(lapPhase[i] * 1.3, 31 + i));
        set(lapG[i].gain, lapAmt * env, 0.045);
      }

      // slaps from the hull motion
      const hv = (s.heave - lastHeave) / dt, pv = (s.pitch - lastPitch) / dt;
      lastHeave = s.heave; lastPitch = s.pitch;
      if (!primed) { primed = true; return; }
      heaveVelS += (hv - heaveVelS) * Math.min(1, dt * 20);
      slapCool -= dt;
      if (!s.active || level < 0.02) return;
      const drop = -heaveVelS, pitchKick = Math.abs(pv);
      const hit = Math.max((drop - 0.12) / 0.4, (pitchKick - 0.2) / 0.45);
      if (hit > 0 && slapCool <= 0) {
        slap(ac, out, noise.pink, Math.min(1, hit) * level * (0.6 + 0.4 * k), (Math.random() - 0.5) * 0.7);
        slapCool = 0.35 + Math.random() * 0.35;
      }
      // idle water knocking at the planks now and then
      idleSlap -= dt * (0.5 + s.waves) * (1 - 0.6 * k);
      if (idleSlap <= 0) {
        if (slapCool <= 0) slap(ac, out, noise.pink, (0.15 + 0.25 * Math.random()) * level, (Math.random() - 0.5) * 1.1);
        idleSlap = 1.2 + Math.random() * 2.8;
        slapCool = 0.15;
      }
    },
  };
}
