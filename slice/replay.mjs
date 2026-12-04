import { readFile } from "node:fs/promises";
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
