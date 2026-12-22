import { chineseNumber } from "../screens.mjs";
import { ARENA_REGISTRY } from "./registry.mjs";

export const CHAPTERS = Object.freeze([
  { id: "old-town", name: "老城", line: "五座灯塔一夜全灭。先守住老城的信标。" },
  { id: "desert", name: "大漠", line: "敌人的碉堡挡着去路。穿过沙漠，拿下大桥。" },
  { id: "river", name: "雾河", line: "河上起雾，林子里有炮口。看清楚再往前走。" },
  { id: "citadel", name: "铁城", line: "敌人的坦克都从这里造出来。打进铁城去。" },
  { id: "siege", name: "围城", line: "最后一夜。守住烽火，等到天亮。" },
].map((chapter, index) => {
  const label = `第${chineseNumber(index + 1)}章`;
  return Object.freeze({ ...chapter, label, title: `${label} · ${chapter.name}` });
}));

export function chapterOf(entry) {
  return CHAPTERS.find((chapter) => chapter.id === entry.chapter) ?? null;
}

export function chapterGroups(registry = ARENA_REGISTRY) {
  return CHAPTERS.map((chapter) => ({ ...chapter, entries: registry.filter((entry) => entry.chapter === chapter.id) })).filter((chapter) => chapter.entries.length > 0);
}

export function opensChapter(entry, registry = ARENA_REGISTRY) {
  return registry.find((other) => other.chapter === entry.chapter)?.stage.id === entry.stage.id;
}
