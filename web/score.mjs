import { CHAPTERS } from "../slice/arenas/chapters.mjs";

export const BATTLE_PIECES = 10;

function piece(file, detail = {}) {
  return Object.freeze({ file, from: 0, to: null, join: 0.5, level: 1, enter: 1.2, once: false, ...detail });
}

const LOOPS = Object.freeze([[0.03, 18.4], [0.03, 18.1], [0.03, 19.4], [0.03, 18.9], [0.03, null], [0.04, null], [0.03, null], [0.03, null], [0.86, null], [0.03, 19.2]]);

const loop = (number, detail = {}) => piece(`battle-${String(number).padStart(2, "0")}.mp3`, { from: LOOPS[number - 1][0], to: LOOPS[number - 1][1], ...detail });

const battle = Object.fromEntries(LOOPS.map((_, k) => [`battle-${k + 1}`, loop(k + 1)]));

export const SCORE = Object.freeze({
  title: loop(1, { level: 0.6 }),
  talk: loop(6, { level: 0.5, enter: 2 }),
  ...battle,
  "boss-train": loop(8, { enter: 0.8 }),
  "boss-warden": loop(7, { enter: 0.8 }),
  "boss-hive": loop(9, { enter: 0.8 }),
  "boss-marshal": loop(3, { enter: 0.8 }),
  "boss-crown": loop(2, { enter: 0.8 }),
  victory: loop(1, { level: 0.6 }),
  defeat: loop(6, { level: 0.5 }),
});

export function scorePath(file) {
  return `./audio/bgm/${file}`;
}

export function battleCue(track) {
  const value = Number.isFinite(track) ? Math.trunc(track) : 1;
  return `battle-${((((value - 1) % BATTLE_PIECES) + BATTLE_PIECES) % BATTLE_PIECES) + 1}`;
}

export function chapterTracks(chapter) {
  const index = CHAPTERS.findIndex((entry) => entry.id === chapter);
  return index < 0 ? [] : [index * 2 + 1, index * 2 + 2];
}

const SCREEN_CUES = Object.freeze({ intro: "title", chapter: "title", scene: "talk", complete: "victory", over: "defeat" });

export function cueOf({ screen, track, duel = null }) {
  const fixed = SCREEN_CUES[screen];
  if (fixed !== undefined) return fixed;
  if (duel !== null && duel.stage !== "waiting" && duel.stage !== "done") return `boss-${duel.encounter}`;
  return battleCue(track);
}

export function stageCues({ track, stage }) {
  const bosses = stage.phases.flatMap((phase) => (phase.objective?.boss ? [`boss-${phase.objective.boss}`] : []));
  return [battleCue(track), ...bosses, "victory", "defeat"];
}
