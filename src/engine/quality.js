// Quality tiers. OWNED BY THE LEAD. Modules read `ctx.quality` (live object,
// same reference for the whole session; a tier change reloads the page).

const TIERS = {
  low: {
    tier: 'low', level: 0, pixelRatio: 1, renderScale: 0.8, shadowSize: 1024, shadowRange: 38,
    reflectionScale: 0.33, reflection: true, waterSegments: 96, rippleSize: 256, bloom: false, msaa: 0, smaa: true,
    envRefresh: 3, density: 0.45, drawDistance: 260, caustics: false, waterShadows: false,
  },
  medium: {
    tier: 'medium', level: 1, pixelRatio: 1.25, renderScale: 1, shadowSize: 2048, shadowRange: 46,
    reflectionScale: 0.5, reflection: true, waterSegments: 160, rippleSize: 384, bloom: true, msaa: 0, smaa: true,
    envRefresh: 1.5, density: 0.7, drawDistance: 340, caustics: true, waterShadows: true,
  },
  high: {
    tier: 'high', level: 2, pixelRatio: 1.5, renderScale: 1, shadowSize: 2048, shadowRange: 52,
    reflectionScale: 0.6, reflection: true, waterSegments: 224, rippleSize: 512, bloom: true, msaa: 4, smaa: true,
    envRefresh: 1, density: 1, drawDistance: 420, caustics: true, waterShadows: true,
  },
  ultra: {
    tier: 'ultra', level: 3, pixelRatio: 2, renderScale: 1, shadowSize: 4096, shadowRange: 60,
    reflectionScale: 0.8, reflection: true, waterSegments: 288, rippleSize: 768, bloom: true, msaa: 4, smaa: true,
    envRefresh: 0.6, density: 1.3, drawDistance: 520, caustics: true, waterShadows: true,
  },
};

export const QUALITY_TIERS = Object.keys(TIERS);

/**
 * Fields modules may use:
 *  tier ('low'|'medium'|'high'|'ultra'), level (0..3),
 *  density      multiplier for instance counts (grass, flowers, particles),
 *  drawDistance metres ahead of the boat that world content should exist,
 *  shadowRange  half-size of the shadow box in metres (no shadows beyond it).
 */
export function resolveQuality(name) {
  const mobile = typeof navigator !== 'undefined' &&
    (/Android|iPhone|iPad|Mobile/i.test(navigator.userAgent) || (navigator.maxTouchPoints > 1 && Math.min(screen.width, screen.height) < 820));
  const pick = TIERS[name] ?? (mobile ? TIERS.medium : TIERS.high);
  // Keep the phone's geometry budget modest, but spend more pixels on
  // the scene and its reflection. Low remains an explicit battery saver.
  if (mobile && pick === TIERS.low) {
    return { ...pick, mobile, renderScale: 1, reflectionScale: .45 };
  }
  if (mobile && pick === TIERS.medium) {
    return { ...pick, mobile, pixelRatio: 1.5, reflectionScale: .6, bloom: false };
  }
  return { ...pick, mobile };
}
