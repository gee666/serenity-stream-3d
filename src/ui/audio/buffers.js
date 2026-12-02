// Audio asset loading and procedural buffers (noise beds, night insects).
// Everything here is computed once; nothing runs per frame.

const ASSETS = ['music', 'nature', 'rain', 'wind', 'scrape', 'swing', 'catch', 'zen', 'lotus', 'shield', 'stillness', 'death'];
/** Loops whose files end on a different sample than they begin get a short equal-power crossfade. */
const SEAM_MS = { rain: 60, scrape: 40, wind: 60, nature: 30 };

/** Fetch every WAV right away (no AudioContext needed); decode later on demand. */
export function prefetch(base = `${import.meta.env.BASE_URL}audio/`) {
  const raw = new Map();
  for (const name of ASSETS) {
    raw.set(name, fetch(`${base}${name}.wav`).then((r) => (r.ok ? r.arrayBuffer() : null)).catch(() => null));
  }
  return raw;
}

/**
 * Decode in priority order (beds first), one at a time so the main thread stays smooth.
 * `onReady(name, buffer)` fires as each one lands.
 */
export async function decodeAll(ac, raw, onReady) {
  for (const name of ASSETS) {
    try {
      const ab = await raw.get(name);
      if (!ab) continue;
      let buf = await ac.decodeAudioData(ab.slice(0));
      if (SEAM_MS[name]) buf = seamless(ac, buf, SEAM_MS[name] / 1000);
      onReady(name, buf);
    } catch (err) {
      console.warn(`[audio] could not decode ${name}.wav`, err);
    }
  }
}

/**
 * Fold the last `fade` seconds over the start with an equal-power crossfade, so a looping
 * source has no step at the seam. The result is `fade` seconds shorter.
 */
export function seamless(ac, buf, fade) {
  const n = buf.length, f = Math.min(Math.floor(fade * buf.sampleRate), Math.floor(n / 4));
  if (f < 8) return buf;
  const out = ac.createBuffer(buf.numberOfChannels, n - f, buf.sampleRate);
  for (let c = 0; c < buf.numberOfChannels; c++) {
    const src = buf.getChannelData(c), dst = out.getChannelData(c);
    dst.set(src.subarray(0, n - f));
    for (let i = 0; i < f; i++) {
      const t = (i + 0.5) / f;
      dst[i] = src[i] * Math.sin(t * Math.PI / 2) + src[n - f + i] * Math.cos(t * Math.PI / 2);
    }
  }
  return out;
}

function seamlessArray(a, f) {
  const n = a.length - f, out = new Float32Array(n);
  out.set(a.subarray(0, n));
  for (let i = 0; i < f; i++) {
    const t = (i + 0.5) / f;
    out[i] = a[i] * Math.sin(t * Math.PI / 2) + a[n + i] * Math.cos(t * Math.PI / 2);
  }
  return out;
}

function lcg(seed) {
  let s = seed >>> 0;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
}

/**
 * Seamless noise loops: `pink` (Kellet filter) and `brown` (leaky integrator).
 * Peak-normalised to about 0.9.
 */
export function makeNoise(ac, kind, seconds = 6, seed = 1) {
  const sr = ac.sampleRate, f = Math.floor(sr * 0.08), n = Math.floor(sr * seconds) + f;
  const a = new Float32Array(n), rnd = lcg(seed);
  let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0, br = 0;
  for (let i = 0; i < n; i++) {
    const w = rnd() * 2 - 1;
    if (kind === 'brown') {
      br = br * 0.996 + w * 0.06;
      a[i] = br;
    } else {
      b0 = 0.99886 * b0 + w * 0.0555179; b1 = 0.99332 * b1 + w * 0.0750759;
      b2 = 0.969 * b2 + w * 0.153852; b3 = 0.8665 * b3 + w * 0.3104856;
      b4 = 0.55 * b4 + w * 0.5329522; b5 = -0.7616 * b5 - w * 0.016898;
      a[i] = b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362;
      b6 = w * 0.115926;
    }
  }
  // remove DC, normalise
  let mean = 0; for (let i = 0; i < n; i++) mean += a[i]; mean /= n;
  let pk = 1e-6; for (let i = 0; i < n; i++) { a[i] -= mean; pk = Math.max(pk, Math.abs(a[i])); }
  for (let i = 0; i < n; i++) a[i] *= 0.9 / pk;
  const data = seamlessArray(a, f);
  const buf = ac.createBuffer(1, data.length, sr);
  buf.copyToChannel(data, 0);
  return buf;
}

/**
 * A stereo night loop: three distant field crickets (soft raised-cosine pulses on a
 * 4.3 to 5.1 kHz carrier with a little wobble) plus a very low, slow tree-frog purr.
 * Chirps never cross the loop seam. Peak about 0.35.
 */
export function makeNight(sampleRate = 32000, seconds = 11) {
  const n = Math.floor(sampleRate * seconds);
  const L = new Float32Array(n), R = new Float32Array(n), rnd = lcg(77);
  const crickets = [
    { f: 4420, amp: 0.30, pan: -0.55, period: 0.62, pulses: 3 },
    { f: 4870, amp: 0.17, pan: 0.6, period: 0.81, pulses: 4 },
    { f: 5150, amp: 0.10, pan: 0.05, period: 0.7, pulses: 2 },
  ];
  const pulseLen = 0.022, pulseGap = 0.017;
  for (const c of crickets) {
    const gl = Math.sqrt(0.5 * (1 - c.pan)), gr = Math.sqrt(0.5 * (1 + c.pan));
    let t = rnd() * c.period;
    // A cricket sings in phrases with short rests, like the real thing.
    let phrase = 3 + Math.floor(rnd() * 6);
    while (t < seconds - 0.3) {
      const chirpAmp = c.amp * (0.75 + 0.25 * rnd());
      for (let p = 0; p < c.pulses; p++) {
        const t0 = t + p * (pulseLen + pulseGap);
        const i0 = Math.floor(t0 * sampleRate), len = Math.floor(pulseLen * sampleRate);
        const wob = (rnd() - 0.5) * 40;
        for (let i = 0; i < len && i0 + i < n; i++) {
          const u = i / len;
          const env = 0.5 - 0.5 * Math.cos(u * Math.PI * 2); // raised cosine: no clicks
          const tt = (i0 + i) / sampleRate;
          const s = Math.sin(2 * Math.PI * (c.f + wob) * tt) * env * env * chirpAmp;
          L[i0 + i] += s * gl; R[i0 + i] += s * gr;
        }
      }
      t += c.period * (0.92 + 0.16 * rnd());
      if (--phrase <= 0) { t += 0.8 + rnd() * 1.6; phrase = 3 + Math.floor(rnd() * 6); }
    }
  }
  // Tree frog: soft 600 Hz purr, a few slow croaks per loop (low level, warm).
  for (let k = 0; k < 4; k++) {
    const t0 = 0.6 + k * (seconds / 4) + rnd() * 0.8, dur = 0.38 + rnd() * 0.2;
    const pan = rnd() * 1.2 - 0.6, gl = Math.sqrt(0.5 * (1 - pan)), gr = Math.sqrt(0.5 * (1 + pan));
    const i0 = Math.floor(t0 * sampleRate), len = Math.floor(dur * sampleRate), f0 = 520 + rnd() * 160;
    for (let i = 0; i < len && i0 + i < n; i++) {
      const u = i / len, tt = i / sampleRate;
      const env = Math.sin(u * Math.PI) ** 2;
      const purr = 0.55 + 0.45 * Math.sin(2 * Math.PI * 38 * tt); // amplitude flutter
      const s = (Math.sin(2 * Math.PI * f0 * tt) + 0.3 * Math.sin(2 * Math.PI * f0 * 2 * tt)) * env * purr * 0.07;
      L[i0 + i] += s * gl; R[i0 + i] += s * gr;
    }
  }
  return { sampleRate, L, R };
}

export function nightBuffer(ac) {
  const { sampleRate, L, R } = makeNight(Math.min(ac.sampleRate, 32000));
  const buf = ac.createBuffer(2, L.length, sampleRate);
  buf.copyToChannel(L, 0); buf.copyToChannel(R, 1);
  return buf;
}
