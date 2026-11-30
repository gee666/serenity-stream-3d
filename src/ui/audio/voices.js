// Synthesised one-shots for the river's extras, rendered once into sample arrays.
// Pure JS (no Web Audio), so node can render them to WAV for checking.
// Every voice returns a mono Float32Array peak-normalised to the level noted.
//
// The calm style of the existing sounds: soft attacks (no clicks), sine partials,
// long natural decays, nothing above about 7 kHz carrying energy. Pitches sit in
// G major pentatonic so they agree with each other and with the chimes in synth.js.

const TAU = Math.PI * 2;
export const G5 = 783.99;

function lcg(seed) {
  let s = seed >>> 0;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
}

function normalise(a, peak) {
  let m = 1e-9;
  for (let i = 0; i < a.length; i++) m = Math.max(m, Math.abs(a[i]));
  const k = peak / m;
  for (let i = 0; i < a.length; i++) a[i] *= k;
  // 8 ms fade at the end so a truncated tail never clicks
  const f = Math.min(a.length, 384);
  for (let i = 0; i < f; i++) a[a.length - 1 - i] *= i / f;
  return a;
}

/**
 * Add a decaying sine partial. `beat` Hz splits it into two detuned copies (bell wow).
 * Attack is a raised-cosine ramp of `att` seconds.
 */
function partial(a, sr, t0, f, amp, tau, att = 0.004, beat = 0, phase = 0) {
  const i0 = Math.floor(t0 * sr);
  const len = Math.min(a.length - i0, Math.floor(tau * 7 * sr));
  const na = Math.max(1, Math.floor(att * sr));
  const w1 = TAU * (f - beat / 2) / sr, w2 = TAU * (f + beat / 2) / sr;
  const dk = Math.exp(-1 / (tau * sr));
  let env = amp;
  for (let i = 0; i < len; i++) {
    const ramp = i < na ? 0.5 - 0.5 * Math.cos(Math.PI * i / na) : 1;
    const s = beat ? 0.5 * (Math.sin(w1 * i + phase) + Math.sin(w2 * i + phase * 1.7)) : Math.sin(w1 * i + phase);
    a[i0 + i] += s * env * ramp;
    env *= dk;
  }
}

/** Chamberlin state-variable band-pass, one sample at a time. */
function svf() {
  let lp = 0, bp = 0;
  return (x, f, q, sr) => {
    const F = 2 * Math.sin(Math.PI * Math.min(f, sr / 6) / sr);
    const hp = x - lp - bp / q;
    bp += F * hp;
    lp += F * bp;
    return bp;
  };
}

/** Soft glass chime on G5. The wisp chain climbs it by detune. Peak 0.5. */
export function wisp(sr) {
  const a = new Float32Array(Math.floor(sr * 1.7));
  partial(a, sr, 0, G5, 1, 0.42, 0.006);
  partial(a, sr, 0, G5 * 2.0, 0.14, 0.2, 0.004);
  partial(a, sr, 0, G5 * 3.01, 0.05, 0.12, 0.004);
  partial(a, sr, 0, G5 * 0.5, 0.08, 0.5, 0.02); // a little warmth underneath
  return normalise(a, 0.5);
}

/** The phrase resolves: a soft G major bloom with a low tonic swell. Peak 0.55. */
export function wispChain(sr) {
  const a = new Float32Array(Math.floor(sr * 3.6));
  const notes = [[G5, 0], [987.77, 0.09], [1174.66, 0.18], [G5 * 2, 0.3]];
  for (const [f, t] of notes) {
    partial(a, sr, t, f, 0.8, 0.9, 0.03);
    partial(a, sr, t, f * 2, 0.08, 0.35, 0.01);
  }
  partial(a, sr, 0.05, G5 / 2, 0.45, 1.3, 0.25);
  partial(a, sr, 0.05, G5 / 4, 0.25, 1.4, 0.35);
  return normalise(a, 0.55);
}

/**
 * Deep temple bell (bonsho) struck with a wooden log: hum, prime, minor-third tierce,
 * quint, nominal and a few inharmonic uppers, each beating slowly. Long tail. Peak 0.75.
 */
export function bell(sr) {
  const a = new Float32Array(Math.floor(sr * 9.5));
  const f0 = 146.83; // D3
  const P = [
    // ratio, amp, tau (s), beat (Hz)
    [0.5, 0.55, 3.4, 0.35],
    [1.0, 0.7, 2.6, 0.55],
    [1.19, 0.32, 1.9, 0.7],
    [1.5, 0.2, 1.4, 0.4],
    [2.0, 0.26, 1.1, 0.9],
    [2.52, 0.12, 0.7, 1.2],
    [3.03, 0.08, 0.5, 1.6],
    [4.17, 0.04, 0.32, 2.1],
  ];
  for (const [r, amp, tau, beat] of P) partial(a, sr, 0, f0 * r, amp, tau, 0.005, beat, r);
  // the hum is still sounding at the end of the buffer: let it go over the last 2.5 s
  const fl = Math.floor(sr * 2.5);
  for (let i = 0; i < fl; i++) a[a.length - fl + i] *= Math.cos((i / fl) * Math.PI / 2) ** 2;
  // the log: a soft low thump and a short muffled knock
  const rnd = lcg(5), band = svf();
  const n = Math.floor(sr * 0.09);
  for (let i = 0; i < n; i++) {
    const t = i / sr;
    const e = Math.exp(-t / 0.018);
    a[i] += 0.35 * Math.sin(TAU * (90 - 200 * t) * t) * Math.exp(-t / 0.035);
    a[i] += 0.5 * band(rnd() * 2 - 1, 420, 1.2, sr) * e;
  }
  return normalise(a, 0.75);
}

/** A short whoosh of water past the hull: band-passed noise sweeping up and back. Peak 0.45. */
export function nearMiss(sr) {
  const dur = 0.55, n = Math.floor(sr * dur);
  const a = new Float32Array(n), rnd = lcg(11), f1 = svf(), f2 = svf();
  let pink = 0;
  for (let i = 0; i < n; i++) {
    const u = i / n;
    const env = Math.sin(Math.PI * Math.min(1, u / 0.3) * 0.5) ** 2 * (u < 0.3 ? 1 : Math.exp(-(u - 0.3) / 0.16));
    const fc = 380 + 1250 * Math.sin(Math.PI * Math.min(1, u / 0.75));
    pink = 0.93 * pink + 0.07 * (rnd() * 2 - 1);
    const w = (rnd() * 2 - 1) * 0.6 + pink * 4;
    a[i] = (f1(w, fc, 0.9, sr) + 0.5 * f2(w, fc * 1.9, 1.4, sr)) * env;
  }
  return normalise(a, 0.45);
}

/** Bright sweetener for two or more in one sweep: two quick high bells and a sparkle. Peak 0.45. */
export function multiCatch(sr) {
  const a = new Float32Array(Math.floor(sr * 1.4));
  partial(a, sr, 0, 1174.66, 0.8, 0.28, 0.004);
  partial(a, sr, 0, 1174.66 * 2, 0.1, 0.12);
  partial(a, sr, 0.075, 1567.98, 0.9, 0.34, 0.004);
  partial(a, sr, 0.075, 1567.98 * 2, 0.1, 0.14);
  const rnd = lcg(23);
  for (let k = 0; k < 9; k++) partial(a, sr, 0.05 + rnd() * 0.35, 2400 + rnd() * 2600, 0.06, 0.06 + rnd() * 0.05, 0.002);
  return normalise(a, 0.45);
}

/** One small rising bubble. */
function bubble(a, sr, t0, f0, amp, dur) {
  const i0 = Math.floor(t0 * sr), n = Math.floor(dur * sr);
  let ph = 0;
  for (let i = 0; i < n && i0 + i < a.length; i++) {
    const u = i / n;
    const f = f0 * (1 + 0.9 * u * u);
    ph += TAU * f / sr;
    const env = Math.sin(Math.PI * Math.min(1, u * 6) * 0.5) * (1 - u) ** 2;
    a[i0 + i] += Math.sin(ph) * env * amp;
  }
}

/** The swirl before a koi leaps: a few bubbles rising. Peak 0.35. */
export function leapBubbles(sr) {
  const a = new Float32Array(Math.floor(sr * 0.8)), rnd = lcg(31);
  for (let k = 0; k < 7; k++) bubble(a, sr, 0.02 + k * 0.085 + rnd() * 0.03, 320 + rnd() * 420 + k * 30, 0.5 + rnd() * 0.5, 0.05 + rnd() * 0.04);
  return normalise(a, 0.35);
}

/** The koi leaves the water: a rising splash and a few drops. Peak 0.5. */
export function leapSplash(sr) {
  const n = Math.floor(sr * 0.9), a = new Float32Array(n), rnd = lcg(41), f = svf();
  const sn = Math.floor(sr * 0.4);
  for (let i = 0; i < sn; i++) {
    const u = i / sn;
    const env = Math.min(1, u / 0.04) * Math.exp(-u / 0.28);
    a[i] += f(rnd() * 2 - 1, 500 + 2600 * u, 1.1, sr) * env;
  }
  for (let k = 0; k < 6; k++) bubble(a, sr, 0.18 + rnd() * 0.55, 900 + rnd() * 900, 0.25 + rnd() * 0.25, 0.03 + rnd() * 0.03);
  return normalise(a, 0.5);
}

/** The koi falls back: a round plop with a little spray. Peak 0.5. */
export function leapLand(sr) {
  const n = Math.floor(sr * 0.6), a = new Float32Array(n), rnd = lcg(53), f = svf();
  let ph = 0;
  for (let i = 0; i < n; i++) {
    const t = i / sr;
    const fr = 140 + 300 * Math.exp(-t / 0.025);
    ph += TAU * fr / sr;
    a[i] += Math.sin(ph) * Math.min(1, t / 0.003) * Math.exp(-t / 0.07) * 0.9;
    a[i] += f(rnd() * 2 - 1, 900, 0.8, sr) * Math.min(1, t / 0.005) * Math.exp(-t / 0.06) * 0.7;
  }
  for (let k = 0; k < 4; k++) bubble(a, sr, 0.08 + rnd() * 0.3, 700 + rnd() * 600, 0.2, 0.035);
  return normalise(a, 0.5);
}

/** Netting the golden koi: a fast rising arpeggio and a cloud of fine gold glitter. Peak 0.45. */
export function koiCatch(sr) {
  const a = new Float32Array(Math.floor(sr * 2.4)), rnd = lcg(67);
  const notes = [G5, 987.77, 1174.66, G5 * 2, 987.77 * 2];
  notes.forEach((f, k) => {
    partial(a, sr, k * 0.055, f, 0.7, 0.55, 0.004);
    partial(a, sr, k * 0.055, f * 2.0, 0.09, 0.22);
    partial(a, sr, k * 0.055, f * 3.0, 0.03, 0.12);
  });
  for (let k = 0; k < 26; k++) {
    const t = 0.1 + rnd() * 1.1;
    partial(a, sr, t, 2600 + rnd() * 3400, 0.05 * (1 - t / 1.4), 0.05 + rnd() * 0.08, 0.002);
  }
  partial(a, sr, 0, G5 / 2, 0.25, 0.9, 0.04);
  return normalise(a, 0.45);
}

/** A small singing bowl on G4, struck softly; slow beating partials. Peak 0.5. */
export function bowl(sr, f = 392, seconds = 4.5) {
  const a = new Float32Array(Math.floor(sr * seconds));
  partial(a, sr, 0, f, 1, 1.5, 0.012, 1.1);
  partial(a, sr, 0, f * 2.71, 0.34, 0.8, 0.008, 2.3, 1);
  partial(a, sr, 0, f * 5.13, 0.1, 0.42, 0.006, 3.1, 2);
  partial(a, sr, 0, f * 8.3, 0.03, 0.22, 0.004, 0, 3);
  return normalise(a, 0.5);
}

/** All three intentions: two low bowls, then the G4 bowl and a rising chime. Peak 0.6. */
export function intentionsComplete(sr) {
  const a = new Float32Array(Math.floor(sr * 6.5));
  const add = (src, t, k) => { const i0 = Math.floor(t * sr); for (let i = 0; i < src.length && i0 + i < a.length; i++) a[i0 + i] += src[i] * k; };
  add(bowl(sr, 196, 6), 0, 0.9);
  add(bowl(sr, 293.66, 5.5), 0.05, 0.55);
  add(bowl(sr, 392, 5), 0.35, 0.6);
  [G5, 987.77, 1174.66, G5 * 2].forEach((f, k) => {
    const t = 0.55 + k * 0.13;
    partial(a, sr, t, f, 0.32, 0.8, 0.02);
    partial(a, sr, t, f * 2, 0.03, 0.3, 0.01);
  });
  return normalise(a, 0.6);
}

/** Name -> renderer, in the order they are built after the context unlocks. */
export const VOICES = {
  wisp, wispChain, nearMiss, multiCatch, leapBubbles, leapSplash, leapLand, koiCatch,
  intention: (sr) => bowl(sr), intentionsComplete, bell,
};
