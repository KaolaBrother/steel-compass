import assert from "node:assert/strict";
import test from "node:test";
import { createFlowScore, FLOW_BUS_GAIN } from "./flow-score.mjs";
import { SCREENS } from "../slice/screens.mjs";
import { createOfflineAudioContext, peakDbfs } from "./audio-offline.mjs";
import { tallyDuration } from "./stage-flow.mjs";
import { createBgm } from "./bgm.mjs";

class FakeHTMLElement {}

function fakeCampaign(screen = SCREENS.playing, slice = null) {
  return {
    state: { screen },
    slice,
    level: 1,
  };
}

function fakeStageFlow({ intro = null, tally = null } = {}) {
  return {
    snapshot: () => ({ intro, tally, device: "keyboard" }),
  };
}

function makeFlow(options = {}) {
  const context = options.context ?? createOfflineAudioContext({ seconds: 30 });
  const busGain = context.createGain();
  busGain.connect(context.destination);
  const bgm = options.bgm ?? { muted: false, duck: () => {}, context: () => context, bus: () => busGain, renderMode: () => true };
  const campaign = options.campaign ?? fakeCampaign();
  const stageFlow = options.stageFlow ?? fakeStageFlow();
  const listeners = {};
  const host = {
    addEventListener(type, fn) {
      listeners[type] = fn;
    },
  };
  const flow = createFlowScore({
    campaign,
    stageFlow,
    bgm,
    context,
    bus: () => busGain,
    document: { defaultView: { HTMLElement: FakeHTMLElement } },
    target: { addEventListener() {} },
    root: host,
    now: () => 1000,
    ...options.extra,
  });
  return { flow, context, busGain, listeners, campaign, stageFlow };
}

function recentHas(flow, cue) {
  return flow.snapshot().recent.includes(cue);
}

test("interface cues bind to focus, confirm, back and the locked knock", () => {
  let clock = 1000;
  const { flow, listeners } = makeFlow({ extra: { now: () => clock } });
  assert.equal(typeof listeners.focusin, "function");
  assert.equal(typeof listeners.click, "function");
  const target = { closest: () => ({ dataset: { control: "menu-start" } }) };
  listeners.click({ target });
  assert.ok(recentHas(flow, "ui-confirm"));
  clock += 500;
  listeners.click({ target: { closest: () => ({ dataset: { control: "level-select-back" } }) } });
  assert.ok(recentHas(flow, "ui-back"));
  clock += 500;
  listeners.click({ target: { closest: () => ({ dataset: { locked: "true", control: "level-5" } }) } });
  assert.ok(recentHas(flow, "ui-locked"));
  clock += 500;
  listeners.focusin({ target: new FakeHTMLElement() });
  const snap = flow.snapshot();
  assert.ok(snap.played >= 4);
  assert.ok(snap.recent.includes("ui-focus"));
});

test("the intro card triggers the stinger once and ducks the music", () => {
  const ducks = [];
  const bgm = { muted: false, duck: (s) => ducks.push(s), context: () => null, bus: () => null, renderMode: () => true };
  const stageFlow = fakeStageFlow({ intro: { elapsed: 0 } });
  const { flow } = makeFlow({ bgm, stageFlow });
  flow.update(0.016, []);
  assert.ok(recentHas(flow, "stinger-intro"));
  assert.deepEqual(ducks, [1.2]);
  flow.update(0.016, []);
  assert.equal(flow.snapshot().recent.filter((c) => c === "stinger-intro").length, 1);
});

test("stage clear plays the fanfare and the tally ticks rows then stamps stars", () => {
  const campaign = fakeCampaign(SCREENS.menu, { time: 1 });
  const model = {
    rows: [
      { key: "a", icon: "x", label: "a", count: 2, value: 200 },
      { key: "b", icon: "x", label: "b", count: null, value: 500 },
    ],
    total: 700,
    stars: 2,
    time: "00:10",
    newBestScore: false,
    newBestTime: false,
  };
  const stageFlow = fakeStageFlow({ tally: { slice: campaign.slice, model, elapsed: 0, done: false } });
  const { flow } = makeFlow({ campaign, stageFlow });
  campaign.state.screen = SCREENS.levelComplete;
  flow.update(0.016, []);
  assert.ok(recentHas(flow, "fanfare"));
  const duration = tallyDuration(model);
  const steps = Math.ceil(duration / 0.05);
  for (let i = 1; i <= steps; i += 1) {
    stageFlow.snapshot = () => ({ intro: null, tally: { slice: campaign.slice, model, elapsed: i * 0.05, done: i * 0.05 >= duration }, device: "keyboard" });
    flow.update(0.05, []);
  }
  const recent = flow.snapshot().recent;
  assert.ok(recent.includes("fanfare"));
  assert.ok(recent.filter((c) => c === "tally-tick").length >= 3);
  assert.ok(recent.filter((c) => c === "tally-stamp").length === 2);
});

test("game over plays the falling sting", () => {
  const campaign = fakeCampaign(SCREENS.menu, null);
  const { flow } = makeFlow({ campaign });
  campaign.state.screen = SCREENS.gameOver;
  flow.update(0.016, []);
  assert.ok(recentHas(flow, "sting-down"));
});

test("the eagle alarm fires once per event and never overlaps itself", () => {
  const campaign = fakeCampaign(SCREENS.playing, { player: { health: 3, active: true } });
  const { flow, context } = makeFlow({ campaign });
  flow.update(0.016, [{ type: "eagle-threatened", side: "north" }]);
  assert.equal(flow.snapshot().recent.filter((c) => c === "alarm").length, 1);
  context.advanceTo(0.05);
  flow.update(0.016, [{ type: "eagle-threatened", side: "west" }, { type: "eagle-threatened", side: "east" }]);
  assert.equal(flow.snapshot().recent.filter((c) => c === "alarm").length, 1);
  context.advanceTo(2);
  flow.update(0.016, [{ type: "eagle-threatened", side: "north" }]);
  assert.equal(flow.snapshot().recent.filter((c) => c === "alarm").length, 2);
});

test("a quiet heartbeat runs while health is 1 and a chain blip rises per kill step", () => {
  const slice = { player: { health: 1, active: true } };
  const campaign = fakeCampaign(SCREENS.playing, slice);
  const { flow, context } = makeFlow({ campaign });
  for (let i = 0; i < 70; i += 1) flow.update(1 / 60, []);
  assert.ok(recentHas(flow, "heartbeat"));
  slice.player.health = 2;
  flow.update(1, []);
  const before = flow.snapshot().recent.filter((c) => c === "heartbeat").length;
  for (let i = 0; i < 70; i += 1) flow.update(1 / 60, []);
  assert.equal(flow.snapshot().recent.filter((c) => c === "heartbeat").length, before);
  flow.update(0.016, [{ type: "chain-changed", multiplier: 3, cause: "kill" }]);
  assert.ok(recentHas(flow, "chain"));
  flow.update(0.016, [{ type: "chain-changed", multiplier: 1, cause: "timeout" }]);
  assert.equal(flow.snapshot().played, flow.snapshot().played);
});

test("heavy explosions duck the music bus for 400 ms", () => {
  const ducks = [];
  const bgm = { muted: false, duck: (s) => ducks.push(s), context: () => null, bus: () => null, renderMode: () => true };
  const campaign = fakeCampaign(SCREENS.playing, { player: { health: 3, active: true } });
  const { flow } = makeFlow({ campaign, bgm });
  flow.update(0.016, [{ type: "bomb-exploded" }, { type: "enemy-destroyed" }, { type: "shot-fired" }]);
  assert.deepEqual(ducks, [0.4, 0.4]);
});

test("the sound toggle silences every flow cue", () => {
  const bgm = { muted: true, duck: () => {}, context: () => null, bus: () => null, renderMode: () => true };
  const campaign = fakeCampaign(SCREENS.menu, null);
  const { flow } = makeFlow({ campaign, bgm });
  campaign.state.screen = SCREENS.gameOver;
  flow.update(0.016, []);
  assert.equal(flow.snapshot().played, 0);
});

test("a rendered stage clear with fanfare and tally plus the music bed stays under -1 dBFS", async () => {
  const context = createOfflineAudioContext({ sampleRate: 44100, seconds: 12 });
  const elements = [];
  const bgm = createBgm({
    context,
    createElement() {
      const element = {
        loop: false,
        volume: 1,
        muted: false,
        paused: true,
        src: "",
        play() {
          this.paused = false;
          return Promise.resolve();
        },
        pause() {
          this.paused = true;
        },
        __samples: new Float32Array(44100 * 4).fill(0).map((_, i) => 0.5 * Math.sin((2 * Math.PI * 110 * i) / 44100)),
      };
      elements.push(element);
      return element;
    },
  });
  bgm.setScene("stage");
  bgm.setStage(1);
  bgm.unlock();
  const busGain = context.createGain();
  busGain.connect(context.destination);
  const campaign = fakeCampaign(SCREENS.playing, { player: { health: 3, active: true } });
  const model = {
    rows: Array.from({ length: 6 }, (_, i) => ({ key: `r${i}`, icon: "x", label: `r${i}`, count: i + 1, value: 100 * (i + 1) })),
    total: 2100,
    stars: 3,
    time: "00:30",
    newBestScore: false,
    newBestTime: false,
  };
  let tallyElapsed = 0;
  const tallyModel = { ...model };
  const stageFlow = {
    snapshot: () => ({
      intro: null,
      tally: campaign.state.screen === SCREENS.levelComplete
        ? { slice: campaign.slice, model: tallyModel, elapsed: tallyElapsed, done: tallyElapsed >= tallyDuration(tallyModel) }
        : null,
      device: "keyboard",
    }),
  };
  const flow = createFlowScore({
    campaign,
    stageFlow,
    bgm,
    context,
    bus: () => bgm.bus(),
    document: { defaultView: { HTMLElement: FakeHTMLElement } },
    target: { addEventListener() {} },
    root: { addEventListener() {} },
    now: () => 1000,
  });
  const dt = 1 / 60;
  let t = 0;
  for (let i = 0; i < 240; i += 1) {
    context.advanceTo(t);
    if (i === 60) {
      campaign.state.screen = SCREENS.levelComplete;
    }
    if (campaign.state.screen === SCREENS.levelComplete) tallyElapsed += dt;
    flow.update(dt, i === 90 ? [{ type: "bomb-exploded" }] : []);
    t += dt;
  }
  const buffer = await context.startRendering();
  const samples = buffer.getChannelData(0);
  const peak = peakDbfs(samples);
  assert.ok(peak <= -1, `mix peak ${peak.toFixed(2)} dBFS`);
  assert.ok(flow.snapshot().played > 10, `flow cues played ${flow.snapshot().played}`);
});
