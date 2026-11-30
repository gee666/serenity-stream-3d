// Gamepad polling (standard mapping). Edge-triggered buttons, analog sticks and triggers.
const DEAD = 0.16;
const B = { A: 0, B: 1, X: 2, Y: 3, LB: 4, RB: 5, LT: 6, RT: 7, BACK: 8, START: 9, UP: 12, DOWN: 13, LEFT: 14, RIGHT: 15 };

function dead(v, dz = DEAD) {
  const a = Math.abs(v);
  return a < dz ? 0 : Math.sign(v) * ((a - dz) / (1 - dz));
}

export function createGamepad() {
  const prev = new Uint8Array(20);
  const state = {
    connected: false,
    steer: 0, throttle: 0, lookX: 0, lookY: 0,
    /** Buttons pressed this poll (edge), by name. */
    pressed: { A: false, B: false, X: false, Y: false, START: false, BACK: false, UP: false, DOWN: false, LEFT: false, RIGHT: false },
    /** Left stick, raw after the dead zone (menus). */
    navX: 0, navY: 0,
    active: false, // any input this poll
    index: -1,
  };

  function btn(gp, i) {
    const b = gp.buttons[i];
    return b ? (typeof b === 'object' ? b.pressed || b.value > 0.5 : b > 0.5) : false;
  }
  function val(gp, i) { const b = gp.buttons[i]; return b ? (typeof b === 'object' ? b.value : b) : 0; }

  function poll() {
    for (const k in state.pressed) state.pressed[k] = false;
    state.active = false;
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    let gp = null;
    for (const p of pads) { if (p && p.connected && p.mapping === 'standard') { gp = p; break; } }
    if (!gp) for (const p of pads) { if (p && p.connected) { gp = p; break; } }
    state.connected = !!gp;
    if (!gp) { state.steer = state.throttle = state.lookX = state.lookY = 0; return state; }
    state.index = gp.index;
    const ax = gp.axes;
    // radial dead zone on the left stick, shaped for fine control near centre
    const lx = ax[0] ?? 0, ly = ax[1] ?? 0, mag = Math.hypot(lx, ly);
    let sx = mag < DEAD ? 0 : lx * ((mag - DEAD) / (1 - DEAD)) / mag;
    sx = Math.sign(sx) * Math.abs(sx) ** 1.35;
    if (btn(gp, B.LEFT)) sx = -1;
    if (btn(gp, B.RIGHT)) sx = 1;
    state.steer = sx;
    const rt = val(gp, B.RT), lt = val(gp, B.LT);
    state.throttle = rt > 0.3 || btn(gp, B.UP) ? 1 : (lt > 0.3 || btn(gp, B.DOWN) ? -1 : 0);
    state.navX = dead(lx, 0.3);
    state.navY = dead(ly, 0.3);
    state.lookX = dead(ax[2] ?? 0, 0.18);
    state.lookY = dead(ax[3] ?? 0, 0.18);
    for (const name in state.pressed) {
      const i = B[name], on = btn(gp, i) ? 1 : 0;
      if (on && !prev[i]) state.pressed[name] = true;
      prev[i] = on;
    }
    for (let i = 0; i < gp.buttons.length && i < 20; i++) if (btn(gp, i)) { state.active = true; break; }
    if (Math.abs(sx) > 0 || state.lookX || state.lookY || rt > 0.3 || lt > 0.3) state.active = true;
    return state;
  }

  function rumble(strong = 0.8, weak = 0.5, ms = 260) {
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    const gp = state.index >= 0 ? pads[state.index] : null;
    const act = gp?.vibrationActuator;
    if (act?.playEffect) act.playEffect('dual-rumble', { startDelay: 0, duration: ms, strongMagnitude: strong, weakMagnitude: weak }).catch(() => {});
  }

  return { poll, rumble, state };
}
