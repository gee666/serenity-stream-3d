// Sounds for the river's extras: spirit lights, close passes, double catches, leaping koi,
// bridge bells, intentions, and a rushing bed under swift water.
// One-shots are rendered once (voices.js) into AudioBuffers and played through the main
// module's play(), so they share its voice limit, the attract-mode gate and the sfx bus.
import { VOICES } from './voices.js';

/** Relative one-shot gains: everything sits under the music and the catch sounds. */
export const EXTRA_GAIN = {
  wisp: 0.3, wispChain: 0.42, nearMiss: 0.42, multiCatch: 0.42, leapBubbles: 0.4, leapSplash: 0.42,
  leapLand: 0.42, koiCatch: 0.52, intention: 0.5, intentionsComplete: 0.58, bell: 0.62,
};
// The wisp chain climbs G major pentatonic and always lands on the octave.
const WISP_STEPS = [-5, -3, 0, 2, 4, 7, 9, 12];
const RENDER_RATE = 32000; // content stays under 7 kHz; a lower rate renders faster
const RAPID_LEVEL = 0.34;

/**
 * @param {object} o
 * @param {object} o.ctx engine ctx
 * @param {(name: string, buf: AudioBuffer) => void} o.addBuffer
 * @param {(name: string, opts?: object) => any} o.play
 * @param {(x: number, d: number) => number} o.panFor
 */
export function createExtrasAudio({ ctx, addBuffer, play, panFor }) {
  const { app, events, sim, boat } = ctx;
  const vnoise = ctx.noise.vnoise;
  let ac = null, bed = null, rapidS = 0, t = 0;
  const splashed = new WeakSet();

  /** After the context exists: render voices one per task so no frame stalls. */
  function build(context, g) {
    ac = context;
    const names = Object.keys(VOICES);
    const sr = Math.min(RENDER_RATE, ac.sampleRate);
    let i = 0;
    const t0 = performance.now();
    const next = () => {
      if (!ac) return;
      if (i >= names.length) {
        if (ctx.params.debug) console.info(`[audio] ${names.length} extra voices rendered at ${sr} Hz, ${Math.round(performance.now() - t0)} ms`);
        return;
      }
      const name = names[i++];
      try {
        const data = VOICES[name](sr);
        const buf = ac.createBuffer(1, data.length, sr);
        buf.copyToChannel(data, 0);
        addBuffer(name, buf);
      } catch (err) { console.warn(`[audio] could not render ${name}`, err); }
      setTimeout(next, 30);
    };
    setTimeout(next, 400);
    buildBed(g);
  }

  /** Swift water: two noise beds, band-limited, surging slowly. Silent until a rapid. */
  function buildBed(g) {
    if (!g.noise) return;
    const out = ac.createGain(); out.gain.value = 0; out.connect(g.ambLP);
    const bp = ac.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 700; bp.Q.value = 0.55;
    const lp = ac.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 2600; lp.Q.value = 0.4;
    const low = ac.createBiquadFilter(); low.type = 'lowpass'; low.frequency.value = 260; low.Q.value = 0.5;
    const lowG = ac.createGain(); lowG.gain.value = 0.9;
    const a = ac.createBufferSource(); a.buffer = g.noise.pink; a.loop = true; a.playbackRate.value = 0.92;
    const b = ac.createBufferSource(); b.buffer = g.noise.brown; b.loop = true; b.playbackRate.value = 1.07;
    const pa = ac.createStereoPanner(); pa.pan.value = -0.5;
    const pb = ac.createStereoPanner(); pb.pan.value = 0.5;
    a.connect(bp).connect(lp).connect(pa).connect(out);
    b.connect(low).connect(lowG).connect(pb).connect(out);
    a.start(ac.currentTime + 0.05, Math.random() * 4);
    b.start(ac.currentTime + 0.05, Math.random() * 4);
    bed = { out, bp, lp };
  }

  const offs = [
    events.on('wisp', (w, got, total) => {
      const step = WISP_STEPS[Math.max(0, Math.min(7, 8 - total + got - 1))];
      play('wisp', { detune: step * 100, pan: panFor(w.x, w.d) });
    }),
    events.on('wispChain', () => play('wispChain', { delay: 0.14 })),
    events.on('nearMiss', (rock, gap) => {
      const close = 1 - Math.max(0, Math.min(1, gap / 13));
      play('nearMiss', { pan: panFor(rock.x, rock.d) * 1.2, gain: 0.7 + 0.3 * close, rate: 0.95 + 0.1 * Math.random() });
    }),
    events.on('multiCatch', (hits) => play('multiCatch', { delay: 0.06, detune: Math.min(4, hits - 2) * 200 })),
    events.on('leap', (l) => play('leapBubbles', { pan: panFor(l.x, l.d) })),
    events.on('leapLand', (l) => { if (!l.caught) play('leapLand', { pan: panFor(l.x, l.d) }); }),
    events.on('koiCatch', () => play('koiCatch')),
    events.on('bell', () => play('bell')),
    events.on('intention', () => play('intention')),
    events.on('intentionsComplete', () => play('intentionsComplete', { delay: 0.3 })),
  ];

  function update(dt, fade, attractS) {
    if (!ac) return;
    t += dt;
    const ex = sim.extras;
    if (!ex) return;
    // the koi leaves the water: splash when its leap begins (it runs on world time)
    for (let i = 0; i < ex.leapers.length; i++) {
      const l = ex.leapers[i];
      if (l.t >= 0 && !splashed.has(l)) { splashed.add(l); play('leapSplash', { pan: panFor(l.x, l.d) }); }
    }
    if (!bed) return;
    const live = app.state === 'playing' || app.attract;
    rapidS += ((live ? ex.rapid : 0) - rapidS) * Math.min(1, dt * 1.5);
    const surge = 0.78 + 0.22 * vnoise(t * 0.6, 41.7);
    const speed = Math.min(1, Math.abs(boat.speed) / 16);
    const level = RAPID_LEVEL * fade * rapidS * (0.6 + 0.4 * speed) * surge * (1 - 0.55 * attractS);
    bed.out.gain.setTargetAtTime(level, ac.currentTime, 0.25);
    bed.bp.frequency.setTargetAtTime(520 + 520 * rapidS * surge, ac.currentTime, 0.3);
    bed.lp.frequency.setTargetAtTime(1600 + 1600 * rapidS, ac.currentTime, 0.4);
  }

  return {
    build, update,
    dispose() { for (const off of offs) off(); ac = null; },
  };
}
