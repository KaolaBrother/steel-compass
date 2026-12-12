import assert from "node:assert/strict";
import test from "node:test";

import { ARSENAL_CHOICES, ARSENAL_GUNS, ARSENAL_START, arsenalLevel, arsenalModel, bigWeapon, normalizeArsenal, smallWeapon, variantPrice, variantUnlocked } from "./arsenal.mjs";
import { ARSENAL } from "./tuning.mjs";

const SMALL = { damage: 2, reload: 0.6, range: 30, speed: 22 };
const BIG = { damage: 6, interval: 3.5, charges: 5, speed: 22 };
const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} != ${b}`);

test("each gun has one upgrade path of three tiers bought with stars only", () => {
  for (const gun of ARSENAL_GUNS) {
    const tiers = ARSENAL[gun].tiers;
    assert.equal(tiers.length, 3);
    assert.equal(tiers[0].stars, 0);
    for (let i = 1; i < tiers.length; i += 1) assert.ok(tiers[i].stars > tiers[i - 1].stars);
    for (const tier of tiers) assert.deepEqual(Object.keys(tier).filter((k) => k !== "stars" && typeof tier[k] !== "number"), []);
  }
  assert.deepEqual(arsenalLevel("small", 0), { level: 1, max: 3, next: 5 });
  assert.deepEqual(arsenalLevel("small", 5), { level: 2, max: 3, next: 16 });
  assert.deepEqual(arsenalLevel("small", 30), { level: 3, max: 3, next: null });
  assert.deepEqual(arsenalLevel("big", 6), { level: 1, max: 3, next: 7 });
  assert.deepEqual(arsenalLevel("big", 19), { level: 3, max: 3, next: null });
  assert.deepEqual(arsenalLevel("big", undefined), { level: 1, max: 3, next: 7 });
});

test("the four variants split two per gun and every price fits the 30-star campaign", () => {
  assert.deepEqual(ARSENAL_CHOICES.small.map((c) => c.id), ["cannon", "laser", "micro"]);
  assert.deepEqual(ARSENAL_CHOICES.big.map((c) => c.id), ["cannon", "rocket", "grenade"]);
  for (const gun of ARSENAL_GUNS) {
    assert.deepEqual(ARSENAL_CHOICES[gun].map((c) => c.id), Object.keys(ARSENAL[gun].variants));
    assert.equal(variantPrice(gun, "cannon"), 0);
    for (const c of ARSENAL_CHOICES[gun]) assert.ok(variantPrice(gun, c.id) <= 30);
  }
  assert.equal(variantPrice("small", "rocket"), null);
  assert.equal(variantUnlocked("small", "laser", 8), false);
  assert.equal(variantUnlocked("small", "laser", 9), true);
  assert.equal(variantUnlocked("big", "grenade", 23), false);
  assert.equal(variantUnlocked("big", "grenade", 24), true);
});

test("normalizeArsenal keeps unlocked picks and falls back to the cannons", () => {
  assert.deepEqual(normalizeArsenal(undefined), ARSENAL_START);
  assert.deepEqual(normalizeArsenal({ small: "laser", big: "rocket" }), { small: "laser", big: "rocket" });
  assert.deepEqual(normalizeArsenal({ small: "laser", big: "rocket" }, { stars: 10 }), { small: "laser", big: "cannon" });
  assert.deepEqual(normalizeArsenal({ small: "rocket", big: "laser" }), ARSENAL_START);
  assert.deepEqual(normalizeArsenal({ small: "toString", big: "__proto__" }), ARSENAL_START);
  assert.deepEqual(normalizeArsenal("laser"), ARSENAL_START);
});

test("small cannon tiers raise damage, rate and range on every variant", () => {
  const l1 = smallWeapon(SMALL, "cannon", 1);
  assert.deepEqual(l1, { variant: "cannon", kind: "shell", damage: 2, reload: 0.6, range: 30, speed: 22 });
  const l3 = smallWeapon(SMALL, "cannon", 3);
  close(l3.damage, 3);
  close(l3.reload, 0.42);
  assert.equal(l3.range, 36);
  for (const v of ["cannon", "laser", "micro"]) {
    const a = smallWeapon(SMALL, v, 1);
    const b = smallWeapon(SMALL, v, 2);
    const c = smallWeapon(SMALL, v, 3);
    assert.ok(a.damage < b.damage && b.damage < c.damage);
    assert.ok(a.reload > b.reload && b.reload > c.reload);
    assert.ok(a.range < b.range && b.range < c.range);
  }
});

test("laser trades damage per hit for a short cooldown and micro-missiles fire bursts", () => {
  const laser = smallWeapon(SMALL, "laser", 1);
  assert.equal(laser.kind, "beam");
  close(laser.damage, 1.2);
  close(laser.reload, 0.36);
  close(laser.damage / laser.reload, SMALL.damage / SMALL.reload);
  const micro = smallWeapon(SMALL, "micro", 1);
  assert.equal(micro.kind, "micro");
  assert.equal(micro.count, 3);
  close(micro.damage, 1.4);
  close(micro.reload, 1.44);
  assert.ok((micro.count * micro.damage) / micro.reload < SMALL.damage / SMALL.reload);
  assert.ok(micro.gap * (micro.count - 1) < micro.reload);
});

test("big cannon tiers raise damage, shorten the charge interval and store more charges", () => {
  const l1 = bigWeapon(BIG, "cannon", 1);
  assert.deepEqual(l1, { variant: "cannon", damage: 6, interval: 3.5, charges: 5, kind: "shell", speed: 22 });
  const l3 = bigWeapon(BIG, "cannon", 3);
  close(l3.damage, 9);
  assert.equal(l3.interval, 2.5);
  assert.equal(l3.charges, 7);
  assert.equal(bigWeapon({ ...BIG, interval: 1.2 }, "cannon", 3).interval, ARSENAL.big.minInterval);
  for (const v of ["cannon", "rocket", "grenade"]) {
    const a = bigWeapon(BIG, v, 1);
    const c = bigWeapon(BIG, v, 3);
    assert.ok(c.damage > a.damage && c.interval < a.interval && c.charges > a.charges);
  }
});

test("rockets are slower splash shells and grenades lob onto a point", () => {
  const rocket = bigWeapon(BIG, "rocket", 2);
  assert.equal(rocket.kind, "rocket");
  assert.ok(rocket.speed < BIG.speed);
  assert.ok(rocket.splash > 0);
  const grenade = bigWeapon(BIG, "grenade", 2);
  assert.equal(grenade.kind, "lob");
  assert.ok(grenade.blast > rocket.splash);
  assert.ok(grenade.apex > 0 && grenade.minRange > 0);
  close(grenade.damage, rocket.damage);
});

test("unknown variants refuse and levels clamp to the table", () => {
  assert.throws(() => smallWeapon(SMALL, "rocket", 1), /unknown small variant/);
  assert.throws(() => bigWeapon(BIG, "laser", 1), /unknown big variant/);
  assert.deepEqual(smallWeapon(SMALL, "cannon", 9), smallWeapon(SMALL, "cannon", 3));
  assert.deepEqual(bigWeapon(BIG, "cannon", 0), bigWeapon(BIG, "cannon", 1));
});

test("the loadout model shows each gun's variant, level and locked prices", () => {
  const model = arsenalModel({ small: "laser", big: "grenade" }, 12);
  assert.equal(model.small.variant, "laser");
  assert.equal(model.small.level, 2);
  assert.equal(model.small.next, 16);
  assert.equal(model.big.variant, "cannon");
  assert.equal(model.big.level, 2);
  const grenade = model.big.choices.find((c) => c.id === "grenade");
  assert.deepEqual([grenade.unlocked, grenade.price, grenade.selected], [false, 24, false]);
  assert.equal(model.small.choices.filter((c) => c.selected).length, 1);
});
