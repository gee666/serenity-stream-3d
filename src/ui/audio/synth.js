// Small synthesized one-shots: glass chimes, the crash knock, water slaps.
// Each call builds a handful of nodes that stop and get collected by themselves.

/** Soft glass-bell partials: ratio, relative amplitude, decay multiplier. */
const BELL = [[1, 1, 1], [2.0, 0.16, 0.55], [2.76, 0.09, 0.4], [5.4, 0.025, 0.22]];

/**
 * Play a sequence of bell notes.
 * @param {AudioContext} ac
 * @param {AudioNode} dest
 * @param {number[]} freqs Hz
 * @param {{gap?: number, gain?: number, decay?: number, pan?: number}} [o]
 */
export function chime(ac, dest, freqs, o = {}) {
  const gap = o.gap ?? 0.2, level = o.gain ?? 0.12, decay = o.decay ?? 2.4;
  const t0 = ac.currentTime + 0.02;
  const lp = ac.createBiquadFilter();
  lp.type = 'lowpass'; lp.frequency.value = 5200; lp.Q.value = 0.4;
  const pan = ac.createStereoPanner(); pan.pan.value = o.pan ?? 0;
  lp.connect(pan).connect(dest);
  let end = t0;
  freqs.forEach((f, k) => {
    const ts = t0 + k * gap;
    for (const [ratio, amp, dm] of BELL) {
      const osc = ac.createOscillator(), g = ac.createGain();
      osc.type = 'sine';
      osc.frequency.value = f * ratio;
      osc.detune.value = (Math.random() - 0.5) * 6;
      const d = decay * dm, peak = level * amp;
      g.gain.setValueAtTime(0, ts);
      g.gain.linearRampToValueAtTime(peak, ts + 0.006);
      g.gain.setTargetAtTime(0, ts + 0.006, d / 4.6);
      osc.connect(g).connect(lp);
      osc.start(ts); osc.stop(ts + d + 0.1);
      end = Math.max(end, ts + d + 0.1);
    }
  });
  setTimeout(() => { try { pan.disconnect(); } catch { /* gone */ } }, (end - ac.currentTime) * 1000 + 200);
}

/**
 * Hull striking stone: a damped low thump plus a short woody knock.
 * @param {AudioBuffer} noise any noise buffer
 */
export function knock(ac, dest, noise, level = 0.5) {
  const t = ac.currentTime + 0.005;
  const osc = ac.createOscillator(), og = ac.createGain();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(110, t);
  osc.frequency.exponentialRampToValueAtTime(48, t + 0.22);
  og.gain.setValueAtTime(0, t);
  og.gain.linearRampToValueAtTime(level, t + 0.004);
  og.gain.setTargetAtTime(0, t + 0.004, 0.09);
  osc.connect(og).connect(dest);
  osc.start(t); osc.stop(t + 0.7);

  const src = ac.createBufferSource(), bp = ac.createBiquadFilter(), ng = ac.createGain();
  src.buffer = noise;
  bp.type = 'bandpass'; bp.frequency.value = 680; bp.Q.value = 2.2;
  ng.gain.setValueAtTime(0, t);
  ng.gain.linearRampToValueAtTime(level * 0.9, t + 0.002);
  ng.gain.setTargetAtTime(0, t + 0.002, 0.03);
  src.connect(bp).connect(ng).connect(dest);
  src.start(t, Math.random() * (noise.duration - 1)); src.stop(t + 0.4);
}

/**
 * A small water slap against the planks: band-passed noise with a fast attack and a short
 * wet tail. `amount` 0..1.
 */
export function slap(ac, dest, noise, amount, pan = 0) {
  const t = ac.currentTime + 0.005;
  const src = ac.createBufferSource(), bp = ac.createBiquadFilter(), lp = ac.createBiquadFilter();
  const g = ac.createGain(), p = ac.createStereoPanner();
  src.buffer = noise;
  src.playbackRate.value = 0.85 + Math.random() * 0.3;
  bp.type = 'bandpass'; bp.frequency.value = 260 + 420 * Math.random() + 300 * amount; bp.Q.value = 1.1;
  lp.type = 'lowpass'; lp.frequency.value = 1800 + 1600 * amount; lp.Q.value = 0.3;
  const peak = 0.05 + 0.2 * amount, tail = 0.05 + 0.07 * amount + Math.random() * 0.03;
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(peak, t + 0.006);
  g.gain.setTargetAtTime(peak * 0.35, t + 0.006, 0.02); // the splash
  g.gain.setTargetAtTime(0, t + 0.05, tail); // dripping off
  p.pan.value = pan;
  src.connect(bp).connect(lp).connect(g).connect(p).connect(dest);
  src.start(t, Math.random() * (noise.duration - 1));
  src.stop(t + 0.7);
  src.onended = () => { try { p.disconnect(); } catch { /* gone */ } };
}
