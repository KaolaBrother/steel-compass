import { CHAPTERS } from "../slice/arenas/chapters.mjs";

export const BATTLE_PIECES = 10;

function piece(name, detail) {
  return Object.freeze({ file: `${name}.mp3`, from: 0, to: null, join: 1, level: 1, enter: 1.2, once: false, ...detail });
}

export const SCORE = Object.freeze({
  title: piece("title", { from: 29.93, to: 97.59, join: 2 }),
  talk: piece("talk", { from: 14.412, to: 78.05, join: 2, enter: 2 }),
  "battle-1": piece("battle-1", { from: 12.685, to: 112.31 }),
  "battle-2": piece("battle-2", { from: 19.883, to: 114.3 }),
  "battle-3": piece("battle-3", { from: 23.517, to: 112.41 }),
  "battle-4": piece("battle-4", { from: 18.771, to: 98.77 }),
  "battle-5": piece("battle-5", { from: 21.485, to: 104.37 }),
  "battle-6": piece("battle-6", { from: 11.891, to: 111.9 }),
  "battle-7": piece("battle-7", { from: 29.575, to: 108.64 }),
  "battle-8": piece("battle-8", { from: 13.88, to: 113.19 }),
  "battle-9": piece("battle-9", { from: 8.9, to: 109.68 }),
  "battle-10": piece("battle-10", { from: 29.916, to: 112.56 }),
  "boss-train": piece("boss-train", { from: 27.215, to: 112.2, enter: 0.8 }),
  "boss-warden": piece("boss-warden", { from: 19.628, to: 104.56, enter: 0.8 }),
  "boss-hive": piece("boss-hive", { from: 13.216, to: 96.66, enter: 0.8 }),
  "boss-marshal": piece("boss-marshal", { from: 15.072, to: 104.63, enter: 0.8 }),
  "boss-crown": piece("boss-crown", { from: 21.669, to: 109.87, enter: 0.8 }),
  victory: piece("victory", { once: true, enter: 0.3 }),
  defeat: piece("defeat", { once: true, enter: 0.3 }),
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
  return ["title", battleCue(track), ...bosses, "victory", "defeat"];
}
