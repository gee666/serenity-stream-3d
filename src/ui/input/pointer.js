// Mouse and touch on the canvas (Pointer Events).
// Touch follows control_input.dart's gesture mode; the mouse gets free look, taps and wheel zoom.

export const TAP_MAX_MS = 280; // ControlInput.kTapMaxMs
export const DOUBLE_TAP_MS = 330; // kDoubleTapMs
const SLOP = 10; // kSlop (touch)
const MOUSE_SLOP = 6;
const THROTTLE_DY = 36;
const THROTTLE_RELEASE = 22;
const AXIS_RATIO = 1.3; // kAxisRatio
const DRAG_GAIN = 0.76;
const RESPONSE_SECONDS = 0.095;
const MAX_LANE_RATE = 215;
const LANE_SPAN = 540; // sim units across the original's view width
const HOLD_MS = 150; // first finger counts as holding after this long
const MIN_REF_WIDTH = 520; // px: below this the drag gain stops growing

/**
 * @param {object} o
 * @param {HTMLCanvasElement} o.canvas
 * @param {object} o.ctl shared controller (see input.js): canDrive(), sim, rig, settings, tap(), stillness(), setDevice()
 */
export function createPointer({ canvas, ctl }) {
  const pointers = new Map(); // id -> {x, y, sx, sy, t, type, button, consumed}
  let primary = null; // touch primary id
  let dragging = false, vertical = false;
  let pending = 0; // unapplied lane displacement, in simulation units
  let two = null; // {cx, cy, dist} two-finger look/pinch
  let mouse = null; // active mouse press

  const now = () => performance.now();

  function lookPx(dx, dy) {
    ctl.rig.look(dx, ctl.settings.get('invertY') ? -dy : dy);
  }

  function centroid() {
    let cx = 0, cy = 0, n = 0;
    for (const p of pointers.values()) { if (p.type !== 'mouse') { cx += p.x; cy += p.y; n++; } }
    return n ? { cx: cx / n, cy: cy / n } : null;
  }
  function touchDist() {
    const ts = [...pointers.values()].filter((p) => p.type !== 'mouse');
    if (ts.length < 2) return 1;
    return Math.hypot(ts[0].x - ts[1].x, ts[0].y - ts[1].y) || 1;
  }

  function releasePrimary() {
    if (primary != null) {
      primary = null;
      dragging = vertical = false;
      ctl.touchRelease();
    }
  }

  function down(e) {
    if (!e.isPrimary && e.pointerType === 'mouse') return;
    ctl.setDevice(e.pointerType === 'mouse' ? 'keyboard' : 'touch');
    canvas.focus({ preventScroll: true });
    try { canvas.setPointerCapture(e.pointerId); } catch { /* not capturable */ }
    const p = { x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, t: now(), type: e.pointerType, button: e.button, consumed: false, moved: 0 };
    pointers.set(e.pointerId, p);

    if (e.pointerType === 'mouse') {
      if (e.button === 1) { e.preventDefault(); if (ctl.canDrive()) ctl.stillness(); p.consumed = true; return; }
      mouse = p;
      return;
    }
    // touch / pen
    if (primary == null && !two) {
      primary = e.pointerId;
      dragging = vertical = false;
      return;
    }
    if (two) { p.consumed = true; return; }
    const first = pointers.get(primary);
    if (first && (dragging || now() - first.t > HOLD_MS)) {
      // second finger tapping while the first holds: swing right away (as the original)
      if (ctl.canDrive()) ctl.swing();
      p.consumed = true;
      return;
    }
    // two fingers together: look and pinch, the lane is let go
    pending = 0;
    releasePrimary();
    const c = centroid();
    two = { cx: c.cx, cy: c.cy, dist: touchDist() };
    for (const q of pointers.values()) q.consumed = true;
  }

  function move(e) {
    const p = pointers.get(e.pointerId);
    if (!p) return;
    const dx = e.clientX - p.x, dy = e.clientY - p.y;
    p.x = e.clientX; p.y = e.clientY;
    p.moved = Math.max(p.moved, Math.hypot(p.x - p.sx, p.y - p.sy));

    if (p.type === 'mouse') {
      if (p !== mouse || p.consumed) return;
      if (p.moved > MOUSE_SLOP || p.button === 2) lookPx(dx, dy);
      return;
    }
    if (two) {
      const c = centroid(), dist = touchDist();
      if (c) {
        lookPx((c.cx - two.cx) * .75, (c.cy - two.cy) * .75);
        const ratio = dist / two.dist;
        if (Math.abs(Math.log(ratio)) > 0.002) ctl.rig.zoom(-Math.log(ratio) / 0.18);
        two.cx = c.cx; two.cy = c.cy; two.dist = dist;
      }
      return;
    }
    if (e.pointerId !== primary) return;
    const tx = p.x - p.sx, ty = p.y - p.sy;
    // A narrow portrait phone would otherwise steer twice as fast per pixel as a laptop.
    const gain = LANE_SPAN * DRAG_GAIN * ctl.settings.get('steerSensitivity') / Math.max(MIN_REF_WIDTH, canvas.clientWidth);
    if (!ctl.canDrive()) return;
    if (!dragging) {
      if (Math.hypot(tx, ty) <= SLOP) return;
      dragging = true;
      vertical = Math.abs(ty) > AXIS_RATIO * Math.abs(tx);
      ctl.touch.held = true;
      // Consume the tap dead zone instead of jumping by its full width.
      pending = 0;
      p.lastDrag = 0;
    }
    if (vertical) {
      if (Math.abs(ty) >= THROTTLE_DY) ctl.touch.throttle = -Math.sign(ty);
      else if (Math.abs(ty) <= THROTTLE_RELEASE || ty * ctl.touch.throttle > 0) ctl.touch.throttle = 0;
    }
    // Allow a deliberate turn while paddling, not incidental thumb drift.
    const deadZone = vertical ? THROTTLE_DY : SLOP;
    const drag = Math.sign(tx) * Math.max(0, Math.abs(tx) - deadZone);
    const delta = (drag - p.lastDrag) * gain;
    p.lastDrag = drag;
    // Don't keep turning the old way after a deliberate reversal.
    if (pending * delta < 0 && Math.abs(delta) > 2) pending = 0;
    pending += delta;
  }

  function up(e, cancelled = false) {
    const p = pointers.get(e.pointerId);
    if (!p) return;
    pointers.delete(e.pointerId);
    try { canvas.releasePointerCapture(e.pointerId); } catch { /* fine */ }
    const quick = now() - p.t <= TAP_MAX_MS;

    if (p.type === 'mouse') {
      if (p === mouse) mouse = null;
      if (!cancelled && !p.consumed && p.button === 0 && quick && p.moved < MOUSE_SLOP && ctl.canDrive()) ctl.tap();
      return;
    }
    if (two) {
      let left = 0; for (const q of pointers.values()) if (q.type !== 'mouse') left++;
      if (left === 0) two = null;
      else { const c = centroid(); two.cx = c.cx; two.cy = c.cy; two.dist = touchDist(); }
      return;
    }
    if (p.consumed) return;
    if (e.pointerId !== primary) return;
    if (!cancelled && !dragging && quick && ctl.canDrive()) ctl.tap();
    // Allow quick swipes between frames, but no long drift after lifting.
    pending = cancelled ? 0 : Math.max(-16, Math.min(16, pending));
    releasePrimary();
  }

  function wheel(e) {
    e.preventDefault();
    ctl.setDevice('keyboard');
    const unit = e.deltaMode === 1 ? 33 : e.deltaMode === 2 ? 400 : 1;
    ctl.rig.zoom(Math.max(-3, Math.min(3, (e.deltaY * unit) / 100)));
  }

  const onUp = (e) => up(e, false), onCancel = (e) => up(e, true);
  const onMenu = (e) => e.preventDefault();
  const onDbl = (e) => e.preventDefault();
  canvas.addEventListener('pointerdown', down);
  canvas.addEventListener('pointermove', move);
  canvas.addEventListener('pointerup', onUp);
  canvas.addEventListener('pointercancel', onCancel);
  canvas.addEventListener('lostpointercapture', onCancel);
  canvas.addEventListener('wheel', wheel, { passive: false });
  canvas.addEventListener('contextmenu', onMenu);
  canvas.addEventListener('dblclick', onDbl);

  return {
    advance(dt) {
      if (!ctl.canDrive()) { pending = 0; return; }
      if (!pending || dt <= 0) return;
      const step = pending * (1 - Math.exp(-dt / RESPONSE_SECONDS));
      const limit = MAX_LANE_RATE * dt;
      const applied = Math.max(-limit, Math.min(limit, step));
      ctl.sim.moveLane(applied);
      pending -= applied;
      if (Math.abs(pending) < .05) pending = 0;
    },
    reset() {
      pending = 0;
      pointers.clear();
      primary = null; dragging = vertical = false; two = null; mouse = null;
    },
    dispose() {
      canvas.removeEventListener('pointerdown', down);
      canvas.removeEventListener('pointermove', move);
      canvas.removeEventListener('pointerup', onUp);
      canvas.removeEventListener('pointercancel', onCancel);
      canvas.removeEventListener('lostpointercapture', onCancel);
      canvas.removeEventListener('wheel', wheel);
      canvas.removeEventListener('contextmenu', onMenu);
      canvas.removeEventListener('dblclick', onDbl);
    },
  };
}
