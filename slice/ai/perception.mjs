import { lineOfSight } from "../nav.mjs";
import { FIRE, PERCEPTION } from "../tuning.mjs";
import { smokeCuts, stormCuts } from "../weather.mjs";

const EPS = 1e-9;

export function createPerception() {
  return { sees: false, sightAt: -Infinity, delay: 0, lastX: 0, lastY: 0, lastAt: -Infinity, known: false };
}

export function canSee(planner, self, target) {
  if (!target || !(target.sp > 0)) return false;
  const dx = target.x - self.x;
  const dy = target.y - self.y;
  if (dx * dx + dy * dy > FIRE.range * FIRE.range) return false;
  if (stormCuts(planner.storm, self.x, self.y, target.x, target.y)) return false;
  if (smokeCuts(planner.smoke, self.x, self.y, target.x, target.y)) return false;
  return lineOfSight(planner, self.x, self.y, self.tier, target.x, target.y, target.tier);
}

export function perceive(p, planner, self, target, time, rng) {
  const sees = canSee(planner, self, target);
  if (sees) {
    if (!p.sees) {
      const [lo, hi] = FIRE.sightDelay;
      p.sightAt = time;
      p.delay = lo + (hi - lo) * rng();
    }
    p.lastX = target.x;
    p.lastY = target.y;
    p.lastAt = time;
  }
  p.sees = sees;
  p.known = time - p.lastAt <= PERCEPTION.memory + EPS;
  return sees;
}

export function sightReady(p, time) {
  return p.sees && time - p.sightAt >= p.delay - EPS;
}
