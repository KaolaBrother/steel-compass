import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { createCampaign, restoreCampaignSnapshot } from "../slice/campaign.mjs";
import { hydrateCampaignSnapshot } from "../slice/campaign-snapshot.mjs";
import { ENCOUNTERS } from "../slice/encounters.mjs";
import { spawnEnemy } from "../slice/game-slice.mjs";
import { ACTIONS, SCREENS } from "../slice/screens.mjs";
import { STAKES } from "../slice/stakes.mjs";
import { createContinueFlow } from "./continue-flow.mjs";
import { iconPath } from "./icons.mjs";
import { createRecords } from "./records.mjs";
import {
  ENEMY_LOOKS,
  HOUR_GLYPHS,
  INTRO_SECONDS,
  createStageFlow,
  introModel,
  resultsModel,
  tallyDuration,
  tallyFrame,
} from "./stage-flow.mjs";
import { STAGE_THEMES, stageTheme } from "./stage-themes.mjs";

const DT = 1 / 30;

function memoryStorage() {
  const entries = new Map();
  return {
    getItem: (key) => entries.get(key) ?? null,
    setItem: (key, value) => entries.set(key, String(value)),
    removeItem: (key) => entries.delete(key),
  };
}

function stageCampaign(level = 1) {
  const campaign = createCampaign({ enemySeed: 7 });
  campaign.action({ type: ACTIONS.selectLevel, level });
  campaign.slice.player.invincible = 1e9;
  return campaign;
}

function kill(campaign, spec) {
  const slice = campaign.slice;
  const enemy = spawnEnemy(slice, { x: 0, y: -10, ...spec });
  const before = slice.score;
  enemy.alive = false;
  campaign.step({}, DT);
  return slice.score - before;
}

function clearStage(campaign, seconds = 10) {
  const slice = campaign.slice;
  slice.wave.remaining = 0;
  slice.time = seconds - DT;
  const last = spawnEnemy(slice, { variant: "basic", x: 0, y: -10 });
  last.fromWave = true;
  slice.wave.active = 1;
  last.alive = false;
  const events = [];
  for (let i = 0; i < 120 && campaign.state.screen !== SCREENS.levelComplete; i += 1) {
    events.push(...campaign.step({}, DT));
  }
  assert.equal(campaign.state.screen, SCREENS.levelComplete);
  return events;
}

function loseStage(campaign) {
  campaign.slice.wave.respawnTimer = null;
  campaign.slice.lives = 1;
  campaign.slice.player.invincible = 0;
  campaign.slice.shots.push({
    id: "test-shot",
    x: campaign.slice.player.x,
    y: campaign.slice.player.y - 1.3,
    direction: "down",
    dx: 0,
    dy: 1,
    speed: 15,
    damage: 3,
    lifetime: 5,
    faction: "enemy",
    source: null,
  });
  campaign.step({}, DT);
  assert.equal(campaign.state.screen, SCREENS.gameOver);
}

function harness(campaign, options = {}) {
  const calls = [];
  const saturation = [];
  const frames = [];
  const target = new EventTarget();
  const pad = { connected: true, buttons: Array.from({ length: 17 }, () => ({ pressed: false })), axes: [0, 0] };
  const view = {
    showIntro: (model) => calls.push(["showIntro", model.title]),
    hideIntro: () => calls.push(["hideIntro"]),
    showTally: (model) => calls.push(["showTally", model.total]),
    paintTally: (frame) => frames.push(frame),
    resetTally: () => calls.push(["resetTally"]),
    setDevice: (device) => calls.push(["setDevice", device]),
  };
  const emitted = [];
  const flow = createStageFlow({
    campaign,
    records: options.records ?? { lastClear: null },
    view,
    emit: (action) => {
      emitted.push(action.type);
      campaign.action(action);
    },
    setSaturation: (value) => saturation.push(value),
    themeSaturation: () => stageTheme(campaign.level).grade.saturation,
    panelHeld: options.panelHeld,
    target,
    gamepads: () => [pad],
    coarse: false,
  });
  const fire = (type, init = {}) => {
    const event = Object.assign(new Event(type, { cancelable: true }), init);
    target.dispatchEvent(event);
    return event;
  };
  const tapPad = (index, dt = DT) => {
    pad.buttons[index] = { pressed: true };
    flow.update(dt);
    pad.buttons[index] = { pressed: false };
    flow.update(dt);
  };
  const frame = (dt = DT) => {
    if (!flow.holding()) campaign.step({}, dt);
    flow.update(dt);
  };
  return { flow, calls, saturation, frames, emitted, fire, pad, tapPad, frame };
}

test("every results row and the total equal the simulation's numbers", () => {
  const campaign = stageCampaign(1);
  const slice = campaign.slice;
  const awarded = [
    kill(campaign, { variant: "basic" }),
    kill(campaign, { variant: "fast" }),
    kill(campaign, { variant: "fast" }),
    kill(campaign, { variant: "armor" }),
    kill(campaign, { variant: "boss", encounter: "guard" }),
  ];
  assert.deepEqual(awarded, [100, 400, 600, 1600, 10000]);
  const events = clearStage(campaign, 73);
  const cleared = events.find((event) => event.type === "level-complete");
  const stageScore = slice.score - slice.entry.score;
  const model = resultsModel({ stats: campaign.state.stats, tally: slice.tally, score: campaign.state.score });

  assert.equal(model.time, "01:13");
  assert.equal(model.total, stageScore);
  assert.equal(model.runScore, slice.score);
  assert.equal(model.stars, cleared.stars);
  assert.equal(model.rows.reduce((sum, row) => sum + row.value, 0), stageScore);

  const byKey = Object.fromEntries(model.rows.map((row) => [row.key, row]));
  assert.deepEqual(
    ["basic", "fast", "armor", "guard"].map((key) => [byKey[key].count, byKey[key].value]),
    [[2, 2 * STAKES.score.basic], [2, 2 * STAKES.score.fast], [1, STAKES.score.armor], [1, STAKES.score.guard]],
  );
  assert.equal(byKey.chain.label, `最佳连击 ×${slice.tally.bestChain}`);
  const killRows = ["basic", "fast", "armor", "guard"].reduce((sum, key) => sum + byKey[key].value, 0);
  assert.equal(killRows + byKey.chain.value + cleared.bonusScore, stageScore);
  const bonusRows = model.rows.filter((row) => ["noDeath", "underPar", "fortress"].includes(row.key));
  assert.deepEqual(bonusRows.map((row) => row.key), Object.keys(cleared.bonuses).filter((key) => cleared.bonuses[key]));
  assert.equal(bonusRows.reduce((sum, row) => sum + row.value, 0), cleared.bonusScore);
  assert.equal(model.rows.find((row) => row.key === "underPar") !== undefined, 73 < ENCOUNTERS[0].par);
});

test("the tally counts rows up one after another and then stamps the stars", () => {
  const model = { rows: [{ count: 4, value: 400 }, { count: null, value: 200 }], total: 600, stars: 2 };
  const start = tallyFrame(model, 0);
  assert.deepEqual(start.rows.map((row) => [row.shown, row.value]), [[true, 0], [false, 0]]);
  const middle = tallyFrame(model, 0.45);
  assert.deepEqual(middle.rows.map((row) => row.value), [400, 100]);
  assert.equal(middle.total, 0);
  assert.equal(middle.stars, 0);
  assert.equal(tallyFrame(model, 0.95).stars, 1);
  const end = tallyFrame(model, tallyDuration(model));
  assert.equal(end.done, true);
  assert.deepEqual(end.rows.map((row) => [row.count, row.value]), [[4, 400], [null, 200]]);
  assert.equal(end.total, 600);
  assert.equal(end.stars, 2);
});

test("the intro card names the stage, its hour and its roster with new types marked", () => {
  const third = introModel(3);
  assert.equal(third.title, "第三关 · 沙漠碉堡线");
  assert.equal(third.hour, "sun");
  assert.deepEqual(
    third.roster.map((unit) => [unit.kind, unit.count, unit.isNew]),
    [["mortar", 2, true], ["basic", 11, false], ["fast", 3, false], ["power", 1, true]],
  );
  for (let level = 1; level <= 10; level += 1) {
    const model = introModel(level);
    assert.ok(iconPath(model.hour), `stage ${level} has no hour glyph`);
    assert.equal(model.hour, HOUR_GLYPHS[STAGE_THEMES[level].hour]);
    assert.equal(model.roster.reduce((sum, unit) => sum + unit.count, 0), ENCOUNTERS[level - 1].roster.length);
  }
  for (const kind of Object.keys(STAKES.score)) {
    assert.ok(iconPath(ENEMY_LOOKS[kind].icon), kind);
    assert.ok(iconPath(ENEMY_LOOKS[kind].does), kind);
  }
});

test("stage time does not advance while the intro card shows", () => {
  const campaign = stageCampaign();
  const { flow, frame } = harness(campaign);
  flow.bind(campaign.slice);
  const before = campaign.slice.time;
  let shown = 0;
  while (flow.holding()) {
    frame(0.1);
    shown += 0.1;
    if (flow.holding()) assert.equal(campaign.slice.time, before);
  }
  assert.ok(Math.abs(shown - INTRO_SECONDS) < 0.11);
  assert.equal(campaign.slice.time, before);
  frame();
  assert.ok(campaign.slice.time > before);
  const main = readFileSync(new URL("./main.js", import.meta.url), "utf8");
  assert.match(main, /isPlaying\(\) && boundSlice && !stageFlow\.holding\(\)/u);
});

test("a resumed fight shows no intro card", () => {
  const campaign = stageCampaign();
  campaign.step({}, DT);
  const { flow } = harness(campaign);
  flow.bind(campaign.slice);
  assert.equal(flow.holding(), false);
});

test("a press skips the intro card and goes no further", () => {
  const presses = [
    ({ fire }) => fire("keydown", { code: "Space", repeat: false }),
    ({ fire }) => fire("pointerdown", { pointerType: "touch" }),
    ({ tapPad }) => tapPad(0),
  ];
  for (const press of presses) {
    const campaign = stageCampaign();
    const h = harness(campaign);
    h.flow.bind(campaign.slice);
    assert.equal(h.flow.holding(), true);
    const event = press(h);
    assert.equal(h.flow.holding(), false);
    if (event) assert.equal(event.defaultPrevented, true);
    assert.deepEqual(h.emitted, []);
  }
});

test("the gamepad button that opened the card does not also skip it", () => {
  const campaign = stageCampaign();
  const h = harness(campaign);
  h.pad.buttons[0] = { pressed: true };
  h.flow.bind(campaign.slice);
  h.flow.update(DT);
  assert.equal(h.flow.holding(), true);
  h.pad.buttons[0] = { pressed: false };
  h.flow.update(DT);
  assert.equal(h.flow.holding(), true);
  h.tapPad(0);
  assert.equal(h.flow.holding(), false);
});

test("a press completes the tally at once and the same tap presses no button", () => {
  const presses = [
    ({ fire }) => fire("keydown", { code: "Enter", repeat: false }),
    ({ fire }) => fire("pointerdown", { pointerType: "mouse" }),
    ({ tapPad }) => tapPad(0),
  ];
  for (const press of presses) {
    const campaign = stageCampaign();
    const h = harness(campaign);
    clearStage(campaign);
    h.flow.update(DT);
    assert.equal(h.flow.busy(), true);
    assert.equal(h.frames.at(-1).done, false);
    press(h);
    assert.equal(h.flow.busy(), false);
    assert.equal(h.frames.at(-1).done, true);
    assert.equal(h.frames.at(-1).total, campaign.state.stats.stageScore);
  }

  const campaign = stageCampaign();
  const h = harness(campaign);
  clearStage(campaign);
  h.flow.update(DT);
  h.fire("pointerdown", { pointerType: "touch" });
  assert.equal(h.fire("click").defaultPrevented, true);
  h.fire("pointerdown", { pointerType: "touch" });
  assert.equal(h.fire("click").defaultPrevented, false);
  assert.equal(h.fire("keydown", { code: "Enter", repeat: false }).defaultPrevented, false);
});

test("Escape and the gamepad Start button open and close the pause panel", () => {
  const campaign = stageCampaign();
  const h = harness(campaign);
  h.fire("keydown", { code: "Escape", repeat: false });
  assert.equal(campaign.state.screen, SCREENS.paused);
  h.fire("keydown", { code: "KeyP", repeat: false });
  assert.equal(campaign.state.screen, SCREENS.playing);
  h.tapPad(9);
  assert.equal(campaign.state.screen, SCREENS.paused);
  h.tapPad(9);
  assert.equal(campaign.state.screen, SCREENS.playing);
  loseStage(campaign);
  h.fire("keydown", { code: "Escape", repeat: false });
  h.tapPad(9);
  assert.equal(campaign.state.screen, SCREENS.gameOver);
});

test("the control pictogram follows the input in use", () => {
  const h = harness(stageCampaign());
  const device = () => h.flow.snapshot().device;
  assert.equal(device(), "keyboard");
  h.fire("pointerdown", { pointerType: "touch" });
  assert.equal(device(), "touch");
  h.tapPad(12);
  assert.equal(device(), "gamepad");
  h.fire("keydown", { code: "KeyW", repeat: false });
  assert.equal(device(), "keyboard");
});

test("game over drains the colour and every way out restores the theme's saturation", () => {
  for (const exit of [ACTIONS.retry, ACTIONS.levelSelect, ACTIONS.menu]) {
    const campaign = stageCampaign(7);
    const h = harness(campaign);
    h.flow.update(DT);
    loseStage(campaign);
    h.flow.update(DT);
    h.flow.update(DT);
    assert.deepEqual(h.saturation, [0.3]);
    campaign.action({ type: exit });
    h.flow.update(DT);
    assert.deepEqual(h.saturation, [0.3, stageTheme(campaign.level).grade.saturation], exit);
  }
  const campaign = stageCampaign(7);
  const h = harness(campaign);
  campaign.action({ type: ACTIONS.pause });
  h.flow.update(DT);
  campaign.action({ type: ACTIONS.resume });
  h.flow.update(DT);
  assert.deepEqual(h.saturation, []);
});

test("the colour waits for the panel while the Eagle sequence holds it", () => {
  const campaign = stageCampaign();
  let held = true;
  const h = harness(campaign, { panelHeld: () => held });
  loseStage(campaign);
  h.flow.update(DT);
  assert.deepEqual(h.saturation, []);
  held = false;
  h.flow.update(DT);
  assert.deepEqual(h.saturation, [0.3]);
});

test("pause and results offer a restart from the stage-start score and a way to the map", () => {
  const campaign = stageCampaign();
  clearStage(campaign);
  campaign.action({ type: ACTIONS.continue });
  const entryScore = campaign.slice.score;
  kill(campaign, { variant: "basic" });
  campaign.action({ type: ACTIONS.pause });
  campaign.action({ type: ACTIONS.restart });
  assert.equal(campaign.state.screen, SCREENS.playing);
  assert.equal(campaign.level, 2);
  assert.equal(campaign.slice.score, entryScore);
  assert.equal(campaign.slice.time, 0);

  clearStage(campaign);
  campaign.action({ type: ACTIONS.restart });
  assert.equal(campaign.level, 2);
  assert.equal(campaign.slice.score, entryScore);

  for (const leave of [(c) => c.action({ type: ACTIONS.pause }), loseStage, clearStage]) {
    const other = stageCampaign();
    leave(other);
    other.action({ type: ACTIONS.levelSelect });
    assert.equal(other.state.screen, SCREENS.levelSelect);
    assert.equal(other.slice, null);
  }
});

test("leaving for the map from pause keeps the run resumable", () => {
  const campaign = createCampaign({ enemySeed: 7 });
  const saves = createContinueFlow({ campaign, storage: memoryStorage(), events: null, document: null });
  saves.action({ type: ACTIONS.start });
  campaign.step({}, DT);
  saves.action({ type: ACTIONS.pause });
  saves.action({ type: ACTIONS.levelSelect });
  assert.equal(saves.summary().level, 1);
  assert.equal(saves.action({ type: ACTIONS.continueSaved }).restored, true);
});

test("a new best score or time is badged only when it beats a stored record", () => {
  const records = createRecords({ storage: memoryStorage() });
  const play = (seconds, extraKills) => {
    const campaign = stageCampaign();
    for (let i = 0; i < extraKills; i += 1) kill(campaign, { variant: "armor" });
    records.observe(campaign, clearStage(campaign, seconds));
    assert.equal(records.lastClear.slice, campaign.slice);
    return [records.lastClear.newBestScore, records.lastClear.newBestTime];
  };
  assert.deepEqual(play(60, 0), [false, false]);
  assert.deepEqual(play(40, 0), [false, true]);
  assert.deepEqual(play(50, 2), [true, false]);
});

test("the kill tally survives a save and is optional when read", () => {
  const campaign = stageCampaign(2);
  kill(campaign, { variant: "basic" });
  kill(campaign, { variant: "fast" });
  const wire = JSON.parse(JSON.stringify(campaign.capture()));
  assert.deepEqual(restoreCampaignSnapshot(wire).slice.tally, {
    kills: { basic: 1, fast: 1 },
    chainBonus: STAKES.score.fast,
    bestChain: 2,
  });
  delete wire.slice.tally;
  assert.deepEqual(hydrateCampaignSnapshot(wire).slice.tally, { kills: {}, chainBonus: 0, bestChain: 1 });
  wire.slice.tally = { kills: { dragon: 1 }, chainBonus: 0, bestChain: 1 };
  assert.throws(() => hydrateCampaignSnapshot(wire), /unknown kind/u);
});
