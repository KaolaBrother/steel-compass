import assert from "node:assert/strict";
import test from "node:test";

import { spokenIn } from "./story/language.mjs";
import { STAGE_LINES } from "./story/lines.mjs";
import { RADIO, createRadioPanel, createRadioQueue, radioHold } from "./story/radio.mjs";

const DT = 0.1;

function line(id, cue, text = "收到。") {
  return { id, who: "lan", face: "calm", text, cue };
}

function desk(lines, start = {}) {
  const state = { phase: 0, time: 0, objective: { kind: "defend", progress: 0 }, beacon: null, gunboat: null, ...start };
  const shown = [];
  const cleared = [];
  const queue = createRadioQueue({ lines, onShow: (item) => shown.push(item.id), onClear: () => cleared.push(shown.at(-1)) });
  queue.reset(state);
  const run = (seconds, options = {}) => {
    for (let t = 0; t < seconds - 1e-9; t += DT) {
      queue.update(DT, { state, events: t === 0 ? options.events ?? [] : [], busy: options.busy, voice: options.voice });
    }
  };
  return { queue, state, shown, cleared, run };
}

test("lines on the clock come with their phase and only once", () => {
  const { state, shown, run, queue } = desk([line("a", "start"), line("b", "start+10"), line("c", "phase-2"), line("d", "phase-2+5")]);
  run(5);
  assert.deepEqual(shown, ["a"]);
  run(9);
  assert.deepEqual(shown, ["a", "b"]);
  state.phase = 1;
  run(4);
  assert.deepEqual(shown, ["a", "b", "c"]);
  run(30);
  assert.deepEqual(shown, ["a", "b", "c", "d"]);
  assert.equal(queue.snapshot().line, null);
});

test("each event of the fight finds its line", () => {
  const cases = [
    ["boss", { type: "boss-incoming", encounter: "train" }],
    ["boss-half", { type: "boss-phase-changed", encounter: "warden", phase: 1 }],
    ["weak", { type: "duel-weak-window-opened", cause: "siding" }],
    ["weak", { type: "boss-phase-changed", encounter: "crown", phase: 1 }],
    ["captive-freed", { type: "captive-freed" }],
    ["command-destroyed", { type: "command-destroyed" }],
    ["outpost-won", { type: "outpost-changed", owner: "own" }],
    ["barracks-won", { type: "base-destroyed", side: "foe", form: "barracks" }],
    ["barracks-lost", { type: "base-destroyed", side: "own", form: "barracks" }],
    ["car-destroyed", { type: "car-destroyed", left: 2 }],
    ["truck-escaped", { type: "truck-escaped" }],
    ["transport", { type: "transport-opening" }],
    ["storm", { type: "storm-front" }],
    ["stunned", { type: "warden-charge-ended", stunned: true }],
    ["sluice", { type: "prop-triggered", kind: "sluice", state: "draining" }],
    ["ghost", { type: "ghost-revealed" }],
    ["swarm", { type: "duel-commitment-started", kind: "swarm" }],
    ["man-down", { type: "companion-down", at: 40, who: "sparrow" }],
    ["man-back", { type: "companion-joined", at: 65, who: "sparrow" }],
    ["wei-down", { type: "companion-down", at: 40, who: "wrench" }],
    ["wei-back", { type: "companion-joined", at: 65, who: "wrench" }],
    ["batu-down", { type: "companion-down", at: 40, who: "anvil" }],
    ["batu-back", { type: "companion-joined", at: 65, who: "anvil" }],
    ["yan-down", { type: "companion-down", at: 40, who: "swift" }],
    ["yan-back", { type: "companion-joined", at: 65, who: "swift" }],
    ["copter", { type: "enemy-spawned", unit: "copter" }],
    ["ally-destroyed", { type: "ally-destroyed", unit: "basic" }],
    ["missile-wall", { type: "missile-wall-impact" }],
    ["gunboat", { type: "tank-hit", target: 9, damage: 12, sp: 24 }],
    ["beacon", { type: "beacon-threatened" }],
    ["life-lost", { type: "player-destroyed", lives: 2 }],
    ["last-life", { type: "player-destroyed", lives: 1 }],
  ];
  for (const [cue, event] of cases) {
    const { shown, run } = desk([line(cue, cue)], { gunboat: { id: 9 } });
    run(3);
    assert.deepEqual(shown, [], cue);
    run(3, { events: [event] });
    assert.deepEqual(shown, [cue], cue);
  }
  const wrong = [
    ["outpost-won", { type: "outpost-changed", owner: "foe" }],
    ["barracks-won", { type: "base-destroyed", side: "foe", form: "hq" }],
    ["stunned", { type: "warden-charge-ended", stunned: false }],
    ["sluice", { type: "prop-triggered", kind: "sluice", state: "refilling" }],
    ["gunboat", { type: "tank-hit", target: 4, damage: 12, sp: 24 }],
    ["gunboat", { type: "tank-hit", target: 9, damage: 12, sp: 0 }],
    ["swarm", { type: "duel-commitment-started", kind: "charge" }],
    ["man-back", { type: "companion-joined", at: 0, who: "sparrow" }],
    ["ally-destroyed", { type: "ally-destroyed", unit: "turret" }],
    ["life-lost", { type: "player-destroyed", lives: 0 }],
    ["last-life", { type: "player-destroyed", lives: 0 }],
  ];
  for (const [cue, event] of wrong) {
    const { shown, run } = desk([line(cue, cue)], { gunboat: { id: 9 } });
    run(3, { events: [event] });
    assert.deepEqual(shown, [], cue);
  }
});

test("half of an objective and a weak beacon are read from the fight", () => {
  const breach = desk([line("half", "half"), line("half-2", "half-2")], { objective: { kind: "breach", destroyed: 0, total: 3, progress: 0.4 } });
  breach.run(4);
  assert.deepEqual(breach.shown, []);
  breach.state.objective.destroyed = 1;
  breach.run(5);
  assert.deepEqual(breach.shown, ["half"]);
  Object.assign(breach.state, { phase: 1, objective: { kind: "hold", progress: 0.5 } });
  breach.run(5);
  assert.deepEqual(breach.shown, ["half", "half-2"]);
  const beacon = desk([line("low", "beacon-low")], { beacon: { sp: 20, spMax: 40 } });
  beacon.run(3);
  beacon.state.beacon.sp = 0;
  beacon.run(3);
  assert.deepEqual(beacon.shown, []);
  beacon.state.beacon.sp = 40 * RADIO.lowBeacon;
  beacon.run(3);
  assert.deepEqual(beacon.shown, ["low"]);
});

test("at most two lines wait and the oldest gives way", () => {
  const { shown, run, queue } = desk([line("a", "boss"), line("b", "storm"), line("c", "ghost"), line("d", "beacon")]);
  run(2);
  run(DT, { events: [{ type: "boss-incoming" }] });
  run(DT, { events: [{ type: "storm-front" }] });
  run(DT, { events: [{ type: "ghost-revealed" }] });
  run(DT, { events: [{ type: "beacon-threatened" }] });
  assert.deepEqual([queue.snapshot().line, queue.snapshot().waiting], ["a", ["c", "d"]]);
  run(12);
  assert.deepEqual(shown, ["a", "c", "d"]);
});

test("a hint or a danger call keeps the radio quiet, and an old call is dropped", () => {
  const { shown, run } = desk([line("boss", "boss"), line("late", "storm")]);
  run(2);
  run(4, { busy: true, events: [{ type: "boss-incoming" }] });
  assert.deepEqual(shown, []);
  run(RADIO.calm + 0.2);
  assert.deepEqual(shown, ["boss"]);
  run(5);
  run(RADIO.fresh.event + 1, { busy: true, events: [{ type: "storm-front" }] });
  run(5);
  assert.deepEqual(shown, ["boss"]);
});

test("a hint cuts a line that has just begun and it comes back, a line that was read does not", () => {
  const { shown, cleared, run, queue } = desk([line("a", "boss")]);
  run(2);
  run(0.5, { events: [{ type: "boss-incoming" }] });
  queue.drop();
  assert.deepEqual(cleared, ["a"]);
  run(1, { busy: true });
  run(RADIO.calm + 0.9);
  assert.deepEqual(shown, ["a", "a"]);
  run(2);
  queue.drop();
  run(8);
  assert.deepEqual(shown, ["a", "a"]);
});

test("a line stays three to six seconds, or as long as its recording", () => {
  assert.deepEqual([radioHold("收到。"), radioHold("字".repeat(60))], [RADIO.hold.min, RADIO.hold.max]);
  assert.ok(radioHold("字".repeat(20)) > RADIO.hold.min && radioHold("字".repeat(20)) < RADIO.hold.max);
  const { cleared, run } = desk([line("a", "boss")]);
  run(2);
  run(9, { events: [{ type: "boss-incoming" }], voice: "on" });
  assert.deepEqual(cleared, []);
  run(RADIO.tail + 0.2, { voice: "done" });
  assert.deepEqual(cleared, ["a"]);
});

test("a new run tells everything again and a resumed one skips what is past", () => {
  const lines = [line("a", "start"), line("b", "start+20"), line("c", "phase-2"), line("half", "half-2")];
  const { state, shown, run, queue } = desk(lines);
  run(5);
  Object.assign(state, { time: 0 });
  queue.reset(state);
  run(5);
  assert.deepEqual(shown, ["a", "a"]);
  Object.assign(state, { time: 60, phase: 1, objective: { kind: "hold", progress: 0.7 } });
  queue.reset(state);
  run(30);
  assert.deepEqual(shown, ["a", "a"]);
});

test("an English line stays by its own length and the panel names the speaker in the language of the line", () => {
  const boss = STAGE_LINES["stage-04"].radio.find((item) => item.cue === "boss");
  const english = spokenIn("en", boss);
  assert.ok(radioHold(english.text, "en") > RADIO.hold.min && radioHold(english.text, "en") < RADIO.hold.max);
  let hold = RADIO.hold.min;
  const cleared = [];
  const state = { phase: 0, time: 0, objective: null, beacon: null, gunboat: null };
  const queue = createRadioQueue({ lines: [line("a", "start")], hold: () => hold, onClear: () => cleared.push("a") });
  queue.reset(state);
  const run = (seconds) => {
    for (let t = 0; t < seconds - 1e-9; t += DT) queue.update(DT, { state });
  };
  run(RADIO.calm + 1);
  hold = RADIO.hold.max;
  run(RADIO.hold.min);
  assert.deepEqual(cleared, []);
  run(RADIO.hold.max - RADIO.hold.min);
  assert.deepEqual(cleared, ["a"]);
  const element = () => ({ dataset: {}, children: [], style: { setProperty() {} }, setAttribute() {}, append(...nodes) { this.children.push(...nodes); }, replaceChildren(...nodes) { this.children = nodes; } });
  const panel = createRadioPanel({ createElement: element }, element(), { element });
  const [, words] = panel.element.children;
  for (const [language, name] of [["zh", "魏大山 · 扳手"], ["en", "Wei Dashan · Wrench"], ["zh", "魏大山 · 扳手"]]) {
    const spoken = spokenIn(language, boss);
    panel.show(spoken);
    assert.deepEqual([words.lang, ...words.children.map((node) => node.textContent)], [language, name, spoken.text]);
  }
});
