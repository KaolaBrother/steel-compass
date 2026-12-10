import { STAGE_01_ENCOUNTER } from "./stage-01.mjs";
import { STAGE_02_ENCOUNTER } from "./stage-02.mjs";
import { STAGE_03_ENCOUNTER } from "./stage-03.mjs";
import { STAGE_04_ENCOUNTER } from "./stage-04.mjs";
import { STAGE_05_ENCOUNTER } from "./stage-05.mjs";
import { STAGE_06_ENCOUNTER } from "./stage-06.mjs";
import { STAGE_07_ENCOUNTER } from "./stage-07.mjs";
import { STAGE_08_ENCOUNTER } from "./stage-08.mjs";
import { STAGE_09_ENCOUNTER } from "./stage-09.mjs";
import { STAGE_10_ENCOUNTER } from "./stage-10.mjs";

export const ARENA_REGISTRY = Object.freeze([
  Object.freeze({ number: 1, stage: STAGE_01_ENCOUNTER, title: "第一关 · 集市广场", hour: "sunrise" }),
  Object.freeze({ number: 2, stage: STAGE_02_ENCOUNTER, title: "第二关 · 老城弯街", hour: "sunrise" }),
  Object.freeze({ number: 3, stage: STAGE_03_ENCOUNTER, title: "第三关 · 碉堡弧线", hour: "sun" }),
  Object.freeze({ number: 4, stage: STAGE_04_ENCOUNTER, title: "第四关 · 运河大桥", hour: "sunset" }),
  Object.freeze({ number: 5, stage: STAGE_05_ENCOUNTER, title: "第五关 · 河畔星堡", hour: "sunset" }),
  Object.freeze({ number: 6, stage: STAGE_06_ENCOUNTER, title: "第六关 · 暮色林地", hour: "moon" }),
  Object.freeze({ number: 7, stage: STAGE_07_ENCOUNTER, title: "第七关 · 钢铁城门", hour: "cloud" }),
  Object.freeze({ number: 8, stage: STAGE_08_ENCOUNTER, title: "第八关 · 铸造厂", hour: "moon" }),
  Object.freeze({ number: 9, stage: STAGE_09_ENCOUNTER, title: "第九关 · 月下港湾", hour: "moon" }),
  Object.freeze({ number: 10, stage: STAGE_10_ENCOUNTER, title: "第十关 · 最后的围城", hour: "flame" }),
]);

export function registeredStage(key, registry = ARENA_REGISTRY) {
  return registry.find((entry) => String(entry.number) === String(key) || entry.stage.id === key) ?? null;
}

export function nextRegisteredStage(number, registry = ARENA_REGISTRY) {
  const index = registry.findIndex((entry) => entry.number === number);
  return index >= 0 && index + 1 < registry.length ? registry[index + 1] : null;
}
