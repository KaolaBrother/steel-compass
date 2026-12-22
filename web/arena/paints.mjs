export const PAINT_START = "gold";

export const PAINTS = Object.freeze([
  Object.freeze({ id: "gold", name: "制式金", hull: Object.freeze([0.48, 0.33, 0.07]), accent: Object.freeze([0.08, 0.5, 0.44]), need: null }),
  Object.freeze({ id: "porcelain", name: "白瓷", hull: Object.freeze([0.86, 0.84, 0.78]), accent: Object.freeze([0.06, 0.22, 0.6]), need: Object.freeze({ stars: 8 }) }),
  Object.freeze({ id: "lime", name: "青柠", hull: Object.freeze([0.42, 0.62, 0.06]), accent: Object.freeze([0.86, 0.84, 0.78]), need: Object.freeze({ stars: 18 }) }),
  Object.freeze({ id: "mint", name: "薄荷", hull: Object.freeze([0.2, 0.7, 0.46]), accent: Object.freeze([0.86, 0.84, 0.78]), need: Object.freeze({ medals: 6 }) }),
  Object.freeze({ id: "sakura", name: "樱花", hull: Object.freeze([0.85, 0.36, 0.5]), accent: Object.freeze([0.9, 0.86, 0.84]), need: Object.freeze({ medals: 15 }) }),
  Object.freeze({ id: "neon", name: "霓虹", hull: Object.freeze([0.66, 0.16, 0.78]), accent: Object.freeze([0.55, 0.95, 0.1]), need: Object.freeze({ secrets: 3 }) }),
  Object.freeze({ id: "sunset", name: "落日", hull: Object.freeze([0.8, 0.3, 0.03]), turret: Object.freeze([0.86, 0.84, 0.78]), accent: Object.freeze([0.1, 0.1, 0.12]), need: Object.freeze({ rank: 5 }) }),
  Object.freeze({ id: "monarch", name: "王者", hull: Object.freeze([0.86, 0.84, 0.78]), turret: Object.freeze([0.8, 0.46, 0.02]), accent: Object.freeze([0.42, 0.16, 0.75]), need: Object.freeze({ rank: 10 }) }),
]);

const NEED_TEXT = Object.freeze({
  stars: Object.freeze({ short: (n) => `★${n}`, long: (n) => `需要 ${n} 颗星` }),
  medals: Object.freeze({ short: (n) => `勋章 ${n}`, long: (n) => `需要 ${n} 枚勋章` }),
  secrets: Object.freeze({ short: (n) => `隐藏 ${n}`, long: (n) => `需要完成 ${n} 个隐藏目标` }),
  rank: Object.freeze({ short: (n) => `${n}级`, long: (n) => `任一车体升到 ${n} 级` }),
});

export function paintById(id) {
  return PAINTS.find((paint) => paint.id === id) ?? PAINTS[0];
}

export function paintOpen(paint, have) {
  return paint.need === null || Object.entries(paint.need).every(([kind, n]) => (have[kind] ?? 0) >= n);
}

export function openPaints(have) {
  return PAINTS.filter((paint) => paintOpen(paint, have)).map((paint) => paint.id);
}

export function paintNeed(paint) {
  if (paint.need === null) return null;
  const [kind, n] = Object.entries(paint.need)[0];
  return { short: NEED_TEXT[kind].short(n), long: NEED_TEXT[kind].long(n) };
}

export function turretOf(paint) {
  return paint.turret ?? paint.hull.map((c) => c * 0.84);
}

export function paintHex(rgb) {
  return rgb.reduce((out, c) => out * 256 + Math.round(255 * (c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055)), 0);
}

export function paintPalette(paint) {
  if (paint.id === PAINT_START) return null;
  return { hull: paintHex(paint.hull), turret: paintHex(turretOf(paint)), track: 0x333333, accent: paintHex(paint.accent) };
}

export function paintCss(rgb) {
  return `#${paintHex(rgb).toString(16).padStart(6, "0")}`;
}
