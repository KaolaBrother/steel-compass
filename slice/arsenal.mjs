import { ARSENAL } from "./tuning.mjs";

export const ARSENAL_GUNS = Object.freeze(["small", "big"]);

export const ARSENAL_START = Object.freeze({ small: "cannon", big: "cannon" });

export const ARSENAL_CHOICES = Object.freeze({
  small: Object.freeze([
    Object.freeze({ id: "cannon", icon: "shell", name: "小炮", en: "Small cannon", desc: "自动瞄准最近的敌人连发" }),
    Object.freeze({ id: "laser", icon: "beam", name: "激光炮", en: "Laser", desc: "瞬间命中的光束 · 冷却短 · 不穿墙" }),
    Object.freeze({ id: "micro", icon: "missile", name: "极速小导弹", en: "Micro-missiles", desc: "三枚追踪小导弹连射 · 越过掩体" }),
  ]),
  big: Object.freeze([
    Object.freeze({ id: "cannon", icon: "heavy-shell", name: "大炮", en: "Big cannon", desc: "点哪儿打哪儿 · 储存炮弹" }),
    Object.freeze({ id: "rocket", icon: "rapid-fire", name: "火箭炮", en: "Rocket", desc: "飞得慢 · 命中爆炸溅射" }),
    Object.freeze({ id: "grenade", icon: "lob", name: "手榴弹", en: "Grenade", desc: "抛物线落到点击处 · 范围伤害 · 打到掩体后面" }),
  ]),
});

function starCount(stars) {
  return typeof stars === "number" && stars > 0 ? stars : 0;
}

export function arsenalLevel(gun, stars, table = ARSENAL) {
  const tiers = table[gun].tiers;
  const have = starCount(stars);
  let level = 0;
  for (let i = 0; i < tiers.length; i += 1) if (have >= tiers[i].stars) level = i + 1;
  const next = level < tiers.length ? tiers[level].stars : null;
  return { level, max: tiers.length, next };
}

export function variantPrice(gun, id, table = ARSENAL) {
  const row = table[gun]?.variants?.[id];
  return row ? row.stars : null;
}

export function variantUnlocked(gun, id, stars, table = ARSENAL) {
  const price = variantPrice(gun, id, table);
  return price !== null && starCount(stars) >= price;
}

export function normalizeArsenal(value, { stars = Infinity, table = ARSENAL } = {}) {
  const out = {};
  for (const gun of ARSENAL_GUNS) {
    const id = value && typeof value === "object" ? value[gun] : undefined;
    const known = typeof id === "string" && Object.hasOwn(table[gun].variants, id);
    out[gun] = known && (stars === Infinity || variantUnlocked(gun, id, stars, table)) ? id : ARSENAL_START[gun];
  }
  return out;
}

function tierOf(gun, level, table) {
  const tiers = table[gun].tiers;
  return tiers[Math.min(tiers.length, Math.max(1, level)) - 1];
}

export function smallWeapon(base, variant, level, table = ARSENAL) {
  const t = tierOf("small", level, table);
  const v = table.small.variants[variant];
  if (!v) throw new Error(`unknown small variant ${variant}`);
  const range = base.range + t.range;
  if (variant === "laser") {
    return { variant, kind: "beam", damage: base.damage * v.damage * t.damage, reload: base.reload * v.reload * t.reload, range };
  }
  if (variant === "micro") {
    return {
      variant,
      kind: "micro",
      damage: base.damage * v.damage * t.damage,
      reload: base.reload * v.reload * t.reload,
      range,
      count: v.count,
      gap: v.gap,
      speed: v.speed,
      turn: v.turn,
      blast: v.blast,
    };
  }
  return { variant, kind: "shell", damage: base.damage * t.damage, reload: base.reload * t.reload, range, speed: base.speed };
}

export function bigWeapon(base, variant, level, table = ARSENAL) {
  const t = tierOf("big", level, table);
  const v = table.big.variants[variant];
  if (!v) throw new Error(`unknown big variant ${variant}`);
  const common = {
    variant,
    damage: base.damage * (v.damage ?? 1) * t.damage,
    interval: Math.max(table.big.minInterval, base.interval + t.interval),
    charges: base.charges + t.charges,
  };
  if (variant === "rocket") return { ...common, kind: "rocket", speed: base.speed * v.speed, splash: v.splash };
  if (variant === "grenade") return { ...common, kind: "lob", speed: v.speed, blast: v.blast, apex: v.apex, minRange: v.minRange };
  return { ...common, kind: "shell", speed: base.speed };
}

export function arsenalModel(arsenal, stars, table = ARSENAL) {
  const pick = normalizeArsenal(arsenal, { stars, table });
  const out = {};
  for (const gun of ARSENAL_GUNS) {
    out[gun] = {
      variant: pick[gun],
      ...arsenalLevel(gun, stars, table),
      choices: ARSENAL_CHOICES[gun].map((choice) => ({
        ...choice,
        price: variantPrice(gun, choice.id, table),
        unlocked: variantUnlocked(gun, choice.id, stars, table),
        selected: choice.id === pick[gun],
      })),
    };
  }
  return out;
}
