import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import test from "node:test";

import { CHAPTERS } from "../slice/arenas/chapters.mjs";
import { ARENA_REGISTRY } from "../slice/arenas/registry.mjs";
import { ARENA_RECORDS, CHAPTER_SEEN, SCENE_SEEN, createArenaRecords } from "./arena/records.mjs";
import { LAMP_CHANGES, backdropSvg } from "./story/backdrop.mjs";
import { CAST } from "./story/cast.mjs";
import { stageScenes } from "./story/layer.mjs";
import { spokenIn } from "./story/language.mjs";
import { LINES_EN } from "./story/lines-en.mjs";
import { CHAPTER_LINES, COMMON_LINES, EPILOGUE, PROLOGUE, STAGE_LINES, storyLines } from "./story/lines.mjs";
import { CAST_COLOURS, readPortraitManifest, silhouetteSvg } from "./story/portraits.mjs";
import { RADIO_CUES, readCue } from "./story/radio.mjs";
import { VOICE, readVoiceManifest } from "./story/voice.mjs";

const read = (path) => JSON.parse(readFileSync(new URL(path, import.meta.url), "utf8"));

test("every line has its own id, a known speaker and a face of that speaker", () => {
  const lines = storyLines();
  assert.equal(new Set(lines.map((line) => line.id)).size, lines.length);
  for (const { id, who, face, text } of lines) {
    assert.match(id, /^[a-z0-9-]+$/);
    assert.ok(CAST[who], `${id} is spoken by ${who}`);
    assert.ok(CAST[who].faces.includes(face), `${id} shows ${who} ${face}`);
    assert.ok(text.trim().length > 0, id);
  }
});

test("every line and every speaker has English words", () => {
  const lines = storyLines();
  assert.deepEqual(Object.keys(LINES_EN), lines.map((line) => line.id));
  for (const line of lines) {
    const english = spokenIn("en", line);
    for (const text of [english.name, english.call, english.text]) assert.match(text, /^[\w …“”'’,.?!:-]+$/, line.id);
    assert.ok(english.text.length <= 120, line.id);
    assert.deepEqual([english.id, english.who, english.face, english.cue], [line.id, line.who, line.face, line.cue]);
    const chinese = spokenIn("zh", line);
    assert.deepEqual([chinese.name, chinese.call, chinese.text], [CAST[line.who].name, CAST[line.who].call, line.text]);
  }
});

test("every stage and chapter in the registry has its lines", () => {
  for (const { stage } of ARENA_REGISTRY) {
    const lines = STAGE_LINES[stage.id];
    assert.ok(lines, `${stage.id} has lines`);
    for (const part of ["open", "radio", "close"]) assert.ok(lines[part].length > 0, `${stage.id} ${part}`);
  }
  for (const { id } of CHAPTERS) assert.ok(CHAPTER_LINES[id], id);
});

test("every radio cue in the script is one the page knows", () => {
  const used = [...Object.values(STAGE_LINES).flatMap((stage) => stage.radio.map((line) => line.cue)), ...Object.keys(COMMON_LINES)];
  for (const cue of used) assert.notEqual(readCue(cue), null, cue);
  for (const name of Object.keys(RADIO_CUES)) assert.ok(used.some((cue) => readCue(cue).name === name), `${name} is used`);
  for (const cue of ["", "nothing", "boss+5", "start+", "toString"]) assert.equal(readCue(cue), null, cue);
});

test("a stage opens with its own scene and the last one ends with the epilogue", () => {
  const seen = new Set();
  for (const entry of ARENA_REGISTRY) {
    const { opening, closing } = stageScenes(entry);
    const last = entry === ARENA_REGISTRY.at(-1);
    assert.deepEqual(opening.map((scene) => scene.lines), [STAGE_LINES[entry.stage.id].open]);
    assert.deepEqual(closing.map((scene) => scene.lines), last ? [STAGE_LINES[entry.stage.id].close, EPILOGUE] : [STAGE_LINES[entry.stage.id].close]);
    for (const scene of [...opening, ...closing]) {
      assert.ok(scene.seen.startsWith(SCENE_SEEN) && scene.seen.length <= 64 && !seen.has(scene.seen), scene.seen);
      seen.add(scene.seen);
    }
  }
  assert.deepEqual(stageScenes({ stage: { id: "nowhere" } }), { opening: [], closing: [] });
});

test("every chapter and hour paints a whole backdrop with a lighthouse", () => {
  const settings = [{ land: "shore", hour: "moon" }, { land: "home", hour: "moon" }, ...ARENA_REGISTRY.map(({ chapter, hour }) => ({ land: chapter, hour }))];
  for (const setting of settings) {
    const svg = backdropSvg(setting);
    assert.doesNotMatch(svg, /NaN|undefined|https?:/);
    assert.equal(svg.match(/class="story-tower"/g).length, setting.land === "shore" ? 5 : 1);
    assert.equal(svg, backdropSvg(setting));
  }
  const shore = backdropSvg({ land: "shore", hour: "moon" });
  const waterline = Number(shore.match(/<g class="story-near"><rect x="-60" y="(\d+)"/)[1]);
  for (const [, y, s] of shore.matchAll(/class="story-tower"[^>]*translate\(\S+ (\S+)\) scale\((\S+)\)/g)) assert.ok(Number(y) + 60 * Number(s) >= waterline, `a tower base at ${y} reaches the sea`);
  const ids = new Set(storyLines().map((line) => line.id));
  for (const id of Object.keys(LAMP_CHANGES)) assert.ok(ids.has(id), id);
  assert.ok(PROLOGUE.some((line) => LAMP_CHANGES[line.id] === false));
});

test("every character has a drawn figure with the callsign", () => {
  for (const [who, { call }] of Object.entries(CAST)) {
    const svg = silhouetteSvg(who);
    assert.ok(svg.includes(call) && svg.includes(CAST_COLOURS[who]));
    assert.doesNotMatch(svg, /NaN|undefined/);
  }
  assert.equal(new Set(Object.values(CAST_COLOURS)).size, Object.keys(CAST).length);
});

test("the portrait manifest lists only files that ship and names the script uses", () => {
  const portraits = readPortraitManifest(read("./story/portraits/manifest.json"));
  const known = new Set(Object.entries(CAST).flatMap(([who, { faces }]) => faces.map((face) => `${who}-${face}`)));
  assert.deepEqual([...portraits.faces].sort(), [...known].sort());
  for (const face of portraits.faces) {
    assert.ok(existsSync(new URL(`./story/portraits/${face}.${portraits.format}`, import.meta.url)), face);
  }
  assert.equal(readPortraitManifest({ format: "webp" }), null);
});

test("the voice manifest of each language lists a shipped recording of every line, made from its words", () => {
  const ids = storyLines().map((line) => line.id).sort();
  const words = (value) => value.replace(/[^\p{L}\p{N}]/gu, "");
  for (const [language, base] of Object.entries(VOICE.bases)) {
    const voice = readVoiceManifest(read(`${base}manifest.json`));
    const { files, voices } = read(`${base}provenance.json`);
    assert.equal(new Set(Object.values(voices)).size, Object.keys(CAST).length, language);
    for (const line of storyLines()) {
      const { id, who } = line;
      assert.ok(files[id], `${language} ${id} is recorded`);
      assert.equal(words(files[id].sent.replace(/\[[^\]]*\]/g, "")), words(spokenIn(language, line).text), `${language} ${id}`);
      assert.equal(files[id].who, who, `${language} ${id}`);
    }
    assert.deepEqual(Object.keys(voice.lines).sort(), ids);
    for (const [id, { duration, gain }] of Object.entries(voice.lines)) {
      assert.ok(existsSync(new URL(`${base}${id}.${voice.format}`, import.meta.url)), `${language} ${id}`);
      assert.ok(duration > 0.5 && duration < 15, `${language} ${id}`);
      assert.ok(gain > 0.5 && gain < 5.5, `${language} ${id}`);
    }
  }
  assert.equal(readVoiceManifest(null), null);
  assert.equal(readVoiceManifest({ format: "../mp3", lines: {} }), null);
});

function memoryStorage(entries = {}) {
  const data = new Map(Object.entries(entries));
  return { getItem: (key) => data.get(key) ?? null, setItem: (key, value) => data.set(key, value), removeItem: (key) => data.delete(key) };
}

test("the switches and the scenes seen are kept, and a new story shows its scenes again", () => {
  const storage = memoryStorage();
  const open = () => createArenaRecords({ storage, session: memoryStorage() });
  const records = open();
  assert.deepEqual([records.dialogue(), records.voice()], [true, true]);
  assert.equal(records.setVoice("soft"), "soft");
  assert.equal(open().voice(), "soft");
  assert.equal(records.setVoice(false), false);
  assert.equal(records.setDialogue(false), false);
  assert.equal(records.language(), "zh");
  assert.equal(records.setLanguage("en"), "en");
  assert.equal(open().language(), "en");
  records.markSeen(`${SCENE_SEEN}prologue`);
  records.markSeen(`${CHAPTER_SEEN}old-town`);
  records.markSeen("move");
  const again = open();
  assert.deepEqual([again.dialogue(), again.voice(), again.language(), again.seen(`${SCENE_SEEN}prologue`)], [false, false, "en", true]);
  again.restartStory();
  assert.deepEqual([again.seen(`${SCENE_SEEN}prologue`), again.seen(`${CHAPTER_SEEN}old-town`), again.seen("move")], [false, false, true]);
});

test("a save from before the story layer keeps everything, has both switches on and speaks Chinese", () => {
  const old = { v: ARENA_RECORDS.version, passed: ["stage-01"], story: "stage-02", stages: { "stage-01": { stars: 2, bestScore: 900, bestTime: 80, medals: [], build: [] } }, seen: { move: true }, quality: "low" };
  const records = createArenaRecords({ storage: memoryStorage({ [ARENA_RECORDS.key]: JSON.stringify(old) }), session: memoryStorage() });
  assert.deepEqual([records.dialogue(), records.voice(), records.language(), records.quality(), records.story().entry.stage.id, records.seen("move")], [true, true, "zh", "low", "stage-02", true]);
  assert.equal(records.setLanguage("fr"), "zh");
});
