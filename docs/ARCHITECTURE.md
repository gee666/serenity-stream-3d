# Serenity Stream 3D: architecture and module contract

A three.js (r187, WebGL2) remake of the Flutter game in `../serenity_stream`.
The simulation is a 1:1 JS port (`src/sim`). Everything visual is new.

Run: `npm run dev` serves `http://127.0.0.1:5173/`. `npm test` runs the sim tests.

## Ownership

| Path | Owner | Notes |
|---|---|---|
| `src/sim/**`, `test/**` | sim port | pure JS, no three.js |
| `src/engine/**`, `src/main.js`, `index.html`, `docs/**`, `package.json` | lead | do not edit; ask the lead |
| `src/world/terrain.js` (+ `src/world/terrain/**`) | terrain | banks, river bed, valley, bank stones |
| `src/world/flora.js` (+ `src/world/flora/**`) | flora | trees, reeds, grass, flowers, lily pads |
| `src/world/boat.js` (+ `src/world/boat/**`) | boat | hull, fittings, net, lantern |
| `src/world/riverObjects.js` (+ `src/world/objects/**`) | river objects | hazard rocks, lotus pickups, bridges, landing, drifting leaves and lanterns |
| `src/world/fauna.js` (+ `src/world/fauna/**`) | fauna | butterflies, dragonflies, koi, birds, fireflies |
| `src/world/vfx.js` (+ `src/world/vfx/**`) | vfx | rain, spray, petals, bursts, mist, catch labels |
| `src/ui/**`, `public/**` | ui | HUD, menus, input, audio, storage |

Edit only what you own. Shared needs go through the lead.

## Coordinates (`ctx.coords`, `src/engine/coords.js`)

- Sim space: `x` lateral (river centre near 500), `d` distance downstream, in sim units.
- World space: metres, Y up. Downstream is **-Z**. Sim `+x` is world `+X`. Calm water is `y = 0`.
- `S = 0.06` metres per sim unit. `wx(x)`, `wz(d)`, `simX(wx)`, `simD(wz)`, `toWorld(x, d, y, out)`.
- Typical sizes: river 12 to 24 m wide, boat 4.3 m long, drift 9 m/s, fast 16 m/s, slow 4 m/s.
  A hazard rock has radius `rock.r * S` = 1.0 to 2.2 m. The net sweeps 3.5 to 4.6 m ahead of the boat centre.

## Module contract

Each module file exports one function. The engine imports it dynamically; a module that
throws is reported on screen and skipped, the rest keep running.

```js
export async function create(ctx) {
  // build once; add objects to ctx.scene (or ctx.boat.root)
  return {
    preUpdate(frame) {},  // optional, before the sim step (input goes here)
    update(frame) {},     // optional, every rendered frame, after sim + water + boat pose
    reset() {},           // optional, a new run started: sim lists are fresh, the river shape may have changed
    resize(w, h) {},      // optional
    dispose() {},         // optional
  };
}
```

`frame`: `dt` (s, capped 0.05, **0 while paused**), `dtRaw` (uncapped, always runs),
`wdt` (world step: `dt` slowed to 38% during stillness; use it for anything that lives in the
river world), `time` (real seconds since boot), `index`, `paused`, `stats`, `camera`.

### `ctx`

| Field | What |
|---|---|
| `THREE` | the three.js namespace (import addons yourself from `three/addons/...`) |
| `scene`, `camera`, `renderer`, `canvas`, `uiRoot` | `uiRoot` is the `#ui` div over the canvas (`pointer-events: none`; enable on your own elements) |
| `sim` | the `SerenityGame` instance. **Read-only** for world modules. Field names equal the Dart source (`src/sim/game.js`) |
| `app` | game flow: `state`, `attract`, `run`, `startEndless()`, `startJourney(n)`, `restart()`, `toTitle()`, `pause()`, `resume()`, `togglePause()`, `setQuality(tier)`, `autopilot` |
| `events` | emitter: `on(name, fn)` returns an unsubscribe function |
| `env` | time of day, weather, wind, light, palette. See below |
| `water` | `heightAt(x,z)`, `normalAt(x,z,out)`, `flowAt(x,z,out)`, `addRipple(x,z,radius,height,foam)`, `addWake(x,z,radius,ratePerSecond,foam)`, `time`, `level` |
| `boat` | boat pose: `root` (Group; parent your boat model here), `position`, `quaternion`, `yaw`, `pitch`, `roll`, `heave`, `forward`, `right`, `speed`, `relSpeed`, `accel`, `yawRate`, `steer`, `throttle`, `sink`, `spirit`, `scraping` |
| `cameraRig` | `mode`, `modes`, `setMode(name)`, `next()`, `look(dxPx, dyPx)`, `zoom(delta)`, `resetLook()`, `sensitivity`, `autoCenter`, `viewDir` |
| `quality` | `tier`, `level` 0..3, `density` (instance count multiplier), `drawDistance` (m), `shadowRange` (m), `mobile` |
| `coords`, `river`, `riverGeo`, `noise` | helper namespaces (below) |
| `HULL` | boat reference dimensions (below) |
| `LAYERS`, `S`, `GamePhase`, `WeatherKind`, `journeySpec` | constants and helpers |
| `params` | URL query parameters |
| `mods` | `ctx.mods.<moduleName>` is the API object returned by a module created earlier (order: terrain, flora, boat, riverObjects, fauna, vfx, audio, input, ui). May be missing: guard it. Note `ctx.boat` is the lead's pose object; the boat model's API is `ctx.mods.boat` |

### Events (`ctx.events`)

App: `state (next, prev)`, `reset (run, attract)`, `start (run, attract)`, `camera (mode)`, `resize (w, h)`.

Sim: `catch (isZen)`, `catchAt ({x, d, kind, base, combo})` with kind `butterfly|zen|dragonfly|lotus`,
`lotus`, `shieldGain`, `shieldUse`, `swing`, `stillness`, `scrape (on)`, `quote (text, omen)`,
`toast (text)`, `crash`, `rockHit (rock, shielded)`, `passBest`, `weather (kind)`, `death`, `arrive`.

Gameplay extras (see the next section): `wisp (wisp, got, total)`, `wispChain (total, lastWisp)`, `nearMiss (rock, gap)`,
`multiCatch (hits, bonus)`, `leap (leaper)`, `leapLand (leaper)`, `koiCatch (leaper)`, `bell (slot, d)`, `rapids (on)`,
`intention (index, intention)`, `intentionProgress (index, intention)`, `intentionsComplete (round)`, `intentionsDealt (list, round)`.
`catchAt` also fires with kind `wisp` and `koi`.

Sim events also fire during the title-screen demo run. Check `ctx.app.attract` before
touching score, stats or loud audio.

### Gameplay extras (`ctx.sim.extras`, `src/sim/extras.js`)

Added for the 3D game. All positions are sim units (`x`, `d`); convert with `ctx.coords`.
Arrays keep their identity for the whole session and are emptied on reset.

| What | State | Rules |
|---|---|---|
| Spirit lights | `extras.wisps`: `Wisp {x, d, chain, index, total, ph, taken}`. `extras.chains`: Map chain id to `{total, got, lost}` | Chains of 4 to 8 lights, 44 units apart, weaving between the stones. The boat gathers one by passing within 30 units (+3 grace). A whole chain pays +12 and some serenity. A light the boat passes is lost and removed. Lights exist up to `sim.genAhead` (5200 units) ahead. |
| Close pass | `rock.minGap`, `rock.grazed` | Passing a stone with less than 13 units between hull and stone pays +6. Event `nearMiss`. |
| Double catch | | Two or more catches in one sweep: +8 per extra catch. Event `multiCatch`. |
| Leaping koi | `extras.leapers`: `Leaper {x, d, x0, vx, t, dur, h, airborne, reach, caught}` | Every 20 to 36 s a golden koi jumps across the bow. `t` runs from -0.7 (warning: a swirl where it will surface) to `dur` (1.5 s). `h` is the 0..1 arc height, `x` moves with `vx`. Netting it in the air pays +30. Events `leap` (at the warning), `koiCatch`, `leapLand`. At most one at a time. |
| Bridge bell | `extras.bellInReach(sim)` | A bell hangs under the middle of every bridge (`river.bridgeDistance(slot)`, river centre). Swinging the net within about 90 units of the bridge rings it: +15, once per bridge. Event `bell (slot, d)`. |
| Swift water | `extras.rapids`: `Rapid {d0, d1, at(d)}`, `extras.rapid` 0..1 under the boat, `extras.rapidAt(d)`, `extras.inRapid` | 900-unit stretches where the current runs 1.42 times faster. Event `rapids (on)`. Leaving one pays +10. |
| Intentions | `extras.intentions`: three `Intention {id, text, target, progress, done}`; `extras.round`; `extras.stats` | Endless mode only. `text` is an English key with `{n}` for the target. Each one fulfilled pays +25; all three fill the serenity lotus and deal a harder set. |

`extras.stats` counts for the run: `wisps, chains, nearMisses, multi, koi, bells, rapids, butterflies, golden, lotuses, maxCombo, intentions`.

New toasts (English keys, need translations): `the lights follow you · +12`, `a breath from the stone · +6`,
`two in one sweep · +8` (and `{n} in one sweep · +{m}`), `the golden koi blesses you · +30`, `the bridge bell sings · +15`,
`swift water`, `the river settles · +10`, `an intention fulfilled · +25`.

### App states

`loading -> title -> playing <-> paused -> dead | arrived`. In `title` a demo run plays
itself (`app.attract === true`, autopilot on, cinematic camera). `sim.phase` (`title|play|dead|arrived`)
is the sim's own phase and is `play` during the demo.

## Environment (`ctx.env`)

Updated every frame before modules.

- `phase` 0 dawn, 1 morning, 2 golden, 3 dusk, 4 night (fractional, wraps at 5), `phaseName`, `night` 0..1, `dusk` 0..1, `daylight` 0..1.
- `sunDir`, `moonDir`, `lightDir` (unit vectors **towards** the light; `lightDir` is the dominant one), `lightColor`, `sunColor` (linear, intensity included), `ambient`, `skyZenith`, `skyHorizon`, `fogColor`, `fogDensity`, `exposure`.
- `weather`: smoothed `{sun, clouds, rain, wind, fog, waves, windX, gustWarn}` 0..1 (`windX` is signed).
- `wind`: `{x, z, strength, gust}`: unit direction in world XZ, strength 0..1, gust 0..1.
- `wetness` 0..1 (lags rain), `cloudCover`, `overcast`, `stillness` 0..1 (eased).
- `pal`: the sim palette as linear `THREE.Color`s: `waterTop, waterBot, hi, bankNear, bankFar, folA, folB, sand, sparkle, glow`. Lighting already carries the time of day; use `pal` as a mild tint (25% at most).
- `uniforms`: shared uniform objects. Put the **same object** into your material: `uniforms: { uTime: ctx.env.uniforms.uTime }` or in `onBeforeCompile`: `shader.uniforms.uWind = ctx.env.uniforms.uWind`.
  `uTime` (s), `uWind` (vec4: dir.x, dir.z, strength, gust), `uSunDir`, `uMoonDir`, `uLightDir`, `uLightColor`, `uSunColor`, `uSkyZenith`, `uSkyHorizon`, `uAmbient`, `uFogColor`, `uFogDensity`, `uNight`, `uRain`, `uWetness`, `uStillness`, `uNoise` (256 px tileable RGBA noise: R,G fbm, B fine noise, A ridges).
- The scene has one shadow-casting `DirectionalLight` (sun or moon), one `HemisphereLight`, `scene.environment` (sky IBL, refreshed about once a second) and `scene.fog` (`FogExp2`, patched to be height-aware). Do not add other global lights. Small local `PointLight`s (lanterns, fireflies) are fine: at most 4 in total across the game, no shadows.

## Rendering rules

1. HDR linear pipeline. The renderer tone-maps in post; write linear colour. Emissive above about 1.5 blooms.
   Calibration for hand-written shaders: a white diffuse surface in full sun has radiance `uLightColor * NdotL / PI` (about 1.0 at midday), and `uAmbient` is the radiance of an upward-facing white diffuse surface under sky light alone (it already contains the 1/PI). Sky and clouds are 0.1 to 1.2. Do not output values far above these for ordinary lit surfaces or they will blow out.
2. Prefer `MeshStandardMaterial` / `MeshPhysicalMaterial` (they get light, shadows, IBL and fog for free). Customize with `onBeforeCompile`. A hand-written `ShaderMaterial` must set `fog: true` and include the four fog chunks.
3. Canvas-generated colour textures need `texture.colorSpace = THREE.SRGBColorSpace`. Normal/roughness maps stay linear.
4. **Layers** (`ctx.LAYERS`):
   - `DEFAULT` (0): opaque and alpha-tested geometry. Reflected in the water, refracted under it, casts shadows.
   - `FX` (2): blended transparents with `depthWrite: false` above the water (particles, glows, rain, sprites). Drawn after the water. Not reflected. **Any `transparent: true, depthWrite: false` material that is not on FX will be drawn under the water surface and look wrong.**
   - `DETAIL` (3): opaque or alpha-tested small things that should not go into the reflection pass (grass blades, pebbles). Still in the main view and in shadows.
   - `WATER` (1): lead only.
   Use `ctx.coords.setLayer(obj, layer)`.
5. Wings, leaves and petals: use `alphaTest` (cut-out) on DEFAULT/DETAIL, with `side: DoubleSide`. On `high`/`ultra` the opaque pass is 4x MSAA, so `alphaToCoverage: true` gives soft edges.
6. Things under the water (koi, bed stones, submerged parts) are ordinary opaque objects. The water refracts, tints and adds caustics to them. Do not fake that yourself.
7. Shadows: set `castShadow` / `receiveShadow` deliberately. Nothing beyond `quality.shadowRange` metres from the boat gets shadows, so distant instanced foliage should not cast.
8. Budget for the **whole** module at `high`: about 60 draw calls, 400k triangles in view, zero per-frame allocations (pool vectors, reuse arrays, no closures in `update`). Use `InstancedMesh` for anything repeated. The scene is rendered about 2.5 times per frame (main, reflection, shadows).
9. Stream content along the river: keep roughly `quality.drawDistance` metres ahead of the boat and 60 m behind, recycle the rest. `reset()` must rebuild because the river shape changes between journeys (`ctx.river.riverParams.version` changes).
10. Dispose what you create when recycling (geometries, materials, textures).

## Helpers

`ctx.riverGeo` (world metres): `riverCenter(z)`, `riverHalfWidth(z)`, `riverSlope(z)`, `riverTangent(z, out)`,
`shoreDistance(x, z)` (negative on water), `bankSide(x, z)`, `terrainHeight(x, z)` (**the** ground height: river bed below 0, banks above), `terrainNormal(x, z, out)`, `BED_DEPTH`, plus `RIVER_GLSL` + `riverUniforms` for shaders.

`ctx.river` (sim units): `centerX(d)`, `halfW(d)`, `centerSlope(d)`, `riverParams`, `bridgeDistance(slot)`, `firstBridgeD`, `bridgeSpacing`, `nearBridge(d)`, `inNetReach(dx, dd)`, `LandingGeometry`, `hash1`, `hash2`.

`ctx.noise`: `hash11`, `hash21`, `vnoise`, `fbm`, `ridged`, `rng(seed)`, `smoothstep`, `saturate`, `mix`, `damp(rate, dt)`, `NOISE_GLSL`.

`ctx.HULL` (boat-local metres, +X starboard, +Y up, -Z bow, origin on the waterline amidships):
`length 4.3`, `beam 1.34`, `bowZ -2.25`, `sternZ 2.05`, `freeboard 0.4`, `draft 0.2`,
`eye {0, 1.0, 1.05}` (first-person eye, seated on the stern thwart), `netPivot {0, 0.62, -0.6}`.

## Debug URL parameters

`?debug=1` stats overlay (fps, draw calls, triangles) · `autostart=endless` or `autostart=journey:3` skip the title ·
`autopilot=1` the bot plays · `cam=first|chase|cinematic|top|bow` · `phase=2.4` lock time of day ·
`weather=rain:0.7` (`sunny|clouds|rain|wind|fog|waves`) lock weather · `only=terrain,boat` or `skip=ui,audio` choose modules ·
`q=low|medium|high|ultra` · `speed=3` fast-forward the sim · `d=4000` start downstream (sim units; first bridge is at 4200) · `freeze=1` stop the sim · `nopause=1` do not auto-pause when the tab is hidden (use this when testing in a background tab).

Example: `http://127.0.0.1:5173/?debug=1&autostart=endless&autopilot=1&cam=chase&phase=2.2&only=terrain,flora`

`window.__ss` is the `ctx` object.
