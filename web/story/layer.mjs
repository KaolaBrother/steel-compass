import { ARENA_REGISTRY } from "../../slice/arenas/registry.mjs";
import { SCENE_SEEN } from "../arena/records.mjs";
import { createBackdrop } from "./backdrop.mjs";
import { spokenIn } from "./language.mjs";
import { CHAPTER_LINES, COMMON_LINES, EPILOGUE, PROLOGUE, STAGE_LINES } from "./lines.mjs";
import { createPortraits } from "./portraits.mjs";
import { createRadioPanel, createRadioQueue, radioHold } from "./radio.mjs";
import { createSceneView } from "./scene.mjs";
import { createStorySwitches } from "./settings.mjs";
import { VOICE, createOwnMix, createVoice } from "./voice.mjs";

export const STORY_LABELS = Object.freeze({ prologue: "序章", epilogue: "尾声", ending: "看结局", replay: "看剧情" });

const PROLOGUE_SCENE = Object.freeze({
  seen: `${SCENE_SEEN}prologue`,
  title: STORY_LABELS.prologue,
  lines: PROLOGUE,
  setting: Object.freeze({ land: "shore", hour: "moon", lit: true }),
});

const EPILOGUE_SCENE = Object.freeze({
  seen: `${SCENE_SEEN}epilogue`,
  title: STORY_LABELS.epilogue,
  lines: EPILOGUE,
  setting: Object.freeze({ land: "home", hour: "moon", lit: true }),
});

export function stageScenes(entry, registry = ARENA_REGISTRY) {
  const { id } = entry.stage;
  const lines = STAGE_LINES[id];
  if (lines === undefined) return { opening: [], closing: [] };
  const last = registry.at(-1).stage.id === id;
  const scene = (name, lit) => ({ seen: `${SCENE_SEEN}${id}:${name}`, title: entry.title, lines: lines[name], setting: { land: entry.chapter, hour: entry.hour, lit } });
  return { opening: [scene("open", false)], closing: [scene("close", last), ...(last ? [EPILOGUE_SCENE] : [])] };
}

export function createStoryLayer({ document, records, mix = null, onTalk = () => {}, stage = null, registry = ARENA_REGISTRY }) {
  const window = document.defaultView;
  const own = mix === null ? createOwnMix() : null;
  const spoken = (line) => spokenIn(records.language(), line);
  const voice = createVoice({ mix: mix ?? own.mix, base: VOICE.bases[records.language()], on: records.voice(), gain: own === null ? VOICE.battle : VOICE.gain, onSpeak: onTalk });
  const portraits = createPortraits({ document });
  const view = createSceneView({
    document,
    voice,
    portraits,
    backdrop: createBackdrop(),
    calmMotion: () => window.matchMedia("(prefers-reduced-motion: reduce)").matches,
  });
  const radio = stage === null || STAGE_LINES[stage] === undefined ? null : [...STAGE_LINES[stage].radio, ...Object.entries(COMMON_LINES).map(([cue, line]) => ({ ...line, cue }))];
  const panel = radio === null ? null : createRadioPanel(document, document.body, portraits);
  let aired = null;
  const queue = radio === null ? null : createRadioQueue({
    lines: radio,
    hold: (line) => radioHold(spoken(line).text, records.language()),
    onShow(line) {
      aired = line;
      panel.show(spoken(line));
      voice.say(line.id);
    },
    onClear() {
      aired = null;
      panel.hide();
      voice.stop();
    },
  });

  if (own !== null) {
    for (const type of ["pointerdown", "keydown"]) window.addEventListener(type, own.unlock, true);
    document.addEventListener("visibilitychange", () => own.setBackgrounded(document.visibilityState === "hidden"));
  }

  const switches = {
    voice: { read: () => records.voice(), write: (on) => voice.setOn(records.setVoice(on)) },
    dialogue: {
      read: () => records.dialogue(),
      write(on) {
        if (!records.setDialogue(on)) queue?.hush();
      },
    },
    language: {
      read: () => records.language(),
      write(language) {
        voice.setBase(VOICE.bases[records.setLanguage(language)]);
        if (aired !== null) panel.show(spoken(aired));
      },
    },
  };

  function show([scene, ...more], done, stay = false) {
    view.play({ ...scene, lines: scene.lines.map(spoken), stay: stay || more.length > 0 }, () => {
      records.markSeen(scene.seen);
      if (more.length > 0) show(more, done, stay);
      else done();
    });
  }

  function script(scenes, stay = false) {
    const fresh = records.dialogue() ? scenes.filter((scene) => !records.seen(scene.seen)) : [];
    return fresh.length === 0 ? null : (done) => show(fresh, done, stay);
  }

  function ofStage(entry) {
    return stageScenes(entry, registry);
  }

  return {
    settings: createStorySwitches(document, { read: (key) => switches[key].read(), onChange: (key, on) => switches[key].write(on) }),
    scripts: {
      chapter: (entry) => script(entry.stage.id === registry[0].stage.id ? [PROLOGUE_SCENE] : []),
      opening(entry) {
        voice.stop();
        return script(ofStage(entry).opening);
      },
      closing: (entry) => script(ofStage(entry).closing, true),
    },
    prologue(entry, done) {
      const play = script(entry.stage.id === registry[0].stage.id ? [PROLOGUE_SCENE] : [], true);
      if (play === null) done();
      else play(done);
    },
    replayPrologue: () => show([PROLOGUE_SCENE], () => {}),
    replay(entry) {
      const { opening, closing } = ofStage(entry);
      show([...opening, ...closing], () => {});
    },
    unseenClosing: (entry) => script(ofStage(entry).closing) !== null,
    hasScenes: (entry) => STAGE_LINES[entry.stage.id] !== undefined,
    chapterCard(chapter) {
      const line = CHAPTER_LINES[chapter.id];
      if (line === undefined || !records.dialogue()) return chapter;
      voice.say(line.id);
      return { ...chapter, line: spoken(line).text };
    },
    talking: () => voice.snapshot().speaking,
    onAir: () => aired !== null,
    setMuted: voice.setMuted,
    reset: (state) => queue?.reset(state),
    frame(seconds, { screen, state, events, hint, busy }) {
      voice.setPaused(screen === "paused" || screen === "pick");
      const heard = voice.step();
      if (queue === null || screen !== "play") return;
      if (state.outcome !== null || !records.dialogue()) {
        queue.hush();
        return;
      }
      if (hint) queue.drop();
      queue.update(seconds, { state, events, busy: hint || busy, voice: heard });
    },
    snapshot: () => ({ scene: view.snapshot(), radio: queue?.snapshot() ?? null, voice: voice.snapshot() }),
  };
}
