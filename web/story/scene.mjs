import { CAST } from "./cast.mjs";
import { CAST_COLOURS } from "./portraits.mjs";

export const SCENE = Object.freeze({ typing: 34, rest: 0.7, fade: 0.32, maxFrame: 0.1 });

export const SCENE_LABELS = Object.freeze({ title: "剧情", skip: "跳过", next: "继续" });

const PAD = Object.freeze({ advance: 0, skip: 1 });

export function createSceneSteps(lines, { typing = SCENE.typing, rest = SCENE.rest } = {}) {
  let index = 0;
  let shown = 0;
  let quiet = 0;

  function length() {
    return [...lines[index].text].length;
  }

  function next() {
    index += 1;
    shown = 0;
    quiet = 0;
  }

  function over() {
    return index >= lines.length;
  }

  return {
    over,
    line: () => (over() ? null : lines[index]),
    index: () => index,
    shown: () => (over() ? 0 : Math.floor(shown)),
    typed: () => over() || shown >= length(),
    finish() {
      if (!over()) shown = length();
    },
    update(dt, voice = "none") {
      if (over()) return;
      shown = Math.min(length(), shown + dt * typing);
      quiet = voice === "done" && shown >= length() ? quiet + dt : 0;
      if (quiet >= rest) next();
    },
    advance() {
      if (over()) return;
      if (shown < length()) shown = length();
      else next();
    },
    skip() {
      index = lines.length;
    },
  };
}

export function createSceneView({ document, window = document.defaultView, voice, portraits, backdrop, calmMotion = () => false }) {
  function make(parent, className, tag = "div", text = null) {
    const node = document.createElement(tag);
    node.className = className;
    if (text !== null) node.textContent = text;
    parent.append(node);
    return node;
  }

  const root = document.createElement("section");
  root.className = "story ui-root";
  root.hidden = true;
  root.setAttribute("role", "dialog");
  root.setAttribute("aria-modal", "true");
  root.setAttribute("aria-label", SCENE_LABELS.title);
  const back = make(root, "story-back");
  const figures = Object.fromEntries(["own", "foe"].map((side) => {
    const node = make(root, "story-figure");
    node.dataset.side = side;
    node.hidden = true;
    return [side, { node, who: null, face: null }];
  }));
  const place = make(root, "story-place", "p");
  const box = make(root, "story-box");
  box.setAttribute("aria-hidden", "true");
  const who = make(box, "story-who", "p");
  const name = make(who, "story-name", "span");
  const call = make(who, "story-call", "span");
  const text = make(box, "story-text", "p");
  const typed = make(text, "", "span");
  const rest = make(text, "story-rest", "span");
  const dots = make(box, "story-dots");
  make(box, "story-next", "span");
  const spoken = make(root, "story-spoken", "p");
  spoken.setAttribute("aria-live", "polite");
  const tap = make(root, "story-tap");
  tap.tabIndex = 0;
  tap.setAttribute("role", "button");
  tap.setAttribute("aria-label", SCENE_LABELS.next);
  const skip = make(root, "button story-skip", "button", SCENE_LABELS.skip);
  skip.type = "button";
  skip.dataset.control = "story-skip";
  document.body.append(root);

  let run = null;
  let silent = false;
  let locked = false;
  let returnTo = null;

  function face(side, line) {
    const figure = figures[side];
    if (figure.who === line.who && figure.face === line.face) return;
    const entering = figure.who !== line.who;
    Object.assign(figure, { who: line.who, face: line.face });
    figure.node.replaceChildren(portraits.element(line.who, line.face));
    figure.node.dataset.who = line.who;
    figure.node.hidden = false;
    if (!entering) return;
    figure.node.classList.remove("story-enter");
    void figure.node.offsetWidth;
    figure.node.classList.add("story-enter");
  }

  function open(line) {
    const person = CAST[line.who];
    face(person.side, line);
    root.dataset.side = person.side;
    root.style.setProperty("--who", CAST_COLOURS[line.who]);
    for (const [side, { node }] of Object.entries(figures)) node.dataset.speaking = String(side === person.side);
    box.lang = line.lang;
    spoken.lang = line.lang;
    name.textContent = line.name;
    call.textContent = line.call;
    spoken.textContent = `${line.name}：${line.text}`;
    [...dots.children].forEach((dot, k) => {
      dot.dataset.on = String(k <= run.steps.index());
    });
    backdrop.follow(back, line.id);
    voice.say(line.id);
    if (calmMotion()) run.steps.finish();
  }

  function paint() {
    const { steps } = run;
    const line = steps.line();
    if (line !== run.line) {
      run.line = line;
      run.count = -1;
      if (line !== null) open(line);
    }
    if (line === null) {
      finish();
      return;
    }
    const count = steps.shown();
    if (count !== run.count) {
      run.count = count;
      const letters = [...line.text];
      typed.textContent = letters.slice(0, count).join("");
      rest.textContent = letters.slice(count).join("");
    }
    box.dataset.typed = String(steps.typed());
  }

  function finish() {
    if (run === null || run.closing) return;
    run.closing = true;
    const { done, stay } = run;
    voice.stop();
    root.dataset.closing = "true";
    window.setTimeout(() => {
      run = null;
      if (!stay) close();
      done();
    }, SCENE.fade * 1000);
  }

  function close() {
    window.removeEventListener("keydown", onKey, true);
    root.hidden = true;
    returnTo?.focus?.({ preventScroll: true });
    returnTo = null;
  }

  function press() {
    if (run === null || run.closing) return;
    if (locked && !run.held) {
      run.held = true;
      run.steps.finish();
    } else {
      run.steps.advance();
    }
    locked = false;
    paint();
  }

  function leave() {
    if (run === null || run.closing) return;
    run.steps.skip();
    paint();
  }

  function onKey(event) {
    if (run === null || event.ctrlKey || event.metaKey || event.altKey) return;
    if (event.code === "Tab") {
      event.preventDefault();
      (document.activeElement === skip ? tap : skip).focus();
      return;
    }
    const forward = event.code === "Space" || event.code === "Enter" || event.code === "NumpadEnter";
    if (!forward && event.code !== "Escape") return;
    if (forward && document.activeElement === skip) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    if (event.repeat) return;
    if (!forward) {
      leave();
      return;
    }
    locked = silent;
    press();
  }

  function pollPads() {
    const held = { advance: false, skip: false };
    for (const pad of window.navigator.getGamepads?.() ?? []) {
      if (!pad?.connected) continue;
      for (const [action, index] of Object.entries(PAD)) held[action] ||= pad.buttons[index]?.pressed === true;
    }
    const before = run.pad;
    run.pad = held;
    if (before === null) return;
    if (before.skip && !held.skip) leave();
    else if (before.advance && !held.advance) press();
  }

  function frame(now) {
    if (run === null || run.closing) return;
    const dt = Math.min(SCENE.maxFrame, Math.max(0, (now - run.last) / 1000));
    run.last = now;
    run.steps.update(dt, voice.step());
    silent = voice.locked();
    pollPads();
    if (run !== null && !run.closing) paint();
    window.requestAnimationFrame(frame);
  }

  tap.addEventListener("pointerdown", () => {
    locked = silent;
  });
  tap.addEventListener("click", press);
  skip.addEventListener("click", leave);
  window.addEventListener("pageshow", (event) => {
    if (event.persisted && run === null) close();
  });

  return {
    element: root,
    play({ lines, title, setting, stay = false }, done) {
      run = { steps: createSceneSteps(lines), done, stay, held: false, line: undefined, count: -1, pad: null, last: window.performance.now(), closing: false };
      silent = false;
      locked = false;
      portraits.preload(lines);
      for (const line of lines) voice.load(line.id);
      for (const figure of Object.values(figures)) {
        Object.assign(figure, { who: null, face: null });
        figure.node.hidden = true;
        figure.node.replaceChildren();
      }
      place.textContent = title;
      dots.replaceChildren(...lines.map(() => document.createElement("i")));
      backdrop.draw(back, setting, lines[0].id);
      delete root.dataset.closing;
      if (root.hidden) returnTo = document.activeElement;
      root.hidden = false;
      window.addEventListener("keydown", onKey, true);
      tap.focus({ preventScroll: true });
      paint();
      window.requestAnimationFrame(frame);
    },
    snapshot: () => (run === null ? null : { line: run.line?.id ?? null, index: run.steps.index(), typed: run.steps.typed(), closing: run.closing }),
  };
}
