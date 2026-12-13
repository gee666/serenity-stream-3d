import test from 'node:test';
import assert from 'node:assert/strict';
import { PerspectiveCamera } from 'three';
import { createCameraRig } from '../src/engine/cameraRig.js';
import { settings } from '../src/ui/settings.js';

test('mobile starts behind the boat, then cycles overhead before the other views', () => {
  const rig = createCameraRig({ camera: new PerspectiveCamera(), mobile: true });
  assert.equal(rig.mode, 'chase');
  for (const mode of ['top', 'first', 'bow', 'cinematic', 'chase']) {
    rig.next();
    assert.equal(rig.mode, mode);
  }
});

test('desktop keeps its original numbered camera shortcuts', () => {
  const rig = createCameraRig({ camera: new PerspectiveCamera() });
  assert.deepEqual(rig.modes, ['first', 'chase', 'cinematic', 'top', 'bow']);
});

test('phone starting view is independent of the last desktop view', t => {
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  const store = new Map([['ss3d.camera', 'bow']]);
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
    getItem: key => store.get(key), setItem: (key, value) => store.set(key, value),
  } });
  t.after(() => {
    settings.reset();
    if (previous) Object.defineProperty(globalThis, 'localStorage', previous);
    else delete globalThis.localStorage;
  });
  assert.equal(settings.startingView(true), 'chase');
  settings.setStartingView(true, 'top');
  assert.equal(settings.startingView(true), 'top');
  assert.equal(settings.startingView(false), 'bow');
});
