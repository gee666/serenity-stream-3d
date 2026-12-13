import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveQuality } from '../src/engine/quality.js';

test('mobile defaults to full-scale rendering with a sharper reflection', t => {
  t.mock.getter(globalThis, 'navigator', () => ({ userAgent: 'Android Mobile' }));
  const preset = resolveQuality();
  assert.equal(preset.mobile, true);
  assert.equal(preset.tier, 'medium');
  assert.equal(preset.renderScale, 1);
  assert.equal(preset.pixelRatio, 1.5);
  assert.equal(preset.reflectionScale, .6);
  assert.equal(preset.bloom, false);
  assert.equal(resolveQuality('low').tier, 'low');
  assert.equal(resolveQuality('high').tier, 'high');
});

test('mobile overrides do not mutate desktop quality tiers', () => {
  assert.equal(resolveQuality().tier, 'high');
  assert.equal(resolveQuality('medium').bloom, true);
  assert.equal(resolveQuality('low').renderScale, .8);
});
