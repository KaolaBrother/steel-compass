import { LABELS, formatDuration } from "../slice/screens.mjs";
import { STAKES } from "../slice/stakes.mjs";

export const ROW_SECONDS = 0.3;
export const STAR_SECONDS = 0.25;

export const ENEMY_LOOKS = Object.freeze({
  basic: Object.freeze({ name: "普通坦克", icon: "enemy-tank", does: "shell" }),
  fast: Object.freeze({ name: "快速坦克", icon: "enemy-fast", does: "speed" }),
  power: Object.freeze({ name: "重炮坦克", icon: "enemy-power", does: "heavy-shell" }),
  armor: Object.freeze({ name: "装甲坦克", icon: "enemy-armor", does: "shield" }),
  mortar: Object.freeze({ name: "迫击炮车", icon: "enemy-mortar", does: "lob" }),
  rail: Object.freeze({ name: "轨道炮车", icon: "enemy-rail", does: "beam" }),
  bulwark: Object.freeze({ name: "盾墙坦克", icon: "enemy-bulwark", does: "front-shield" }),
  sapper: Object.freeze({ name: "工兵坦克", icon: "enemy-sapper", does: "shell" }),
  aegis: Object.freeze({ name: "护盾车", icon: "enemy-aegis", does: "shield" }),
  ram: Object.freeze({ name: "自爆车", icon: "enemy-ram", does: "flame" }),
  mender: Object.freeze({ name: "维修车", icon: "enemy-mender", does: "heart" }),
  hauler: Object.freeze({ name: "运输车", icon: "enemy-hauler", does: "speed" }),
  command: Object.freeze({ name: "指挥车", icon: "enemy-command", does: "rapid-fire" }),
  transport: Object.freeze({ name: "运兵车", icon: "enemy-transport", does: "tank" }),
  "drone-truck": Object.freeze({ name: "无人机车", icon: "enemy-drone-truck", does: "drone" }),
  copter: Object.freeze({ name: "武装直升机", icon: "enemy-copter", does: "rapid-fire" }),
  truck: Object.freeze({ name: "卡车", icon: "enemy-truck", does: "speed" }),
  boss: Object.freeze({ name: "首领", icon: "enemy-boss", does: "crown" }),
  guard: Object.freeze({ name: "桥头守卫", icon: "enemy-boss", does: "rapid-fire" }),
  marshal: Object.freeze({ name: "导弹元帅", icon: "enemy-boss", does: "missile" }),
  crown: Object.freeze({ name: "城堡王冠", icon: "enemy-boss", does: "flame" }),
  warden: Object.freeze({ name: "桥头守卫", icon: "enemy-boss", does: "heavy-shell" }),
  train: Object.freeze({ name: "装甲列车", icon: "enemy-train", does: "speed" }),
  "gun-car": Object.freeze({ name: "炮塔车厢", icon: "enemy-train", does: "heavy-shell" }),
  "troop-car": Object.freeze({ name: "运兵车厢", icon: "enemy-train", does: "shell" }),
  hive: Object.freeze({ name: "蜂巢", icon: "enemy-boss", does: "drone" }),
  wasp: Object.freeze({ name: "自爆无人机", icon: "drone", does: "speed" }),
});

const BONUS_ROWS = Object.freeze([
  Object.freeze({ key: "noDeath", icon: "heart", label: LABELS.bonusNoDeath, value: STAKES.noDeathBonus }),
  Object.freeze({ key: "underPar", icon: "clock", label: LABELS.bonusUnderPar, value: STAKES.parBonus }),
]);

export function resultsModel({ stats, tally, score, newBestScore = false, newBestTime = false }) {
  const kills = Object.keys(STAKES.score)
    .filter((kind) => tally.kills[kind] > 0)
    .map((kind) => ({
      key: kind,
      icon: ENEMY_LOOKS[kind].icon,
      label: ENEMY_LOOKS[kind].name,
      count: tally.kills[kind],
      value: tally.kills[kind] * STAKES.score[kind],
    }));
  const aces = tally.aces > 0 ? [{ key: "aces", icon: "crown", label: LABELS.aces, count: tally.aces, value: tally.aceBonus }] : [];
  const chain = {
    key: "chain",
    icon: "rapid-fire",
    label: `${LABELS.bestChain} ×${tally.bestChain}`,
    count: null,
    value: tally.chainBonus,
  };
  const bonuses = BONUS_ROWS
    .filter((row) => stats.bonuses[row.key])
    .map((row) => ({ ...row, count: null }));
  return {
    rows: [...kills, ...aces, chain, ...bonuses],
    total: stats.stageScore,
    runScore: score,
    stars: stats.stars,
    time: formatDuration(stats.timeSeconds),
    newBestScore,
    newBestTime,
  };
}

export function tallyDuration(model) {
  return (model.rows.length + 1) * ROW_SECONDS + model.stars * STAR_SECONDS;
}

export function tallyFrame(model, elapsed) {
  const done = elapsed >= tallyDuration(model);
  const progress = (index) => (done ? 1 : Math.max(0, Math.min(1, elapsed / ROW_SECONDS - index)));
  const starClock = elapsed - (model.rows.length + 1) * ROW_SECONDS;
  return {
    rows: model.rows.map((row, index) => ({
      shown: done || elapsed >= index * ROW_SECONDS,
      count: row.count === null ? null : Math.round(row.count * progress(index)),
      value: Math.round(row.value * progress(index)),
    })),
    total: Math.round(model.total * progress(model.rows.length)),
    stars: done ? model.stars : Math.max(0, Math.min(model.stars, Math.floor(starClock / STAR_SECONDS) + 1)),
    done,
  };
}

