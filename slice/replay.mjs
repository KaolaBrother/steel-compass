import { readFile } from "node:fs/promises";
import { createArenaSlice, normalizeAction, stageRevision, stepArenaSlice } from "./arena-slice.mjs";
import { ARENA_STAGES, arenaHash } from "./arena-snapshot.mjs";
import { createSlice, stepSlice } from "./game-slice.mjs";

const EPSILON = 1e-12;

export function replay(slice, script, fps) {
  const frame = 1 / fps;
  const events = [];
  let time = 0;
  let tick = 0;
  for (const segment of script) {
    const end = time + segment.for;
    const pressed = { spent: false };
    while (end - time > EPSILON) {
      const dt = Math.min(frame, end - time);
      const fire = segment.fire === true && !pressed.spent;
      const fireShot = segment.fireShot && !pressed.spent ? segment.fireShot : null;
      if (fire || fireShot) {
        pressed.spent = true;
      }
      for (const event of stepSlice(slice, { direction: segment.direction ?? null, fire, fireShot }, dt)) {
        events.push({ tick, ...event });
      }
      time += dt;
      tick += 1;
    }
  }
  return { slice, events, ticks: tick, duration: time };
}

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

export function recordArenaRun(stage, { seed = 1, lives, score, loadout } = {}, actions) {
  const sim = createArenaSlice(stage, { seed, lives, score, loadout });
  for (const action of actions) stepArenaSlice(sim, action);
  return {
    kind: "arena-replay",
    stage: stage.id,
    revision: stageRevision(stage),
    seed,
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
  const sim = createArenaSlice(stage, { seed: record.seed, lives: record.lives ?? undefined, score: record.score ?? undefined, loadout: record.loadout ?? null });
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

export async function replayFile(path, fps) {
  const spec = JSON.parse(await readFile(path, "utf8"));
  return replay(createSlice(spec.slice), spec.script, fps);
}

if (process.argv[1] && import.meta.url === new URL(`file://${process.argv[1]}`).href) {
  const [fixture, fpsArg] = process.argv.slice(2);
  if (!fixture || !fpsArg) {
    console.error("usage: node replay.mjs <fixture.json> <fps>");
    process.exit(2);
  }
  const fps = Number(fpsArg);
  const spec = JSON.parse(await readFile(fixture, "utf8"));
  const result = replay(createSlice(spec.slice), spec.script, fps);
  console.log(JSON.stringify({
    fixture: spec.name ?? fixture,
    fps,
    ticks: result.ticks,
    duration: result.duration,
    player: result.slice.player,
    brick: result.slice.brick,
    shots: result.slice.shots,
    counters: result.slice.counters,
    events: result.events,
  }, null, 2));
}
