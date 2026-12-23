import assert from "node:assert/strict";
import test from "node:test";
import { PICKUP_TYPES } from "../slice/pickups.mjs";
import { CARDS } from "../slice/upgrades.mjs";
import { PICKUP_VISUALS } from "./pickup-symbols.mjs";
import { CARD_ICONS, ICON_NAMES, PICKUP_ICONS, iconPath, iconSvg } from "./icons.mjs";

const REQUIRED = [
  "heart",
  "tank",
  "enemy-tank",
  "shield",
  "rapid-fire",
  "snowflake",
  "heavy-shell",
  "fortify",
  "shell",
  "missile",
  "bomber",
  "crown",
  "star",
  "clock",
  "lock",
  "pause",
  "play",
  "sound-on",
  "sound-off",
  "retry",
  "home",
  "arrow",
  "enemy-fast",
  "enemy-power",
  "enemy-armor",
  "enemy-mortar",
  "enemy-rail",
  "enemy-bulwark",
  "enemy-sapper",
  "enemy-aegis",
  "enemy-ram",
  "enemy-mender",
  "enemy-drone-truck",
  "enemy-copter",
  "enemy-hauler",
  "enemy-train",
  "enemy-command",
  "enemy-transport",
  "enemy-truck",
  "enemy-boss",
  "speed",
  "lob",
  "beam",
  "front-shield",
  "sun",
  "sunrise",
  "sunset",
  "cloud",
  "moon",
  "flame",
  "dpad",
  "joystick",
  "warning",
  "map",
  "medal",
  "medal-empty",
  "medal-secret",
  "mirror",
  "drone",
  "laser",
  "rocket",
  "grenade",
  "turret",
  "aim",
  "wrench",
  "anvil",
  "swift",
  "chain-blast",
  "magnet",
  "cracked-shield",
  "flank",
  "spare-rack",
  "side-by-side",
  "salvage",
  "shockwave",
  "morale",
];

test("every required icon name has 24x24 path data", () => {
  for (const name of REQUIRED) {
    const d = iconPath(name);
    assert.ok(typeof d === "string" && d.startsWith("M"), `${name} has no path data`);
    assert.match(d, /^[MLHVCAZmlhvca z0-9.\-]+$/u, `${name} has unexpected path commands`);
  }
  for (const name of ICON_NAMES) assert.ok(REQUIRED.includes(name), `unexpected icon ${name}`);
});

test("icon silhouettes are all distinct", () => {
  const paths = REQUIRED.map((name) => iconPath(name));
  assert.equal(new Set(paths).size, REQUIRED.length);
});

test("iconSvg emits a viewBox-24 svg sized by its argument", () => {
  const svg = iconSvg("shield", 28);
  assert.match(svg, /^<svg /u);
  assert.match(svg, /width="28"/u);
  assert.match(svg, /height="28"/u);
  assert.match(svg, /viewBox="0 0 24 24"/u);
  assert.match(svg, new RegExp(`d="${iconPath("shield").replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}"`, "u"));
  assert.ok(svg.endsWith("</svg>"));
  assert.equal(iconSvg("shield"), iconSvg("shield", 24));
});

test("every pickup type maps to an icon that exists", () => {
  for (const type of PICKUP_TYPES) {
    const name = PICKUP_ICONS[type];
    assert.ok(name, `${type} has no icon`);
    assert.ok(iconPath(name), `${type} maps to missing icon ${name}`);
    assert.equal(PICKUP_VISUALS[type] !== undefined, true);
  }
  assert.deepEqual(Object.keys(PICKUP_ICONS).sort(), [...PICKUP_TYPES].sort());
});

test("every upgrade card maps to an icon that exists, and each new card has its own", () => {
  assert.deepEqual(Object.keys(CARD_ICONS), CARDS.map((card) => card.id));
  for (const [id, name] of Object.entries(CARD_ICONS)) assert.ok(iconPath(name), `${id} maps to missing icon ${name}`);
  const added = CARDS.filter((card) => card.after !== undefined).map((card) => CARD_ICONS[card.id]);
  assert.equal(new Set(added).size, added.length);
});

test("unknown names answer with empty results", () => {
  assert.equal(iconPath("rail-gun"), null);
  assert.equal(iconSvg("rail-gun"), "");
});
