import { Rng } from './rng.js';

// Wide, gentle openings: blossom banks, pines, willows, autumn maples,
// bamboo and mixed woodland. These shift the landscape, never the score.
const ENDLESS_REACHES = [0, 14600, 23800, 34800, 52400, 155800];
const ENDLESS_PHASES = [0, 1, 2, 3, 3.8]; // dawn to lantern-lit night

// Draw without replacement. At a refill, exclude the last pick once.
function shuffledStarts(values, rng) {
  let bag = [], last;
  return () => {
    if (!bag.length) bag = values.slice();
    const previous = bag.indexOf(last);
    let i = rng.nextInt(bag.length - (previous < 0 ? 0 : 1));
    if (previous >= 0 && i >= previous) i++;
    [last] = bag.splice(i, 1);
    return last;
  };
}

export function createEndlessStarts(rng = new Rng()) {
  const nextReach = shuffledStarts(ENDLESS_REACHES, rng);
  const nextPhase = shuffledStarts(ENDLESS_PHASES, rng);
  return () => ({ dOffset: nextReach(), phaseStart: nextPhase() });
}
