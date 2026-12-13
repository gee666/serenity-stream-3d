// Species mixes, stands, understorey and seasonal colour tables for the scatter.

/** Season along the river: 0 spring, 1 summer, 2 autumn (continuous, wraps every 2.7 km). */
export function seasonAt(z) {
  const d = Math.max(0, -z);
  return ((d / 2700) % 1) * 3;
}
/** Species weight multipliers per season [spring, summer, autumn]. */
export const SEASON_MUL = {
  sakura: [1.6, 0.12, 0.08], maple: [0.8, 1, 1.5], ginkgo: [0.6, 0.8, 1.6], willow: [1.1, 1, 0.8],
};
/** Instance colours for the neutral maple leaves per season (linear multipliers). */
export const MAPLE_COL = [
  [[0.22, 0.42, 0.09], [0.27, 0.46, 0.1], [0.4, 0.09, 0.1], [0.2, 0.38, 0.08]],
  [[0.15, 0.36, 0.08], [0.19, 0.42, 0.09], [0.13, 0.32, 0.08], [0.36, 0.08, 0.09]],
  [[0.62, 0.05, 0.035], [0.72, 0.12, 0.04], [0.8, 0.26, 0.05], [0.85, 0.42, 0.07], [0.7, 0.55, 0.1], [0.55, 0.04, 0.05]],
];
export const GINKGO_COL = [
  [[0.22, 0.4, 0.09], [0.26, 0.44, 0.1]],
  [[0.17, 0.36, 0.08], [0.2, 0.4, 0.09]],
  [[0.95, 0.68, 0.12], [0.9, 0.6, 0.08], [1.0, 0.78, 0.2]],
];

export const FLOWER_PAL = {
  iris: [[0.26, 0.08, 0.62], [0.17, 0.14, 0.72], [0.95, 0.95, 1.0], [0.14, 0.03, 0.36], [0.55, 0.4, 0.86], [0.95, 0.72, 0.06]],
  poppy: [[0.9, 0.035, 0.02], [1.0, 0.26, 0.02], [1.0, 0.36, 0.25], [0.95, 0.93, 0.9], [0.95, 0.3, 0.4]],
  daisy: [[1, 1, 1], [1, 0.96, 0.85], [1, 0.74, 0.8], [0.95, 0.95, 0.98]],
  lavender: [[0.34, 0.2, 0.75], [0.45, 0.3, 0.86], [0.6, 0.45, 0.92], [0.84, 0.8, 0.95]],
  buttercup: [[1.0, 0.7, 0.02], [1.0, 0.52, 0.0], [1, 0.88, 0.28]],
  cosmos: [[1.0, 0.38, 0.6], [0.8, 0.07, 0.4], [1, 0.97, 0.98], [1, 0.68, 0.8], [0.7, 0.03, 0.12]],
  azalea: [[0.36, 0.14, 0.12], [0.52, 0.36, 0.29], [0.64, 0.61, 0.49], [0.4, 0.25, 0.19], [0.32, 0.1, 0.08], [0.36, 0.28, 0.31]],
  lily: [[1, 1, 1], [1, 0.55, 0.7], [1, 0.92, 0.6], [0.92, 0.32, 0.52], [1, 0.85, 0.9]],
};
export const MEADOW = ['poppy', 'daisy', 'lavender', 'buttercup', 'cosmos'];
export const REACH_FLOWERS = {
  willow: [0.2, 0.25, 0.15, 0.3, 0.1], sakura: [0.1, 0.35, 0.1, 0.3, 0.15], maple: [0.15, 0.15, 0.2, 0.15, 0.35],
  bamboo: [0.1, 0.3, 0.1, 0.35, 0.15], pine: [0.25, 0.2, 0.3, 0.15, 0.1], mixed: [0.25, 0.2, 0.2, 0.15, 0.2],
};
/** Meadow flower multipliers per season (same order as MEADOW). Autumn is cosmos time. */
export const FLOWER_SEASON = [[0.6, 1.4, 0.4, 1.6, 0.2], [1.4, 0.8, 1.5, 0.7, 0.5], [0.3, 0.5, 0.6, 0.4, 2.6]];

/** Bank stand species per reach: [species, variant, weight]. Bamboo groves are placed separately. */
export const BANK = {
  willow: [['willow', 0, 5], ['willow', 1, 3], ['broad', 1, 1], ['maple', 0, 1], ['sakura', 0, 0.6], ['ginkgo', 0, 0.4]],
  sakura: [['sakura', 0, 5], ['sakura', 1, 3], ['willow', 0, 1], ['pine', 0, 0.6], ['maple', 0, 0.8]],
  maple: [['maple', 0, 4], ['maple', 1, 3], ['ginkgo', 0, 1], ['pine', 0, 1], ['cedar', 0, 0.6], ['willow', 0, 0.5]],
  bamboo: [['willow', 0, 1], ['maple', 0, 1], ['broad', 0, 0.6], ['cedar', 0, 0.8]],
  pine: [['pine', 0, 5], ['pine', 1, 2], ['cedar', 0, 2], ['maple', 1, 1], ['broad', 1, 0.8], ['sakura', 1, 0.6]],
  mixed: [['willow', 0, 2], ['maple', 0, 1.2], ['maple', 1, 1], ['sakura', 0, 1.2], ['pine', 0, 1.5], ['broad', 0, 1.2], ['broad', 1, 1],
    ['ginkgo', 0, 0.8], ['cedar', 0, 0.8]],
};
/** Hillside forest mix per reach. */
export const HILL = {
  willow: [['broad', 0, 3], ['broad', 1, 3], ['cedar', 0, 2], ['pine', 1, 1.5], ['maple', 0, 1]],
  sakura: [['broad', 1, 3], ['sakura', 0, 2], ['cedar', 0, 2], ['pine', 1, 1.5], ['broad', 0, 1]],
  maple: [['maple', 0, 2.5], ['maple', 1, 2.5], ['broad', 0, 1.5], ['ginkgo', 0, 1], ['cedar', 0, 1.5], ['pine', 1, 1]],
  bamboo: [['bamboo', 0, 3], ['broad', 1, 2], ['cedar', 0, 2], ['pine', 1, 1]],
  pine: [['pine', 1, 4], ['cedar', 0, 3], ['pine', 0, 1], ['broad', 0, 1.5], ['maple', 1, 0.5]],
  mixed: [['broad', 0, 2.5], ['broad', 1, 2], ['cedar', 0, 2.5], ['pine', 1, 2], ['maple', 0, 0.8], ['maple', 1, 0.8], ['ginkgo', 0, 0.6], ['sakura', 0, 0.5]],
};
/** Stand shape per species: members, shore distance range, radius, mixed variants, scale. */
export const STAND = {
  willow: { n: [1, 3], s: [1.3, 3.2], r: 5, mix: true },
  sakura: { n: [2, 5], s: [2, 8], r: 6 },
  maple: { n: [2, 4], s: [1.8, 8], r: 5, mix: true },
  pine: { n: [1, 3], s: [1.6, 6], r: 5 },
  cedar: { n: [3, 6], s: [5, 10], r: 6, scale: 0.9 },
  broad: { n: [1, 2], s: [4, 10], r: 5 },
  ginkgo: { n: [1, 2], s: [3, 9], r: 4 },
  bamboo: { n: [4, 8], s: [3, 9], r: 7 },
};
/** Understorey per stand species: [plant key, count, patch radius fraction]. */
export const UNDER = {
  maple: [['moss', 5, 1], ['fern', 4, 0.8], ['hosta', 4, 0.6], ['log', 0.4, 0.8]],
  cedar: [['fern', 7, 1], ['moss', 5, 1], ['log', 0.5, 1]],
  pine: [['azalea', 1.2, 0.8], ['fern', 2, 1], ['moss', 3, 1]],
  sakura: [['azalea', 2.5, 1], ['shrub', 0.8, 1]],
  willow: [['iris', 6, 0.6], ['hosta', 2, 0.6]],
  broad: [['fern', 4, 1], ['shrub', 1.5, 1], ['hosta', 2, 0.6], ['log', 0.3, 1]],
  ginkgo: [['moss', 3, 1], ['hosta', 2, 0.7]],
  bamboo: [['fern', 5, 1], ['moss', 3, 1]],
};
