import { chineseNumber } from "../screens.mjs";
import { OASIS_ENCOUNTER } from "./oasis.mjs";
import { MIST_LAKE_ENCOUNTER } from "./mist-lake.mjs";
import { OLD_DAM_ENCOUNTER } from "./old-dam.mjs";
import { ARSENAL_AVENUE_ENCOUNTER } from "./arsenal-avenue.mjs";
import { OUTER_WALL_ENCOUNTER } from "./outer-wall.mjs";
import { RAIL_YARD_ENCOUNTER } from "./rail-yard.mjs";
import { BEACHHEAD_ENCOUNTER } from "./beachhead.mjs";
import { REARGUARD_ENCOUNTER } from "./rearguard.mjs";
import { RING_LINE_ENCOUNTER } from "./ring-line.mjs";
import { SALT_LAKE_ENCOUNTER } from "./salt-lake.mjs";
import { SOUTH_GATE_ENCOUNTER } from "./south-gate.mjs";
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
import { TWIN_GORGE_ENCOUNTER } from "./twin-gorge.mjs";
import { THREE_WAYS_ENCOUNTER } from "./three-ways.mjs";
import { TWIN_BEACONS_ENCOUNTER } from "./twin-beacons.mjs";
import { TWIN_TOWERS_ENCOUNTER } from "./twin-towers.mjs";

export function numberStages(entries) {
  return Object.freeze(entries.map((entry, index) => Object.freeze({ ...entry, number: index + 1, title: `第${chineseNumber(index + 1)}关 · ${entry.name}` })));
}

export const ARENA_REGISTRY = numberStages([
  { stage: STAGE_01_ENCOUNTER, name: "集市广场", chapter: "old-town", hour: "sunrise", theme: 1, track: 1 },
  { stage: STAGE_02_ENCOUNTER, name: "老城弯街", chapter: "old-town", hour: "sun", theme: 2, track: 2 },
  { stage: SOUTH_GATE_ENCOUNTER, name: "南门货场", chapter: "old-town", hour: "sunrise", theme: 1, track: 1 },
  { stage: TWIN_TOWERS_ENCOUNTER, name: "双塔大街", chapter: "old-town", hour: "sun", theme: 2, track: 2 },
  { stage: RING_LINE_ENCOUNTER, name: "环城铁路", chapter: "old-town", hour: "sunset", theme: 4, track: 1 },
  { stage: STAGE_03_ENCOUNTER, name: "碉堡弧线", chapter: "desert", hour: "sun", theme: 3, track: 3 },
  { stage: SALT_LAKE_ENCOUNTER, name: "白盐湖", chapter: "desert", hour: "sun", theme: 3, track: 4 },
  { stage: OASIS_ENCOUNTER, name: "绿洲营地", chapter: "desert", hour: "sunset", theme: 4, track: 3 },
  { stage: TWIN_GORGE_ENCOUNTER, name: "双峡", chapter: "desert", hour: "sun", theme: 3, track: 4 },
  { stage: STAGE_04_ENCOUNTER, name: "运河大桥", chapter: "desert", hour: "sunset", theme: 4, track: 3 },
  { stage: STAGE_05_ENCOUNTER, name: "河畔星堡", chapter: "river", hour: "sunset", theme: 5, track: 5 },
  { stage: STAGE_06_ENCOUNTER, name: "暮色林地", chapter: "river", hour: "moon", theme: 6, track: 6 },
  { stage: OLD_DAM_ENCOUNTER, name: "老水坝", chapter: "river", hour: "sunset", theme: 5, track: 5 },
  { stage: THREE_WAYS_ENCOUNTER, name: "林中三路", chapter: "river", hour: "moon", theme: 6, track: 6 },
  { stage: MIST_LAKE_ENCOUNTER, name: "雾湖", chapter: "river", hour: "moon", theme: 6, track: 5 },
  { stage: STAGE_08_ENCOUNTER, name: "铸造厂", chapter: "citadel", hour: "moon", theme: 8, track: 7 },
  { stage: RAIL_YARD_ENCOUNTER, name: "编组站", chapter: "citadel", hour: "moon", theme: 8, track: 8 },
  { stage: OUTER_WALL_ENCOUNTER, name: "外城墙", chapter: "citadel", hour: "cloud", theme: 7, track: 7 },
  { stage: ARSENAL_AVENUE_ENCOUNTER, name: "兵工厂大道", chapter: "citadel", hour: "cloud", theme: 7, track: 8 },
  { stage: STAGE_07_ENCOUNTER, name: "钢铁城门", chapter: "citadel", hour: "cloud", theme: 7, track: 7 },
  { stage: STAGE_09_ENCOUNTER, name: "月下港湾", chapter: "siege", hour: "moon", theme: 9, track: 10 },
  { stage: BEACHHEAD_ENCOUNTER, name: "滩头", chapter: "siege", hour: "moon", theme: 9, track: 9 },
  { stage: REARGUARD_ENCOUNTER, name: "断后", chapter: "siege", hour: "flame", theme: 10, track: 10 },
  { stage: TWIN_BEACONS_ENCOUNTER, name: "双烽火", chapter: "siege", hour: "flame", theme: 10, track: 9 },
  { stage: STAGE_10_ENCOUNTER, name: "最后的围城", chapter: "siege", hour: "flame", theme: 10, track: 10 },
]);

export const LEGACY_STAGE_IDS = Object.freeze({
  1: "stage-01",
  2: "stage-02",
  3: "stage-03",
  4: "stage-04",
  5: "stage-05",
  6: "stage-06",
  7: "stage-07",
  8: "stage-08",
  9: "stage-09",
  10: "stage-10",
});

export function registeredStage(key, registry = ARENA_REGISTRY) {
  return registry.find((entry) => String(entry.number) === String(key) || entry.stage.id === key) ?? null;
}

export function nextRegisteredStage(number, registry = ARENA_REGISTRY) {
  const index = registry.findIndex((entry) => entry.number === number);
  return index >= 0 && index + 1 < registry.length ? registry[index + 1] : null;
}
