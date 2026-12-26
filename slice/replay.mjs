import { createArenaSlice, normalizeAction, stageRevision, stepArenaSlice } from "./game-slice.mjs";
import { ARENA_STAGES, arenaHash } from "./arena-snapshot.mjs";

export function packActions(actions) {
  const runs = [];
  let last = null;
  for (const raw of actions) {
    const action = normalizeAction(raw);
    const key = JSON.stringify(action);
    if (last !== null && last.key === key) last.run[0] += 1;
    else {
      last = { key, run: [1, action] };
      runs.push(last.run);
    }
  }
  return runs;
}

export function recordArenaRun(stage, { seed = 1, lives, score, loadout, difficulty } = {}, actions) {
  const sim = createArenaSlice(stage, { seed, lives, score, loadout, difficulty });
  for (const action of actions) stepArenaSlice(sim, action);
  return {
    kind: "arena-replay",
    stage: stage.id,
    revision: stageRevision(stage),
    seed,
    ...(sim.state.difficulty ? { difficulty: sim.state.difficulty } : {}),
    lives: lives ?? null,
    score: score ?? null,
    loadout: { ...sim.state.loadout },
    steps: actions.length,
    actions: packActions(actions),
    hash: arenaHash(sim),
    outcome: sim.state.outcome,
  };
}

export function replayArena(record, { stages = ARENA_STAGES } = {}) {
  if (record?.kind !== "arena-replay") throw new Error("not an arena replay");
  const stage = stages.find((s) => s.id === record.stage);
  if (!stage) throw new Error(`unknown arena stage ${record.stage}`);
  if (record.revision !== stageRevision(stage)) throw new Error(`stage ${record.stage} changed since the replay was recorded`);
  const sim = createArenaSlice(stage, { seed: record.seed, difficulty: record.difficulty, lives: record.lives ?? undefined, score: record.score ?? undefined, loadout: record.loadout ?? null });
  const events = [];
  let tick = 0;
  for (const [count, action] of record.actions) {
    for (let k = 0; k < count; k += 1) {
      for (const event of stepArenaSlice(sim, action)) events.push({ tick, ...event });
      tick += 1;
    }
  }
  const hash = arenaHash(sim);
  return { sim, events, ticks: tick, hash, matches: hash === record.hash };
}
