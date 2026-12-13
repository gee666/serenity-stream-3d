import test from 'node:test';
import assert from 'node:assert/strict';
import { createPointer } from '../src/ui/input/pointer.js';

function phone() {
  const canvas = new EventTarget();
  canvas.clientWidth = 390;
  canvas.focus = () => {};
  const ctl = {
    sim: { lane: 0, moveLane(dx) { this.lane += dx; } },
    touch: { throttle: 0 }, taps: 0,
    canDrive: () => true, settings: { get: () => 1 }, setDevice() {},
    tap() { this.taps++; }, touchRelease() { this.touch.throttle = 0; },
  };
  const pointer = createPointer({ canvas, ctl });
  function send(type, x, y = 0) {
    canvas.dispatchEvent(Object.assign(new Event('pointer' + type), {
      pointerType: 'touch', pointerId: 1, clientX: x, clientY: y,
    }));
  }
  send('down', 0);
  return { ctl, send, pointer };
}

test('touch steering ramps over frames and limits jumps after a fast drag', () => {
  const { ctl, send, pointer } = phone();
  send('move', 100);
  assert.equal(ctl.sim.lane, 0);
  pointer.advance(1 / 60);
  assert.ok(ctl.sim.lane > 0 && ctl.sim.lane < 4);
  send('move', 70);
  pointer.advance(1 / 60);
  assert.ok(ctl.sim.lane < 1);
  send('cancel', 70);
  const stopped = ctl.sim.lane;
  pointer.advance(.05);
  assert.equal(ctl.sim.lane, stopped);
});

test('gentle drags feel the same at 30 and 120 Hz', () => {
  function after(fps) {
    const { ctl, send, pointer } = phone();
    send('move', 30);
    for (let i = 0; i < fps / 5; i++) pointer.advance(1 / fps);
    return ctl.sim.lane;
  }
  assert.ok(after(30) > 12 && Math.abs(after(30) - after(120)) < .01);
});

test('paddling ignores thumb wobble and holds speed near the threshold', () => {
  const { ctl, send, pointer } = phone();
  send('move', 12, -40);
  send('move', 15, -30);
  pointer.advance(.05);
  assert.equal(ctl.touch.throttle, 1);
  assert.equal(ctl.sim.lane, 0);
  send('move', 60, -42);
  pointer.advance(.05);
  assert.ok(ctl.sim.lane > 0);
  send('move', 5, -15);
  assert.equal(ctl.touch.throttle, 0);
});

test('tap still swings, and a swipe between frames survives release but not reset', () => {
  const { ctl, send, pointer } = phone();
  send('move', 5);
  send('up', 5);
  assert.equal(ctl.taps, 1);
  send('down', 0);
  send('move', 60);
  send('up', 60);
  pointer.advance(.05);
  const moved = ctl.sim.lane;
  assert.ok(moved > 0 && moved < 16);
  pointer.reset();
  pointer.advance(.05);
  assert.equal(ctl.sim.lane, moved);
  assert.equal(ctl.taps, 1);
});
