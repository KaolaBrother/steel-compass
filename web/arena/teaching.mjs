import { pointInShape } from "../../slice/geom.mjs";
import { currentAt } from "../../slice/kinematics.mjs";
import { inStorm } from "../../slice/weather.mjs";
import { iconPath } from "../icons.mjs";
import { isBase } from "./sides.mjs";

function svg(body) {
  return `<svg width="26" height="26" viewBox="0 0 24 24" fill="currentColor" focusable="false" aria-hidden="true">${body}</svg>`;
}

function iconBody(name) {
  return `<path d="${iconPath(name)}"/>`;
}

const PICTURES = Object.freeze({
  move: () => svg(iconBody("dpad")),
  fire: () => svg(iconBody("shell")),
  steel: () => svg(
    `<g transform="rotate(35 12 12)">${iconBody("shell")}</g>` +
    `<g transform="rotate(-35 12 12)" opacity="0.55">${iconBody("shell")}</g>`,
  ),
  base: () => svg(iconBody("arrow")),
  pickup: () => svg(`<g transform="rotate(90 12 12)">${iconBody("arrow")}</g>`),
  mortar: () => svg(
    `<path d="M4 9 A9 9 0 0 1 20 9" fill="none" stroke="currentColor" stroke-width="2"/>` +
    `<circle cx="12" cy="15.5" r="4.6" fill="none" stroke="currentColor" stroke-width="2"/>` +
    `<path d="M16.6 3.2 L22 8.4 L15.4 9 Z"/>`,
  ),
  rail: () => svg(
    `<path d="M2.5 20 H21.5" fill="none" stroke="currentColor" stroke-width="2"/>` +
    `<path d="M4.5 13 h7 v-3 l5 4 -5 4 v-3 h-7 Z"/>`,
  ),
  bulwark: () => svg(
    `<g transform="translate(0.4 2.4) scale(0.62)">${iconBody("shield")}</g>` +
    `<path d="M14.5 19 C19 17 20.6 12.4 19.4 6.2" fill="none" stroke="currentColor" stroke-width="2"/>` +
    `<path d="M16 4.4 L21 3.6 L19.8 8.6 Z"/>`,
  ),
  ability: () => svg(
    `<path d="M9 21 V11.2 a2.8 2.8 0 0 1 5.6 0 V16 h2.6 a2.4 2.4 0 0 1 2.4 2.4 V21 Z"/>` +
    `<path d="M12 2 v3.4 M6.6 4.2 L8.4 6.8 M17.4 4.2 L15.6 6.8" fill="none" stroke="currentColor" stroke-width="1.8"/>`,
  ),
  weak: () => svg(
    `<path d="M3 2.5 h3.4 v9.6 H3 Z M3 14.4 h3.4 v3.4 H3 Z"/>` +
    `<g transform="translate(9 5.6) scale(0.6)">${iconBody("shell")}</g>`,
  ),
  companion: () => svg(
    `<g transform="translate(-1.6 3) scale(0.72)">${iconBody("tank")}</g>` +
    `<path d="M15.4 3 h1.8 v17 h-1.8 Z M17.2 3.6 L23 6.4 L17.2 9.4 Z"/>`,
  ),
  "unit-basic": () => svg(iconBody("enemy-tank")),
  "unit-fast": () => svg(iconBody("enemy-fast")),
  "unit-power": () => svg(iconBody("enemy-power")),
  "unit-mortar": () => svg(iconBody("enemy-mortar")),
  "unit-rail": () => svg(iconBody("enemy-rail")),
  "unit-armor": () => svg(iconBody("enemy-armor")),
  "unit-bulwark": () => svg(iconBody("enemy-bulwark")),
  "unit-sapper": () => svg(
    `<g opacity="0.85">${iconBody("enemy-tank")}</g>` +
    `<path d="M18.6 1.4 l1.1 2.3 2.3 1.1 -2.3 1.1 -1.1 2.3 -1.1 -2.3 -2.3 -1.1 2.3 -1.1 Z"/>`,
  ),
  "unit-aegis": () => svg(iconBody("enemy-aegis")),
  "unit-ram": () => svg(iconBody("enemy-ram")),
  "unit-mender": () => svg(iconBody("enemy-mender")),
  "unit-hauler": () => svg(iconBody("enemy-hauler")),
  "unit-command": () => svg(iconBody("enemy-command")),
  "unit-transport": () => svg(iconBody("enemy-transport")),
  "unit-truck": () => svg(iconBody("enemy-truck")),
  "unit-drone-truck": () => svg(iconBody("enemy-drone-truck")),
  "unit-copter": () => svg(iconBody("enemy-copter")),
  "mission-rescue": () => svg(
    `<ellipse cx="12" cy="17.4" rx="10" ry="4.6" fill="none" stroke="currentColor" stroke-width="1.8" stroke-dasharray="4.4 2.6"/>` +
    `<g transform="translate(5.4 2.4) scale(0.55)">${iconBody("tank")}</g>`,
  ),
  "mission-road": () => svg(
    `<path d="M2 20 L8 4 M22 20 L16 4" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>` +
    `<path d="M8.6 18.6 L12 14.8 L15.4 18.6 M9.4 12.6 L12 9.6 L14.6 12.6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>`,
  ),
  ace: () => svg(iconBody("crown")),
  "boss-hive": () => svg(iconBody("drone")),
  wasp: () => svg(iconBody("drone")),
  "boss-hive-shore": () => svg(
    `<path d="M2.5 19 q3 -2.4 6 0 t6 0" fill="none" stroke="currentColor" stroke-width="1.8"/>` +
    `<path d="M4 14.5 h11 l2.4 -4 h-15 Z"/>` +
    `<path d="M15 20.5 L21.5 15.5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>` +
    `<path d="M22 8.6 L17.6 9.6 L20.6 13 Z"/>`,
  ),
  "lane-outpost": () => svg(
    `<ellipse cx="11" cy="18.6" rx="8.6" ry="3.4" fill="none" stroke="currentColor" stroke-width="1.8"/>` +
    `<path d="M10 18.6 V3" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>` +
    `<path d="M11 3 L20.4 6.4 L11 9.8 Z"/>`,
  ),
  "lane-shield": () => svg(
    `<path d="M7.5 20.5 v-5.6 h9 v5.6 Z"/>` +
    `<path d="M2.6 20.5 a9.4 9.4 0 0 1 18.8 0" fill="none" stroke="currentColor" stroke-width="2"/>` +
    `<path d="M12 7.6 V3 M6 10 L3.2 6.6 M18 10 l2.8 -3.4" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/>`,
  ),
  "toy-masonry": () => svg(
    `<rect x="3" y="3.5" width="18" height="17" fill="none" stroke="currentColor" stroke-width="1.7"/>` +
    `<path d="M3 8.7 h18 M3 14 h18 M3 19.3 h18 M10.5 3.5 v5.2 M15 8.7 v5.3 M10.5 14 v5.3" fill="none" stroke="currentColor" stroke-width="1.3"/>`,
  ),
  "toy-barrel": () => svg(
    `<path d="M7 3 h10 v18 H7 Z" fill="none" stroke="currentColor" stroke-width="1.7"/>` +
    `<path d="M7 7.2 h10 M7 16.8 h10" fill="none" stroke="currentColor" stroke-width="1.3"/>` +
    `<circle cx="12" cy="12" r="2.1"/>`,
  ),
  "toy-ammo": () => svg(
    `<path d="M4.5 10.5 h15 v9.5 h-15 Z M4.5 10.5 L8 6 h8 l3.5 4.5" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/>` +
    `<path d="M9 6 V3.6 M12 6 V2.8 M15 6 V3.6" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/>`,
  ),
  "toy-topple": () => svg(
    `<rect x="9" y="2.5" width="6.5" height="13" rx="1" transform="rotate(15 12.2 12)" fill="none" stroke="currentColor" stroke-width="1.8"/>` +
    `<path d="M5.5 20.5 h13 M12 15 v4.2 M10 18.2 l2 2.4 2 -2.4" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>`,
  ),
  "toy-gate": () => svg(
    `<path d="M4.5 4 v16 M19.5 4 v16 M4.5 8.5 h15 M4.5 15.5 h15" fill="none" stroke="currentColor" stroke-width="1.8"/>` +
    `<circle cx="17" cy="18.8" r="2.7" fill="none" stroke="currentColor" stroke-width="1.6"/>`,
  ),
  "toy-sluice": () => svg(
    `<circle cx="7.5" cy="12" r="5.2" fill="none" stroke="currentColor" stroke-width="1.8"/>` +
    `<path d="M7.5 7.2 v9.6 M3.3 12 h8.4" fill="none" stroke="currentColor" stroke-width="1.3"/>` +
    `<path d="M14.5 8.5 h5.5 v8 h-5.5 Z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/>`,
  ),
  "toy-bridge": () => svg(
    `<path d="M3 17.5 Q12 5.5 21 17.5" fill="none" stroke="currentColor" stroke-width="2.1"/>` +
    `<path d="M3 17.5 v3.5 M21 17.5 v3.5" fill="none" stroke="currentColor" stroke-width="1.8"/>` +
    `<path d="M7.5 14.6 v3 M12 11.9 v5.4 M16.5 14.6 v3" fill="none" stroke="currentColor" stroke-width="1.3"/>`,
  ),
  "toy-gun": () => svg(
    `<path d="M6 20.5 h12 l-1.6 -5.5 h-8.8 Z" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/>` +
    `<path d="M12 15 V8 M12 8 L18.6 5.2" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/>` +
    `<circle cx="12" cy="15" r="2.3"/>`,
  ),
  "support-turret": () => svg(iconBody("turret")),
  "mech-awning": () => svg(
    `<path d="M4 5.5 Q12 0.5 20 5.5 L20 8.5 L4 8.5 Z" fill="currentColor"/>` +
    `<path d="M5.5 8.5 V20 M9 8.5 V20 M12 8.5 V20 M15 8.5 V20 M18.5 8.5 V20" fill="none" stroke="currentColor" stroke-width="1.5" opacity="0.6"/>` +
    `<path d="M4 8.5 h16" fill="none" stroke="currentColor" stroke-width="1.6"/>`,
  ),
  "mech-sandstorm": () => svg(
    `<path d="M3 8 h8.5 a3 3 0 1 0 -3 -3" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/>` +
    `<path d="M4 13.5 h12.5 a3.4 3.4 0 1 1 -3.4 3.4" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" opacity="0.75"/>` +
    `<path d="M4 19 h6" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" opacity="0.5"/>`,
  ),
  "mech-pipeline": () => svg(
    `<path d="M12 1.6 C14.2 5.8 16.6 7.8 16.6 11.2 a4.6 4.6 0 0 1 -9.2 0 C7.4 7.8 10 5.8 12 1.6 Z" fill="currentColor"/>` +
    `<path d="M3 14 h18 v5 H3 Z" fill="none" stroke="currentColor" stroke-width="1.9"/>` +
    `<path d="M7 14 v5 M12 14 v5 M17 14 v5" fill="none" stroke="currentColor" stroke-width="1.2"/>`,
  ),
  "mech-current": () => svg(
    `<path d="M3 8 q4.5 -3.2 9 0 t9 0" fill="none" stroke="currentColor" stroke-width="1.9"/>` +
    `<path d="M3 14 q4.5 -3.2 9 0 t9 0" fill="none" stroke="currentColor" stroke-width="1.9" opacity="0.7"/>` +
    `<path d="M14.5 3.6 L19.5 8 L14.5 12.4" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/>`,
  ),
  "mech-conceal": () => svg(
    `<circle cx="12" cy="9" r="6.2" fill="currentColor"/>` +
    `<path d="M12 15.2 V21 M12 18.2 l-4.2 -2.4 M12 20.4 l4.2 -2.6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>`,
  ),
  "mech-turntable": () => svg(
    `<path d="M12 3.6 a8.4 8.4 0 1 1 -8.2 6.4" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"/>` +
    `<path d="M3.4 8.8 L4 13.4 L8 9.9 Z" fill="currentColor"/>` +
    `<circle cx="12" cy="12" r="2.6" fill="currentColor"/>`,
  ),
  "mech-crucible": () => svg(
    `<path d="M6.5 9 L10 20.5 h4 L17.5 9" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linejoin="round"/>` +
    `<path d="M10.6 12.8 h2.8 M10.9 20.5 v2.2 M13.1 20.5 v2.2" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/>` +
    `<path d="M12 3.4 v3.4" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>`,
  ),
  "mech-tide": () => svg(
    `<path d="M3 9 q3 -3.6 6 0 t6 0 t6 0" fill="none" stroke="currentColor" stroke-width="1.9"/>` +
    `<path d="M3 15 q3 -3.6 6 0 t6 0 t6 0" fill="none" stroke="currentColor" stroke-width="1.9" opacity="0.65"/>` +
    `<path d="M17.6 2.6 a5.6 5.6 0 1 0 3.6 10 A7.2 7.2 0 0 1 17.6 2.6 Z" fill="currentColor" opacity="0.9"/>`,
  ),
  "mech-freight": () => svg(
    `<rect x="4" y="4.5" width="16" height="10" rx="2" fill="none" stroke="currentColor" stroke-width="1.9"/>` +
    `<path d="M4 10 H20" fill="none" stroke="currentColor" stroke-width="1.6"/>` +
    `<circle cx="8" cy="12.3" r="1.1" fill="currentColor"/><circle cx="16" cy="12.3" r="1.1" fill="currentColor"/>` +
    `<path d="M7.6 15 L4.6 21 M16.4 15 L19.4 21 M6.4 18.4 H17.6" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>`,
  ),
  "mech-collapse": () => svg(
    `<rect x="3" y="12.5" width="18" height="8.5" fill="none" stroke="currentColor" stroke-width="1.8"/>` +
    `<path d="M7 12.5 V6.5 l4.5 3 -2 3.4 4 2.6" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linejoin="round"/>` +
    `<path d="M14.5 9.5 l2 2.4 M16.5 9.5 l-2 2.4" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/>`,
  ),
  "train-lever": () => svg(
    `<path d="M5 21 V14 L18.5 3.5 M5 14 V3" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>` +
    `<path d="M13.4 2.4 L20.6 1.9 L18.4 8.6 Z"/>` +
    `<circle cx="14.6" cy="17" r="4.4" fill="none" stroke="currentColor" stroke-width="1.8" stroke-dasharray="3 2"/>`,
  ),
  "train-boiler": () => svg(iconBody("enemy-train")),
});

export function pictogram(id) {
  return (PICTURES[id] ?? (() => ""))();
}


export const ARENA_HINT_TIMING = Object.freeze({
  seconds: 3.6,
  driveDelay: 0.6,
  driveMeters: 4,
  companionDelay: 2,
  backstepNear: 9,
  backstepFallback: 25,
  armourFallback: 9,
  watchNear: 24,
  limit: 2,
  fieldLimit: 1,
  queueSeconds: 10,
  fieldRest: 5,
  lostSeconds: 0.4,
  readSeconds: 1.5,
});

const CONTROL_HINTS = Object.freeze(["drive", "aim", "backstep", "armour"]);
const LANE_HINTS = Object.freeze(["lane-outpost", "lane-shield", "mission-rescue", "mission-road"]);
const TRAIN_HINTS = Object.freeze(["train-boiler", "train-lever"]);
const BOSS_HINTS = Object.freeze(["boss-hive", "boss-hive-shore"]);

export const ARENA_HINTS = Object.freeze({
  drive: Object.freeze({ art: "move", touch: "拖左摇杆移动", fine: "点击地面或 WASD 移动" }),
  aim: Object.freeze({ art: "fire", touch: "无人机自动开火 · 点敌人放大炮", fine: "无人机自动开火 · 点击敌人或空格放大炮" }),
  backstep: Object.freeze({ art: "rail", touch: "反向拖动 · 倒车，正面朝敌", fine: "反向按键 · 倒车，正面朝敌" }),
  armour: Object.freeze({ art: "bulwark", touch: "正面跳弹 · 绕到侧后", fine: "正面跳弹 · 绕到侧后" }),
  "unit-basic": Object.freeze({ art: "unit-basic", touch: "普通坦克 · 敌军主力，正面可打", fine: "普通坦克 · 敌军主力，正面可打" }),
  "unit-fast": Object.freeze({ art: "unit-fast", touch: "快速坦克 · 迅捷，专打你的侧后", fine: "快速坦克 · 迅捷，专打你的侧后" }),
  "unit-power": Object.freeze({ art: "unit-power", touch: "重炮坦克 · 重炮一发，注意拉开", fine: "重炮坦克 · 重炮一发，注意拉开" }),
  "unit-mortar": Object.freeze({ art: "unit-mortar", touch: "迫击炮车 · 越过掩体的曲射", fine: "迫击炮车 · 越过掩体的曲射" }),
  "unit-rail": Object.freeze({ art: "unit-rail", touch: "轨道炮车 · 射程极远的狙击手", fine: "轨道炮车 · 射程极远的狙击手" }),
  "unit-armor": Object.freeze({ art: "unit-armor", touch: "装甲坦克 · 正面免疫，绕到侧后打", fine: "装甲坦克 · 正面免疫，绕到侧后打" }),
  "unit-bulwark": Object.freeze({ art: "unit-bulwark", touch: "盾墙坦克 · 超宽正面盾，只有侧后能伤", fine: "盾墙坦克 · 超宽正面盾，只有侧后能伤" }),
  "unit-sapper": Object.freeze({ art: "unit-sapper", touch: "工兵坦克 · 它在拆你的掩体", fine: "工兵坦克 · 它在拆你的掩体" }),
  "unit-aegis": Object.freeze({ art: "unit-aegis", touch: "护盾车 · 给同伴套护罩，挡一炮，先打它", fine: "护盾车 · 给同伴套护罩，挡一炮，先打它" }),
  "unit-ram": Object.freeze({ art: "unit-ram", touch: "自爆车 · 冲过来引爆，趁远打掉还能炸敌人", fine: "自爆车 · 冲过来引爆，趁远打掉还能炸敌人" }),
  "unit-mender": Object.freeze({ art: "unit-mender", touch: "维修车 · 不停修同伴，先打它", fine: "维修车 · 不停修同伴，先打它" }),
  "unit-hauler": Object.freeze({ art: "unit-hauler", touch: "运输车 · 不开炮只赶路，击毁掉两件补给", fine: "运输车 · 不开炮只赶路，击毁掉两件补给" }),
  "unit-command": Object.freeze({ art: "unit-command", touch: "指挥车 · 圈里的敌人又快又猛，先打它", fine: "指挥车 · 圈里的敌人又快又猛，先打它" }),
  "unit-transport": Object.freeze({ art: "unit-transport", touch: "运兵车 · 一靠近就放出三辆坦克，趁早打", fine: "运兵车 · 一靠近就放出三辆坦克，趁早打" }),
  "unit-truck": Object.freeze({ art: "unit-truck", touch: "卡车 · 不开炮，别让它跑到出口", fine: "卡车 · 不开炮，别让它跑到出口" }),
  "unit-drone-truck": Object.freeze({ art: "unit-drone-truck", touch: "无人机车 · 隔一阵放一批自爆无人机，先找到它打掉", fine: "无人机车 · 隔一阵放一批自爆无人机，先找到它打掉" }),
  "unit-copter": Object.freeze({ art: "unit-copter", touch: "直升机 · 飞高了靠无人机打，停下来开火时主炮打得到", fine: "直升机 · 飞高了靠无人机打，停下来开火时主炮打得到" }),
  wasp: Object.freeze({ art: "wasp", touch: "自爆无人机 · 变红就要冲下来，横着开躲过去", fine: "自爆无人机 · 变红就要冲下来，横着开躲过去" }),
  "mission-rescue": Object.freeze({ art: "mission-rescue", touch: "被困队友 · 打掉守军，停在光圈里救他", fine: "被困队友 · 打掉守军，停在光圈里救他" }),
  "mission-road": Object.freeze({ art: "mission-road", touch: "公路 · 卡车顺着箭头开，守在路上打", fine: "公路 · 卡车顺着箭头开，守在路上打" }),
  ace: Object.freeze({ art: "ace", touch: "王牌 · 头顶发光，更难打，击毁必掉补给", fine: "王牌 · 头顶发光，更难打，击毁必掉补给" }),
  "boss-hive": Object.freeze({ art: "boss-hive", touch: "蜂巢 · 打下攻击机，舱口开得更久；打舱口最疼", fine: "蜂巢 · 打下攻击机，舱口开得更久；打舱口最疼" }),
  "boss-hive-shore": Object.freeze({ art: "boss-hive-shore", touch: "蜂巢上岸 · 正面打不穿，别挡路，绕到尾部打", fine: "蜂巢上岸 · 正面打不穿，别挡路，绕到尾部打" }),
  "lane-outpost": Object.freeze({ art: "lane-outpost", touch: "据点 · 停在圈里占领，破掉这路敌兵营的护盾", fine: "据点 · 停在圈里占领，破掉这路敌兵营的护盾" }),
  "lane-shield": Object.freeze({ art: "lane-shield", touch: "护盾 · 打不动，先占下同一路的据点", fine: "护盾 · 打不动，先占下同一路的据点" }),
  "train-lever": Object.freeze({ art: "train-lever", touch: "道岔 · 停在圈里扳过去，把列车引进岔线", fine: "道岔 · 停在圈里扳过去，把列车引进岔线" }),
  "train-boiler": Object.freeze({ art: "train-boiler", touch: "锅炉露出来了 · 趁列车停着猛打车头", fine: "锅炉露出来了 · 趁列车停着猛打车头" }),
  "toy-masonry": Object.freeze({ art: "toy-masonry", touch: "砖墙 · 大炮打几下碎成瓦砾，能开路", fine: "砖墙 · 大炮打几下碎成瓦砾，能开路" }),
  "toy-barrel": Object.freeze({ art: "toy-barrel", touch: "油桶 · 大炮打中即爆，烈焰会蔓延", fine: "油桶 · 大炮打中即爆，烈焰会蔓延" }),
  "toy-ammo": Object.freeze({ art: "toy-ammo", touch: "弹药堆 · 大炮两发击毁，余弹四散", fine: "弹药堆 · 大炮两发击毁，余弹四散" }),
  "toy-topple": Object.freeze({ art: "toy-topple", touch: "可倒物 · 大炮打底座使其倒下变掩体", fine: "可倒物 · 大炮打底座使其倒下变掩体" }),
  "toy-gate": Object.freeze({ art: "toy-gate", touch: "门闸 · 开关踏板定时控制通路", fine: "门闸 · 开关踏板定时控制通路" }),
  "toy-sluice": Object.freeze({ art: "toy-sluice", touch: "水闸轮 · 控制水位，改变渡口", fine: "水闸轮 · 控制水位，改变渡口" }),
  "toy-bridge": Object.freeze({ art: "toy-bridge", touch: "桥 · 大炮打断桥面，封死渡口", fine: "桥 · 大炮打断桥面，封死渡口" }),
  "toy-gun": Object.freeze({ art: "toy-gun", touch: "炮台 · 固定火力，正面免疫", fine: "炮台 · 固定火力，正面免疫" }),
  companion: Object.freeze({ art: "companion", touch: "伙伴 · 点一下牌子：跟我走，或守住这里", fine: "伙伴 · 按 E：跟我走，或守住这里" }),
  "support-turret": Object.freeze({ art: "support-turret", touch: "自动炮台 · 自动开火，近处敌人先打它", fine: "自动炮台 · 自动开火，近处敌人先打它" }),
  "mech-awning": Object.freeze({ art: "mech-awning", touch: "遮阳棚 · 能藏人，但会被火烧掉", fine: "遮阳棚 · 能藏人，但会被火烧掉" }),
  "mech-sandstorm": Object.freeze({ art: "mech-sandstorm", touch: "沙尘暴 · 能见度骤降，双方都一样", fine: "沙尘暴 · 能见度骤降，双方都一样" }),
  "mech-pipeline": Object.freeze({ art: "mech-pipeline", touch: "输油管 · 打中就着火，火沿管走", fine: "输油管 · 打中就着火，火沿管走" }),
  "mech-current": Object.freeze({ art: "mech-current", touch: "激流 · 会把坦克冲向下游", fine: "激流 · 会把坦克冲向下游" }),
  "mech-conceal": Object.freeze({ art: "mech-conceal", touch: "林冠雾区 · 双方都能藏身", fine: "林冠雾区 · 双方都能藏身" }),
  "mech-turntable": Object.freeze({ art: "mech-turntable", touch: "转盘 · 会把站上去的坦克转走", fine: "转盘 · 会把站上去的坦克转走" }),
  "mech-crucible": Object.freeze({ art: "mech-crucible", touch: "铁水渠 · 定时倾泻，渠内必死", fine: "铁水渠 · 定时倾泻，渠内必死" }),
  "mech-tide": Object.freeze({ art: "mech-tide", touch: "潮汐 · 按钟点涨落，沙洲会淹", fine: "潮汐 · 按钟点涨落，沙洲会淹" }),
  "mech-freight": Object.freeze({ art: "mech-freight", touch: "铁轨 · 灯亮铃响就让开，火车能挡炮弹", fine: "铁轨 · 灯亮铃响就让开，火车能挡炮弹" }),
  "mech-collapse": Object.freeze({ art: "mech-collapse", touch: "城墙断面 · 会按时坍塌，看预警快走", fine: "城墙断面 · 会按时坍塌，看预警快走" }),
});

export const ARENA_HINT_IDS = Object.freeze(Object.keys(ARENA_HINTS));

const UNIT_HINTS = Object.freeze({
  basic: "unit-basic",
  fast: "unit-fast",
  power: "unit-power",
  mortar: "unit-mortar",
  rail: "unit-rail",
  armor: "unit-armor",
  bulwark: "unit-bulwark",
  sapper: "unit-sapper",
  aegis: "unit-aegis",
  ram: "unit-ram",
  mender: "unit-mender",
  hauler: "unit-hauler",
  command: "unit-command",
  transport: "unit-transport",
  truck: "unit-truck",
  "drone-truck": "unit-drone-truck",
  copter: "unit-copter",
});

const PROP_HINTS = Object.freeze({
  barrel: "toy-barrel",
  "ammo-dump": "toy-ammo",
  topple: "toy-topple",
  barrier: "toy-gate",
  sluice: "toy-sluice",
  bridge: "toy-bridge",
  emplacement: "toy-gun",
  pipeline: "mech-pipeline",
  turntable: "mech-turntable",
  crucible: "mech-crucible",
  tide: "mech-tide",
  collapse: "mech-collapse",
  freight: "mech-freight",
});

const PROP_WATCH = Object.freeze({
  "toy-barrel": Object.freeze(["barrel"]),
  "toy-ammo": Object.freeze(["ammo-dump"]),
  "toy-topple": Object.freeze(["topple"]),
  "toy-gate": Object.freeze(["barrier"]),
  "toy-sluice": Object.freeze(["sluice"]),
  "toy-bridge": Object.freeze(["bridge"]),
  "toy-gun": Object.freeze(["emplacement"]),
  "mech-pipeline": Object.freeze(["pipeline"]),
  "mech-turntable": Object.freeze(["turntable"]),
  "mech-crucible": Object.freeze(["crucible"]),
  "mech-tide": Object.freeze(["tide"]),
  "mech-collapse": Object.freeze(["collapse"]),
  "mech-freight": Object.freeze(["freight"]),
});

const COVER_WATCH = Object.freeze({
  "mech-awning": Object.freeze(["awning"]),
  "mech-conceal": Object.freeze(["canopy", "fog", "smoke-vent"]),
});

const GONE_PROP_STATES = Object.freeze({
  barrel: "spent",
  "ammo-dump": "spent",
  topple: "fallen",
  bridge: "destroyed",
  emplacement: "destroyed",
  pipeline: "spent",
  collapse: "fallen",
});

const GONE_CHUNK_STATES = Object.freeze(["rubble", "cleared"]);

const TRACK_STEP = 6;
const MASONRY_HINT = "toy-masonry";
const AWNING_HINT = "mech-awning";
const CONCEAL_HINT = "mech-conceal";

export function hintText(id, device) {
  const hint = ARENA_HINTS[id];
  return device === "touch" ? hint.touch : hint.fine;
}

function propPoints(q) {
  const out = [];
  const push = (p) => {
    if (Array.isArray(p) && p.length >= 2 && Number.isFinite(p[0]) && Number.isFinite(p[1])) out.push([p[0], p[1]]);
  };
  if (q === null || typeof q !== "object") return out;
  push(q.at);
  push(q.post);
  const pathPoints = Array.isArray(q.path) ? q.path : q.path?.polyline;
  if (Array.isArray(pathPoints)) for (const p of pathPoints) push(p);
  push(q.from);
  push(q.to);
  if (Array.isArray(q.deck)) for (const p of q.deck) push(p);
  if (Array.isArray(q.sections)) for (const s of q.sections) {
    push(s?.a);
    push(s?.b);
  }
  if (Array.isArray(q.gate)) for (const p of q.gate) push(p);
  if (q.line) for (let s = TRACK_STEP; s < q.line.span; s += TRACK_STEP) push([q.line.ax + q.line.ux * s, q.line.ay + q.line.uy * s]);
  return out;
}

function coverPoints(shape) {
  if (!shape || typeof shape !== "object") return [];
  if (shape.circle) return [[shape.circle[0], shape.circle[1]]];
  if (shape.capsule) {
    const [x0, y0, x1, y1] = shape.capsule;
    return [[x0, y0], [x1, y1], [(x0 + x1) / 2, (y0 + y1) / 2]];
  }
  if (Array.isArray(shape.polygon)) return shape.polygon.filter((p) => Array.isArray(p) && p.length >= 2);
  return [];
}

function propState(worldState, id) {
  return worldState?.props?.[id] ?? null;
}

function coverState(worldState, id) {
  return worldState?.cover?.[id] ?? null;
}

function coverAt(arena, worldState, kinds, x, y) {
  for (const c of arena?.cover ?? []) {
    if (!kinds.includes(c.kind)) continue;
    const s = coverState(worldState, c.id);
    if (s !== null && s.state === "burned") continue;
    if (pointInShape(c.shape, x, y)) return c;
  }
  return null;
}

function liveEnemies(state) {
  return (state.enemies ?? []).filter((t) => t.sp > 0);
}

function spotAnchor(spot) {
  return { kind: "tank", id: spot.tank.id };
}

export function createArenaTeaching({ timing = ARENA_HINT_TIMING, records = null } = {}) {
  const seen = new Set();
  const active = new Map();
  const queue = new Map();
  let origin = null;
  let travelled = 0;
  let last = null;
  let playTime = 0;
  let markedAt = null;
  let markedId = null;
  let rest = 0;
  let hushed = false;

  function hasSeen(id) {
    return active.has(id) || seen.has(id) || records?.seen?.(id) === true;
  }

  function noteSeen(id) {
    seen.add(id);
    records?.markSeen?.(id);
  }

  function open(id, anchor, hold = 0) {
    if (hasSeen(id) || anchor === null || anchor === undefined) return;
    queue.set(id, { anchor, left: Math.max(hold, queue.get(id)?.left ?? 0) });
  }

  function hasRoom(id) {
    if (active.size >= timing.limit || hushed) return false;
    if (CONTROL_HINTS.includes(id)) return true;
    if (rest > 0 && !TRAIN_HINTS.includes(id) && !BOSS_HINTS.includes(id)) return false;
    return [...active.keys()].filter((key) => !CONTROL_HINTS.includes(key)).length < timing.fieldLimit;
  }

  function anchorLives(anchor, state, arena) {
    if (anchor.kind === "tank") return anchorTank(state, anchor.id) !== null;
    const [kind, key] = String(anchor.id).split(":");
    if (kind === "prop") {
      const gone = GONE_PROP_STATES[arena?.props?.[key]?.kind];
      return gone === undefined || propState(state.world, key)?.state !== gone;
    }
    if (kind === "cover") return coverState(state.world, key)?.state !== "burned";
    if (kind === "chunk") return !GONE_CHUNK_STATES.includes(state.world?.chunks?.[key]?.state);
    if (kind === "outpost") return state.lanes?.outposts[key]?.owner !== "own";
    if (kind === "captive") return state.objective?.captives?.find((c) => String(c.id) === key)?.freed !== true;
    return true;
  }

  function anchorShown(id, anchor, state, onScreen) {
    if (typeof onScreen !== "function" || BOSS_HINTS.includes(id)) return true;
    const spot = anchor.kind === "tank" ? anchorTank(state, anchor.id) : anchor;
    return onScreen(spot.x, spot.y);
  }

  function retire(state, arena, onScreen, step, out) {
    for (const [id, entry] of active) {
      const lives = anchorLives(entry.anchor, state, arena);
      entry.lost = lives && anchorShown(id, entry.anchor, state, onScreen) ? 0 : entry.lost + step;
      if (lives && entry.lost < timing.lostSeconds) continue;
      close(id, out, timing.seconds - entry.left >= timing.readSeconds);
    }
  }

  function promote(state, arena, onScreen, out) {
    const first = [...TRAIN_HINTS, ...BOSS_HINTS, ...CONTROL_HINTS, ...LANE_HINTS];
    const waiting = [...first.filter((id) => queue.has(id)), ...[...queue.keys()].filter((id) => !first.includes(id))];
    for (const id of waiting) {
      const { anchor } = queue.get(id);
      if (!anchorLives(anchor, state, arena)) {
        queue.delete(id);
        continue;
      }
      if (!hasRoom(id) || !anchorShown(id, anchor, state, onScreen)) continue;
      queue.delete(id);
      active.set(id, { id, anchor, left: timing.seconds, lost: 0 });
      out.show.push({ id, anchor });
    }
  }

  function close(id, out, read = true) {
    const waiting = queue.delete(id);
    const shown = active.delete(id);
    if (read && (waiting || shown)) noteSeen(id);
    if (!shown) return;
    if (!CONTROL_HINTS.includes(id)) rest = timing.fieldRest;
    out.hide.push(id);
  }

  function eventAnchor(e, arena, fallbackId) {
    if (Number.isFinite(e?.x) && Number.isFinite(e?.y)) {
      return { kind: "world", id: fallbackId ?? "point", x: e.x, y: e.y };
    }
    if (arena !== null && e?.prop !== undefined) {
      const q = arena.props?.[e.prop];
      const at = propPoints(q)[0];
      if (at) return { kind: "world", id: `prop:${e.prop}`, x: at[0], y: at[1] };
    }
    return null;
  }

  function reset() {
    active.clear();
    queue.clear();
    origin = null;
    travelled = 0;
    last = null;
    playTime = 0;
    markedAt = null;
    markedId = null;
    rest = 0;
  }

  function watchUnits(state, onScreen) {
    if (!onScreen) return;
    for (const t of liveEnemies(state)) {
      if (t.hidden || !onScreen(t.x, t.y)) continue;
      if (UNIT_HINTS[t.unit] !== undefined) open(UNIT_HINTS[t.unit], { kind: "tank", id: t.id });
      if (t.ace) open("ace", { kind: "tank", id: t.id });
    }
  }

  function watchProps(arena, worldState, onScreen) {
    for (const [id, kinds] of Object.entries(PROP_WATCH)) {
      if (hasSeen(id) || !onScreen) continue;
      for (const q of arena?.props ?? []) {
        if (!kinds.includes(q.kind) || q.mined === true) continue;
        const s = propState(worldState, q.id);
        if (s !== null && GONE_PROP_STATES[q.kind] !== undefined && s.state === GONE_PROP_STATES[q.kind]) continue;
        for (const [x, y] of propPoints(q)) {
          if (!onScreen(x, y)) continue;
          open(id, { kind: "world", id: `prop:${q.id}`, x, y });
          break;
        }
        if (hasSeen(id) || queue.has(id)) break;
      }
    }
  }

  function watchCover(arena, worldState, onScreen) {
    for (const [id, kinds] of Object.entries(COVER_WATCH)) {
      if (hasSeen(id) || !onScreen) continue;
      for (const c of arena?.cover ?? []) {
        if (!kinds.includes(c.kind)) continue;
        const s = coverState(worldState, c.id);
        if (s !== null && s.state === "burned") continue;
        for (const [x, y] of coverPoints(c.shape)) {
          if (!onScreen(x, y)) continue;
          open(id, { kind: "world", id: `cover:${c.id}`, x, y });
          break;
        }
        if (hasSeen(id) || queue.has(id)) break;
      }
    }
  }

  function watchChunks(arena, worldState, onScreen) {
    if (hasSeen(MASONRY_HINT) || !onScreen) return;
    for (const c of arena?.chunks ?? []) {
      const s = worldState?.chunks?.[c.id];
      if (s !== undefined && s.state === "cleared") continue;
      const x = (c.a[0] + c.b[0]) / 2;
      const y = (c.a[1] + c.b[1]) / 2;
      if (!onScreen(x, y)) continue;
      open(MASONRY_HINT, { kind: "world", id: `chunk:${c.id}`, x, y });
      return;
    }
  }

  function watchLanes(state, onScreen) {
    if (!state.lanes || !onScreen) return;
    const post = state.objective.lanes.findIndex(({ outpost }, k) => state.lanes.outposts[k].owner !== "own" && onScreen(outpost[0], outpost[1]));
    if (post >= 0) {
      const [x, y] = state.objective.lanes[post].outpost;
      open("lane-outpost", { kind: "world", id: `outpost:${post}`, x, y });
    }
    const base = state.strongpoints.find((s) => s.base === "foe" && s.sp > 0 && s.invincible === Infinity && onScreen(s.x, s.y));
    if (base) open("lane-shield", { kind: "tank", id: base.id });
  }

  function watchTrain(state, spots, onScreen) {
    const boss = state.duel?.boss != null ? state.enemies.find((t) => t.id === state.duel.boss) : null;
    const levers = boss?.train?.levers ?? null;
    if (levers === null || !onScreen) return;
    if (boss.train.route?.stage === "held") open("train-boiler", { kind: "tank", id: boss.id });
    const k = spots.findIndex(([x, y], i) => !levers[i].thrown && levers[i].lock <= 0 && onScreen(x, y));
    if (k >= 0) open("train-lever", { kind: "world", id: `lever:${k}`, x: spots[k][0], y: spots[k][1] });
  }

  function watchMissions(state, onScreen) {
    if (!onScreen) return;
    const captive = state.objective?.captives?.find((c) => !c.freed && onScreen(c.at[0], c.at[1]));
    if (captive) open("mission-rescue", { kind: "world", id: `captive:${captive.id}`, x: captive.at[0], y: captive.at[1] });
    const road = state.objective?.kind === "intercept" ? state.objective.path : [];
    for (let i = 1; i < road.length; i += 1) {
      const x = (road[i - 1][0] + road[i][0]) / 2;
      const y = (road[i - 1][1] + road[i][1]) / 2;
      if (!onScreen(x, y)) continue;
      open("mission-road", { kind: "world", id: `road:${i}`, x, y });
      return;
    }
  }

  function watchRegions(state, world, arena) {
    if (!state.alive) return;
    const worldState = state.world;
    const p = state.player;
    const spots = [{ x: p.x, y: p.y, tank: p }];
    for (const t of liveEnemies(state)) {
      if (Math.hypot(t.x - p.x, t.y - p.y) > timing.watchNear) continue;
      spots.push({ x: t.x, y: t.y, tank: t });
    }
    if (worldState?.storm !== undefined) {
      const band = worldState.storm;
      for (const spot of spots) {
        if (!inStorm(band, spot.x, spot.y)) continue;
        open("mech-sandstorm", spotAnchor(spot));
        break;
      }
    }
    if (world !== null && world !== undefined) {
      for (const spot of spots) {
        if (currentAt(world, spot.x, spot.y) === null) continue;
        open("mech-current", spotAnchor(spot));
        break;
      }
    }
    for (const spot of spots) {
      if (coverAt(arena, worldState, COVER_WATCH[CONCEAL_HINT], spot.x, spot.y) !== null) {
        open(CONCEAL_HINT, spotAnchor(spot));
        break;
      }
    }
    for (const spot of spots) {
      if (coverAt(arena, worldState, COVER_WATCH[AWNING_HINT], spot.x, spot.y) !== null) {
        open(AWNING_HINT, spotAnchor(spot));
        break;
      }
    }
  }

  function update(dt, { state, events = [], arena = null, world = null, onScreen = null, levers = [], talking = false }) {
    const out = { show: [], hide: [] };
    hushed = talking;
    const step = dt > 0 ? dt : 0;
    playTime += step;
    rest = Math.max(0, rest - step);
    const p = state.player;
    if (state.alive) {
      if (origin === null) origin = { x: p.x, y: p.y };
      if (last !== null) travelled += Math.hypot(p.x - last.x, p.y - last.y);
      last = { x: p.x, y: p.y };
    } else {
      last = null;
    }
    for (const [id, entry] of active) {
      entry.left -= step;
      if (entry.left <= 0) close(id, out);
    }
    for (const [id, entry] of queue) {
      entry.left -= step;
      if (entry.left <= 0) queue.delete(id);
    }
    if (playTime >= timing.driveDelay && state.alive) open("drive", { kind: "tank", id: p.id });
    if (travelled >= timing.driveMeters) close("drive", out);

    for (const e of events) {
      if (e.type === "shot-fired" && e.owner === p.id && e.kind !== "drone") close("aim", out);
      if (e.type === "armour-hit" && e.target !== p.id && e.owner === p.id && (e.ricochet === true || e.multiplier === 0)) {
        open("armour", { kind: "tank", id: e.target }, timing.queueSeconds);
      }
      if ((e.type === "tank-hit" || e.type === "armour-hit") && e.target === p.id) open("backstep", { kind: "tank", id: p.id }, timing.queueSeconds);
      if (e.type === "enemy-spawned") {
        if (e.marked === true) {
          markedAt = playTime;
          markedId = e.enemy;
        }
        if (e.variant !== "boss") {
          const id = UNIT_HINTS[e.unit];
          if (id !== undefined) open(id, { kind: "tank", id: e.enemy }, timing.queueSeconds);
          if (e.ace) open("ace", { kind: "tank", id: e.enemy }, timing.queueSeconds);
        }
      }
      if (e.type === "duel-commitment-started" && e.kind === "swarm") open("boss-hive", { kind: "tank", id: e.enemy }, timing.queueSeconds);
      if (e.type === "wasp-marked") open("wasp", { kind: "tank", id: e.enemy }, timing.queueSeconds);
      if (e.type === "hive-landing") open("boss-hive-shore", { kind: "world", id: "landing", x: e.x, y: e.y }, timing.queueSeconds);
      if ((e.type === "prop-triggered" || e.type === "prop-settled") && PROP_HINTS[e.kind] !== undefined && arena?.props?.[e.prop]?.mined !== true) {
        open(PROP_HINTS[e.kind], eventAnchor(e, arena, `prop:${e.prop}`), timing.queueSeconds);
      }
      if ((e.type === "cover-triggered" || e.type === "cover-settled") && e.kind === "awning") {
        open(AWNING_HINT, eventAnchor(e, arena, `cover:${e.cover}`), timing.queueSeconds);
      }
      if ((e.type === "chunk-cracked" || e.type === "chunk-collapsed" || e.type === "chunk-cleared") && e.state !== "whole") {
        open(MASONRY_HINT, eventAnchor(e, arena, `chunk:${e.chunk}`), timing.queueSeconds);
      }
      if (e.type === "companion-order") close("companion", out);
      if (e.type === "turret-placed") open("support-turret", { kind: "tank", id: e.turret }, timing.queueSeconds);
      if (e.type === "ghost-hidden") {
        open(CONCEAL_HINT, { kind: "tank", id: e.enemy }, timing.queueSeconds);
      }
      if (e.type === "shot-fired" && typeof e.owner === "string" && e.owner.startsWith("prop:")) {
        const q = arena?.props?.[Number(e.owner.slice(5))];
        const id = q === undefined || q === null ? undefined : PROP_HINTS[q.kind];
        if (id !== undefined) open(id, eventAnchor(e, arena, e.owner), timing.queueSeconds);
      }
    }
    if (state.alive && !hasSeen("aim")) {
      const visible = (t) => !t.hidden && t.sp !== 0 && !(isBase(t) && (t.base === "own" || t.invincible === Infinity)) && (!onScreen || onScreen(t.x, t.y));
      const enemy = state.enemies.find(visible) ?? state.strongpoints?.find(visible);
      if (enemy) open("aim", { kind: "tank", id: enemy.id });
    }
    if (state.alive && !seen.has("backstep") && !hasSeen("backstep")) {
      const fx = p.fx;
      const fy = p.fy;
      const near = state.enemies.some((t) => {
        const dx = t.x - p.x;
        const dy = t.y - p.y;
        const d = Math.hypot(dx, dy);
        return d < timing.backstepNear && dx * fx + dy * fy > d * 0.5;
      });
      if (near || playTime >= timing.backstepFallback) open("backstep", { kind: "tank", id: p.id });
    }
    if (markedAt !== null && playTime - markedAt >= timing.armourFallback && state.enemies.some((t) => t.id === markedId)) {
      open("armour", { kind: "tank", id: markedId });
    }
    if (state.companion && state.companion.id !== null && playTime >= timing.companionDelay) open("companion", { kind: "tank", id: state.companion.id });
    watchUnits(state, onScreen);
    watchLanes(state, onScreen);
    watchTrain(state, levers, onScreen);
    watchMissions(state, onScreen);
    if (arena !== null) {
      watchRegions(state, world, arena);
      if (typeof onScreen === "function") {
        watchProps(arena, state.world, onScreen);
        watchCover(arena, state.world, onScreen);
        watchChunks(arena, state.world, onScreen);
      }
    }
    retire(state, arena, onScreen, step, out);
    promote(state, arena, onScreen, out);
    return out;
  }

  return {
    update,
    reset,
    seen: () => [...seen],
    active: () => [...active.values()].map((entry) => ({ ...entry })),
    waiting: () => [...queue.keys()],
  };
}

function clamp(value, lo, hi) {
  return Math.min(hi, Math.max(lo, value));
}

function rectHits(rect, obstacles, pad) {
  for (const o of obstacles) {
    if (rect.x < o.x + o.w + pad && rect.x + rect.w > o.x - pad && rect.y < o.y + o.h + pad && rect.y + rect.h > o.y - pad) return true;
  }
  return false;
}

function chipSpot(point, w, h, level, bounds, obstacles) {
  const spots = [];
  for (let k = level; k < level + 3; k += 1) {
    const lift = k * (h + 8);
    spots.push(
      { x: point.x, y: point.y - 64 - lift },
      { x: point.x, y: point.y + 48 + lift },
      { x: point.x - w / 2 - 14, y: point.y - h / 2 - lift },
      { x: point.x + w / 2 + 14, y: point.y - h / 2 - lift },
    );
  }
  for (const spot of spots) {
    spot.x = clamp(spot.x, bounds.x + w / 2, bounds.x + bounds.w - w / 2);
    spot.y = clamp(spot.y, bounds.y + h / 2, bounds.y + bounds.h - h / 2);
  }
  const free = (spot) => !rectHits({ x: spot.x - w / 2, y: spot.y - h / 2, w, h }, obstacles, 8);
  const near = spots.find(free);
  if (near) return near;
  const rows = [];
  for (let y = bounds.y + h / 2; y <= bounds.y + bounds.h - h / 2; y += h / 2) {
    for (const x of [spots[0].x, bounds.x + w / 2, bounds.x + bounds.w - w / 2]) rows.push({ x, y });
  }
  rows.sort((a, b) => Math.hypot(a.x - point.x, a.y - point.y) - Math.hypot(b.x - point.x, b.y - point.y));
  return rows.find(free) ?? spots[0];
}

export function anchorTank(state, id) {
  if (id === state.player.id) return state.alive ? state.player : null;
  return state.enemies.find((t) => t.id === id) ?? state.strongpoints?.find((t) => t.id === id) ?? state.allies?.find((t) => t.id === id) ?? null;
}

export function createHintLayer(root, { doc = globalThis.document } = {}) {
  const chips = new Map();

  function chip(id, device) {
    let entry = chips.get(id);
    if (!entry) {
      const element = doc.createElement("div");
      element.className = "teaching-hint teaching-chip";
      element.dataset.hint = id;
      element.setAttribute("role", "status");
      const art = doc.createElement("span");
      art.className = "teaching-art";
      art.innerHTML = pictogram(ARENA_HINTS[id].art);
      const label = doc.createElement("span");
      label.className = "teaching-text";
      element.append(art, label);
      element.hidden = true;
      root.append(element);
      entry = { element, label, device: null, anchor: null };
      chips.set(id, entry);
    }
    if (entry.device !== device) {
      entry.device = device;
      entry.label.textContent = hintText(id, device);
    }
    return entry;
  }

  return {
    show(id, anchor, device) {
      const entry = chip(id, device);
      entry.anchor = anchor;
      entry.element.hidden = false;
    },
    hide(id) {
      const entry = chips.get(id);
      if (!entry) return;
      entry.anchor = null;
      entry.element.hidden = true;
    },
    clear() {
      for (const id of chips.keys()) this.hide(id);
    },
    place(resolve, bounds, obstacles = []) {
      const stacked = new Map();
      const taken = [...obstacles];
      for (const entry of chips.values()) {
        if (entry.anchor === null) continue;
        const point = resolve(entry.anchor);
        if (point === null) continue;
        const key = `${entry.anchor.kind}:${entry.anchor.id ?? ""}`;
        const level = stacked.get(key) ?? 0;
        stacked.set(key, level + 1);
        const w = entry.element.offsetWidth || 200;
        const h = entry.element.offsetHeight || 44;
        const spot = chipSpot(point, w, h, level, bounds, taken);
        taken.push({ x: spot.x - w / 2, y: spot.y - h / 2, w, h });
        entry.element.style.transform = `translate(${Math.round(spot.x - w / 2)}px, ${Math.round(spot.y - h / 2)}px)`;
      }
    },
    visible: () => [...chips].filter(([, entry]) => !entry.element.hidden).map(([id, entry]) => ({ id, text: entry.label.textContent })),
  };
}
