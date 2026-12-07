import { PICKUP_ICONS, iconSvg } from "./icons.mjs";
import { bossName } from "./ui-kit.mjs";

export const HUD_BAND = Object.freeze({ landscape: 48, portrait: 56 });
export const FRAME_OBSTACLE_SELECTORS = Object.freeze([".hud-band", "#pad", "#fire", "#special [data-action]"]);
export const THREAT_SECONDS = 2.4;
export const POP_SECONDS = 0.45;
export const ANNOUNCE_SECONDS = 2;

const LIFE_ICON_LIMIT = 3;
const BUFF_KINDS = Object.freeze(["respawn", "invincibility", "rapid-fire", "eagle-ward", "freeze-enemies", "heavy-shell"]);
const PICKUP_ABILITIES = Object.freeze({ "missile-strike": "missileStrike", "air-support": "airSupport" });
const THREAT_SIDES = Object.freeze(["north", "west", "east"]);

export function frameObstacles(doc) {
  return FRAME_OBSTACLE_SELECTORS
    .flatMap((selector) => [...doc.querySelectorAll(selector)])
    .map((element) => element.getBoundingClientRect())
    .filter((rect) => rect.width > 0 && rect.height > 0)
    .map((rect) => ({ x: rect.left, y: rect.top, w: rect.width, h: rect.height }));
}

export function createHud(parent, { labels, doc = globalThis.document, target = globalThis.window } = {}) {
  const written = new WeakMap();

  function write(element, key, value, apply) {
    let cache = written.get(element);
    if (cache === undefined) {
      cache = new Map();
      written.set(element, cache);
    }
    if (cache.get(key) === value) return;
    cache.set(key, value);
    apply(value);
  }

  const text = (element, value) => write(element, "text", String(value), (next) => {
    element.textContent = next;
  });
  const attr = (element, name, value) => write(element, name, String(value), (next) => element.setAttribute(name, next));
  const show = (element, visible) => write(element, "hidden", !visible, (next) => {
    element.hidden = next;
  });
  const css = (element, name, value) => write(element, name, String(value), (next) => element.style.setProperty(name, next));

  function node(host, className, tag = "span") {
    const element = doc.createElement(tag);
    element.className = className;
    host.append(element);
    return element;
  }

  function icon(host, name, className = "hud-icon") {
    const element = node(host, className);
    element.innerHTML = iconSvg(name);
    element.setAttribute("aria-hidden", "true");
    return element;
  }

  const band = node(parent, "hud-band", "div");
  const left = node(band, "hud-group hud-left", "div");
  const stage = node(left, "hud-stage");
  stage.setAttribute("role", "img");
  const vitals = node(left, "hud-vitals", "div");
  const lives = node(vitals, "hud-lives");
  lives.setAttribute("role", "img");
  const lifeIcons = Array.from({ length: LIFE_ICON_LIMIT }, () => icon(lives, "tank", "hud-life"));
  const lifeCount = node(lives, "hud-life-count");
  const health = node(vitals, "hud-health");
  health.setAttribute("role", "img");
  const healthPips = [];
  const eagle = icon(left, "eagle", "hud-eagle");

  const centre = node(band, "hud-group hud-centre", "div");
  const enemies = node(centre, "hud-enemies", "div");
  enemies.setAttribute("role", "img");
  const enemyPips = [];
  const bossLabel = node(centre, "hud-boss-name");

  const right = node(band, "hud-group hud-right", "div");
  const scoreWrap = node(right, "hud-score-wrap", "div");
  const chain = node(scoreWrap, "hud-chain");
  const score = node(scoreWrap, "hud-score");
  const actions = node(right, "hud-actions", "div");

  const bossBar = node(band, "hud-boss", "div");
  bossBar.setAttribute("role", "img");
  let bossSegments = [];
  let bossShape = "";

  const buffs = node(parent, "hud-buffs", "div");
  const buffChips = new Map(BUFF_KINDS.map((kind) => {
    const chip = node(buffs, "hud-buff");
    chip.setAttribute("data-kind", kind);
    icon(chip, PICKUP_ICONS[kind] ?? "retry");
    const count = node(chip, "hud-buff-count");
    show(chip, false);
    show(count, false);
    return [kind, { chip, count }];
  }));

  const abilities = node(parent, "hud-abilities", "div");
  const abilityChips = new Map();

  const edges = new Map(THREAT_SIDES.map((side) => {
    const edge = node(parent, "hud-edge", "div");
    edge.setAttribute("data-side", side);
    edge.setAttribute("aria-hidden", "true");
    return [side, edge];
  }));

  const live = node(parent, "hud-live", "div");
  live.setAttribute("role", "status");
  live.setAttribute("aria-live", "polite");

  let targetScore = 0;
  let shownScore = 0;
  let lastHealth = null;
  let threat = null;
  let announceLeft = 0;
  const pending = [];
  const pops = new Map();

  target?.addEventListener("pickup-collected", (event) => {
    if (event.detail?.type) pending.push(event.detail.type);
  });

  function announce(message) {
    text(live, message);
    announceLeft = ANNOUNCE_SECONDS;
  }

  function renderLives(model) {
    const compact = model.lives > LIFE_ICON_LIMIT;
    const shown = compact ? 1 : model.lives;
    lifeIcons.forEach((element, index) => show(element, index < shown));
    show(lifeCount, compact);
    if (compact) text(lifeCount, `×${model.lives}`);
    attr(lives, "data-danger", model.livesDanger);
    attr(lives, "aria-label", `${labels.lives} ${model.lives}`);
  }

  function renderHealth(model) {
    while (healthPips.length < model.maxHealth) healthPips.push(node(health, "hud-pip"));
    healthPips.forEach((pip, index) => attr(pip, "data-filled", index < model.health));
    attr(health, "data-low", model.health === 1);
    attr(health, "aria-label", `${labels.health} ${model.health}`);
    if (model.health === 1 && lastHealth !== null && lastHealth > 1) announce(labels.alertHealth);
    lastHealth = model.health;
  }

  function renderEnemies(model) {
    while (enemyPips.length < model.enemyTotal) {
      const pip = node(enemies, "hud-enemy");
      icon(pip, "enemy-tank");
      icon(pip, "crown", "hud-crown");
      enemyPips.push(pip);
    }
    const spent = model.enemyTotal - model.enemies;
    enemyPips.forEach((pip, index) => {
      show(pip, index < model.enemyTotal);
      attr(pip, "data-spent", index < spent);
      attr(pip, "data-boss", model.bossPip && index === model.enemyTotal - 1);
    });
    css(enemies, "--columns", Math.max(1, Math.ceil(model.enemyTotal / 2)));
    attr(enemies, "aria-label", `${labels.enemies} ${model.enemies}`);
  }

  function renderBoss(boss) {
    show(bossBar, boss !== null);
    show(bossLabel, boss !== null);
    if (boss === null) return;
    const name = bossName(boss.name);
    text(bossLabel, name);
    attr(bossBar, "aria-label", name);
    attr(bossBar, "data-encounter", boss.encounter);
    attr(bossBar, "data-cue", boss.phaseCue);
    const shape = boss.segments.map((segment) => segment.size).join(",");
    if (shape !== bossShape) {
      bossShape = shape;
      bossBar.textContent = "";
      bossSegments = boss.segments.map((segment) => {
        const element = node(bossBar, "hud-boss-segment");
        css(element, "--size", segment.size);
        return { element, fill: node(element, "hud-boss-fill") };
      });
    }
    boss.segments.forEach((segment, index) => css(bossSegments[index].fill, "--fill", segment.fill));
  }

  function renderAbilities(list) {
    for (const entry of list) {
      let chip = abilityChips.get(entry.ability);
      if (chip === undefined) {
        const element = node(abilities, "hud-ability", "div");
        element.setAttribute("data-ability", entry.ability);
        element.setAttribute("role", "img");
        icon(element, entry.icon);
        const charges = node(element, "hud-charges");
        const pips = Array.from({ length: entry.max }, () => node(charges, "hud-pip"));
        text(node(element, "hud-key", "kbd"), entry.key);
        chip = { element, pips };
        abilityChips.set(entry.ability, chip);
      }
      chip.pips.forEach((pip, index) => attr(pip, "data-filled", index < entry.count));
      attr(chip.element, "data-usable", entry.usable);
      attr(chip.element, "aria-label", `${entry.name} ${entry.count}`);
    }
  }

  function renderBuffs(list) {
    const active = new Map(list.map((buff) => [buff.kind, buff]));
    for (const [kind, { chip, count }] of buffChips) {
      const buff = active.get(kind);
      show(chip, buff !== undefined);
      if (buff === undefined) continue;
      css(chip, "--left", buff.ratio);
      show(count, buff.count > 0);
      if (buff.count > 0) text(count, buff.count);
    }
  }

  function render(model) {
    text(stage, model.stage);
    attr(stage, "aria-label", model.stageLabel);
    renderLives(model);
    renderHealth(model);
    renderEnemies(model);
    targetScore = model.score;
    if (targetScore < shownScore) shownScore = targetScore;
    text(score, shownScore);
    show(chain, model.chain > 0);
    if (model.chain > 0) {
      text(chain, `×${model.chain}`);
      attr(chain, "aria-label", `${labels.chain} ${model.chain}`);
    }
    renderBoss(model.boss);
    renderAbilities(model.abilities);
    renderBuffs(model.buffs);
  }

  function popTarget(type) {
    if (type === "extra-life") return lives;
    if (type in PICKUP_ABILITIES) return abilityChips.get(PICKUP_ABILITIES[type])?.element;
    return buffChips.get(type)?.chip;
  }

  function showThreat() {
    attr(eagle, "data-alert", threat !== null);
    for (const [side, edge] of edges) attr(edge, "data-on", threat?.side === side);
  }

  function update(dt, events = []) {
    for (const [element, remaining] of pops) {
      const next = remaining - dt;
      if (next > 0) {
        pops.set(element, next);
      } else {
        pops.delete(element);
        attr(element, "data-pop", false);
      }
    }
    for (const type of pending.splice(0)) {
      const element = popTarget(type);
      if (!element) continue;
      pops.set(element, POP_SECONDS);
      attr(element, "data-pop", true);
      announce(labels.alertPickup);
    }
    if (threat !== null) {
      threat.remaining -= dt;
      if (threat.remaining <= 0) {
        threat = null;
        showThreat();
      }
    }
    for (const event of events) {
      if (event.type !== "eagle-threatened") continue;
      threat = { side: event.side, remaining: THREAT_SECONDS };
      showThreat();
      announce(labels.alertEagle);
    }
    if (announceLeft > 0) {
      announceLeft -= dt;
      if (announceLeft <= 0) text(live, "");
    }
    if (shownScore !== targetScore) {
      const gap = targetScore - shownScore;
      shownScore += Math.min(gap, Math.max(1, Math.ceil(gap * Math.min(1, dt * 10))));
      text(score, shownScore);
    }
  }

  function bind() {
    pending.length = 0;
    for (const element of pops.keys()) attr(element, "data-pop", false);
    pops.clear();
    threat = null;
    showThreat();
    announceLeft = 0;
    text(live, "");
    shownScore = targetScore;
    text(score, shownScore);
  }

  show(bossBar, false);
  show(bossLabel, false);
  show(chain, false);

  return { band, actions, render, update, bind };
}
