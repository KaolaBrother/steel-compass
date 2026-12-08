import { Group, Mesh, MeshStandardMaterial } from "@vrpai/sdk";
import { FLASH_STRENGTH, FLASH_TIME, prefersReducedMotion } from "./feel.mjs";
import { uv2BoxGeometry } from "./fx-cards.mjs";
import { iconSvg } from "./icons.mjs";
import { ENEMY_LOOKS } from "./stage-flow.mjs";

export const DUEL_FX_CAP = Object.freeze({ sparks: 8 });
export const DUEL_BAND_NAME = Object.freeze({
  guard: "桥头守卫",
  marshal: "导弹元帅",
  crown: "城堡王冠",
});

const WEAK_GOLD = 0xffc845;
const SPARK = Object.freeze({ life: 0.38, s0: 0.45, s1: 2.3, opacity: 0.95, rise: 0.9 });
const ICON_LIFT = 2.62;
const ICON_BOB = 0.14;
const BREAK_PULSE = Object.freeze({ color: [1, 0.78, 0.25], intensity: 30, range: 7.5, duration: 0.35, priority: 7 });

function bossLabel(encounter) {
  return DUEL_BAND_NAME[encounter] ?? ENEMY_LOOKS[encounter]?.name ?? String(encounter ?? "");
}

function waveBossUnit(wave) {
  const roster = wave?.encounter?.roster;
  if (!Array.isArray(roster) || !(wave.remaining > 0)) return null;
  const entry = roster[roster.length - wave.remaining];
  return typeof entry === "string" ? entry : entry?.unit ?? null;
}

function isBossSpawn(event) {
  return event?.type === "enemy-spawned" && (event.variant === "boss" || typeof event.encounter === "string");
}

function exclamationParts() {
  return [
    { geometry: uv2BoxGeometry(0.2, 0.62, 0.2), y: 0.31 },
    { geometry: uv2BoxGeometry(0.2, 0.2, 0.2), y: -0.24 },
  ];
}

export function createDuelFx(scene, options = {}) {
  if (!scene) throw new Error("createDuelFx needs a scene");
  const groundTop = options.groundTop ?? 0;
  const enemies = options.enemies ?? new Map();
  const eagleHq = options.eagleHq ?? null;
  const lightPool = options.lightPool ?? null;
  const host = options.host ?? null;
  const doc = options.doc ?? globalThis.document;
  const isReducedMotion = typeof options.isReducedMotion === "function" ? options.isReducedMotion : prefersReducedMotion;
  const stats = { warnings: 0, entrances: 0, weakOpens: 0, weakCloses: 0, breaks: 0, finales: 0, weakHits: 0, sparks: 0, pulses: 0 };
  let time = 0;
  let duel = freshDuel();
  let barEl = null;
  let duelFill = null;
  let barState = null;
  let bandVisible = false;

  function freshDuel() {
    return { warning: null, entrance: null, weak: null, breakLeft: 0, finale: false, gateHeld: false };
  }

  const iconMaterial = new MeshStandardMaterial({
    color: 0xfff2b0,
    emissive: WEAK_GOLD,
    emissiveIntensity: 3,
    transparent: true,
    opacity: 0.96,
    roughness: 0.35,
  });
  const icon = new Group();
  icon.name = "fx:duel:weak-icon";
  for (const part of exclamationParts()) {
    const mesh = new Mesh(part.geometry, iconMaterial);
    mesh.position.y = part.y;
    mesh.visible = false;
    icon.add(mesh);
  }
  let iconAdded = false;
  let iconVisible = false;
  function setIconVisible(visible) {
    if (iconVisible === visible) return false;
    iconVisible = visible;
    for (const mesh of icon.children) mesh.visible = visible;
    return true;
  }
  function showIcon() {
    if (!iconAdded) {
      iconAdded = true;
      scene.add(icon);
    }
    return setIconVisible(true);
  }
  function hideIcon() {
    return setIconVisible(false);
  }

  const sparkMaterial = () => new MeshStandardMaterial({
    color: 0xfff0a6,
    emissive: WEAK_GOLD,
    emissiveIntensity: 3.6,
    transparent: true,
    opacity: SPARK.opacity,
    roughness: 0.4,
  });
  const sparkGeometry = uv2BoxGeometry(1, 1, 1);
  const sparks = [];

  function bossBar() {
    if (barEl === null && host && typeof host.querySelector === "function") {
      barEl = host.querySelector(".hud-boss") ?? false;
    }
    return barEl || null;
  }

  let band = null;
  let bandLabel = null;
  if (host && typeof doc?.createElement === "function") {
    band = doc.createElement("div");
    band.className = "duel-band";
    band.setAttribute("aria-hidden", "true");
    const before = doc.createElement("span");
    before.className = "duel-band-icon";
    before.innerHTML = iconSvg("warning", 30);
    bandLabel = doc.createElement("span");
    bandLabel.className = "duel-band-name";
    const after = doc.createElement("span");
    after.className = "duel-band-icon";
    after.innerHTML = iconSvg("warning", 30);
    band.append(before, bandLabel, after);
    band.hidden = true;
    host.append(band);
  }

  function showBand(encounter) {
    if (!band) return;
    band.setAttribute("data-encounter", encounter ?? "");
    bandLabel.textContent = bossLabel(encounter);
    if (band.hidden !== false) band.hidden = false;
    bandVisible = true;
  }

  function hideBand() {
    if (band && band.hidden !== true) band.hidden = true;
    bandVisible = false;
  }

  function setBarState(next) {
    if (barState === next) return;
    barState = next;
    const bar = bossBar();
    if (!bar) return;
    if (next === null) bar.removeAttribute("data-duel");
    else bar.setAttribute("data-duel", next);
  }

  function setDuelFill(next) {
    const value = next === null ? null : String(Math.max(0, Math.min(1, next)).toFixed(3));
    if (duelFill === value) return;
    duelFill = value;
    const bar = bossBar();
    if (!bar) return;
    bar.style.setProperty("--duel-fill", value ?? "1");
  }

  function breakSegment(phase) {
    const bar = bossBar();
    if (!bar || typeof bar.querySelectorAll !== "function") return;
    const segments = bar.querySelectorAll(".hud-boss-segment");
    const index = segments.length - phase;
    const segment = index >= 0 && index < segments.length ? segments[index] : null;
    if (segment) segment.setAttribute("data-broken", "true");
  }

  function model(id) {
    return enemies.get(id) ?? null;
  }

  function findEnemy(slice, id) {
    if (!slice || !Array.isArray(slice.enemies)) return null;
    return slice.enemies.find((enemy) => enemy.id === id && enemy.alive !== false) ?? null;
  }

  function spawnSpark(x, z) {
    let leaf = sparks.find((entry) => !entry.active);
    if (!leaf && sparks.length < DUEL_FX_CAP.sparks) {
      leaf = { mesh: new Mesh(sparkGeometry, sparkMaterial()), active: false, age: 0, vx: 0, vz: 0 };
      leaf.mesh.name = `fx:duel:spark:${sparks.length}`;
      leaf.mesh.visible = false;
      scene.add(leaf.mesh);
      sparks.push(leaf);
    }
    if (!leaf) {
      leaf = sparks.reduce((oldest, entry) => (entry.age > oldest.age ? entry : oldest), sparks[0]);
    }
    if (!leaf) return false;
    leaf.active = true;
    leaf.age = 0;
    const angle = stats.sparks * 2.3999632;
    leaf.vx = Math.cos(angle) * 0.5;
    leaf.vz = Math.sin(angle) * 0.5;
    leaf.mesh.position.set(x, groundTop + 1.05, z);
    leaf.mesh.rotation.set(0.4, angle, 0.7);
    leaf.mesh.material.opacity = SPARK.opacity;
    leaf.mesh.visible = true;
    stats.sparks += 1;
    return true;
  }

  function clearWeak() {
    const was = duel.weak;
    duel.weak = null;
    if (!was) return false;
    stats.weakCloses += 1;
    const target = model(was.enemy);
    return target?.setWeak?.(false) === true;
  }

  function applyWeak(on) {
    const target = duel.weak ? model(duel.weak.enemy) : null;
    return target?.setWeak?.(on) === true;
  }

  function releaseGate() {
    if (!duel.gateHeld) return false;
    duel.gateHeld = false;
    return eagleHq?.duelGateRelease?.() === true;
  }

  function handleEvent(event) {
    if (!event || typeof event.type !== "string") return false;
    switch (event.type) {
      case "boss-incoming":
        duel.warning = { encounter: event.encounter ?? null };
        stats.warnings += 1;
        showBand(duel.warning.encounter);
        return eagleHq?.duelAlert?.(event.duration) === true;
      case "enemy-spawned":
        if (!isBossSpawn(event)) return false;
        duel.warning = null;
        duel.entrance = { enemy: event.enemy, x: event.x, steps: null };
        duel.gateHeld = eagleHq?.duelGateHold?.(event.x) === true;
        stats.entrances += 1;
        return true;
      case "duel-entrance-completed": {
        const held = releaseGate();
        duel.entrance = null;
        return held;
      }
      case "duel-weak-window-opened":
        duel.weak = { enemy: event.enemy };
        stats.weakOpens += 1;
        return applyWeak(true);
      case "duel-weak-window-closed":
        return clearWeak();
      case "duel-phase-broken": {
        duel.breakLeft = Number.isFinite(event.duration) ? event.duration : 1;
        breakSegment(event.phase);
        stats.breaks += 1;
        let dirty = false;
        const id = lightPool?.pulse?.({
          x: event.x ?? 0,
          y: groundTop + 1.2,
          z: event.y ?? 0,
          color: BREAK_PULSE.color,
          intensity: BREAK_PULSE.intensity,
          range: BREAK_PULSE.range,
          duration: BREAK_PULSE.duration,
          priority: BREAK_PULSE.priority,
        });
        if (id !== null && id !== undefined) {
          stats.pulses += 1;
          dirty = true;
        }
        if (!isReducedMotion()) {
          const target = model(event.enemy);
          if (target?.flash?.(FLASH_STRENGTH * 1.4, FLASH_TIME * 1.6) === true) dirty = true;
        }
        return dirty;
      }
      case "duel-finale-started":
        duel.finale = true;
        duel.breakLeft = 0;
        stats.finales += 1;
        return clearWeak() || false;
      case "tank-hit": {
        if (event.weak !== true) return false;
        stats.weakHits += 1;
        let dirty = spawnSpark(event.x ?? 0, event.y ?? 0);
        if (!isReducedMotion()) {
          const target = model(event.target);
          if (target?.flash?.(FLASH_STRENGTH * 1.6, FLASH_TIME * 1.8) === true) dirty = true;
        }
        return dirty;
      }
      case "enemy-destroyed":
      case "boss-destroyed": {
        let dirty = false;
        if (duel.weak?.enemy === event.enemy) dirty = clearWeak();
        if (duel.entrance?.enemy === event.enemy) {
          dirty = releaseGate() || dirty;
          duel.entrance = null;
        }
        return dirty;
      }
      case "level-complete":
      case "game-over": {
        let dirty = clearWeak();
        dirty = releaseGate() || dirty;
        duel.entrance = null;
        duel.finale = false;
        return dirty;
      }
      default:
        return false;
    }
  }

  function refresh(slice, dt) {
    let dirty = false;
    const incoming = slice?.wave?.bossIncoming;
    if (incoming !== undefined) {
      if (duel.warning === null) duel.warning = { encounter: waveBossUnit(slice.wave) };
      if (!bandVisible) showBand(duel.warning.encounter);
    } else {
      if (bandVisible) hideBand();
      duel.warning = null;
    }
    if (duel.entrance !== null) {
      const foe = findEnemy(slice, duel.entrance.enemy);
      const path = foe?.duel?.entrance;
      if (foe === null || path === undefined) {
        dirty = releaseGate() || dirty;
        duel.entrance = null;
      } else {
        if (!duel.gateHeld) {
          duel.gateHeld = eagleHq?.duelGateHold?.(duel.entrance.x) === true || duel.gateHeld;
          if (duel.gateHeld) dirty = true;
        }
        if (duel.entrance.steps === null || path.length > duel.entrance.steps) duel.entrance.steps = Math.max(1, path.length);
        setDuelFill(1 - path.length / duel.entrance.steps);
      }
    }
    if (duel.entrance === null && duelFill !== null) setDuelFill(null);
    if (duel.weak !== null) {
      const foe = findEnemy(slice, duel.weak.enemy);
      if (foe === null || foe.attack?.stage !== "recover") {
        dirty = clearWeak() || dirty;
      } else {
        if (applyWeak(true)) dirty = true;
        if (showIcon()) dirty = true;
        const bob = isReducedMotion() ? 0 : Math.sin(time * 5.2) * ICON_BOB;
        icon.position.set(foe.x, groundTop + ICON_LIFT + bob, foe.y);
        iconMaterial.emissiveIntensity = isReducedMotion() ? 2.6 : 2.4 + Math.sin(time * 7) * 0.8;
        dirty = true;
      }
    } else if (hideIcon()) {
      dirty = true;
    }
    if (duel.breakLeft > 0) duel.breakLeft = Math.max(0, duel.breakLeft - dt);
    setBarState(duel.finale ? "finale" : duel.weak !== null ? "weak" : duel.breakLeft > 0 ? "break" : duel.entrance !== null ? "entrance" : null);
    return dirty;
  }

  function update(dt, slice, events = []) {
    if (dt > 0) time += dt;
    let dirty = false;
    for (const event of events ?? []) {
      if (handleEvent(event)) dirty = true;
    }
    if (refresh(slice ?? null, dt)) dirty = true;
    for (const leaf of sparks) {
      if (!leaf.active) continue;
      leaf.age += dt;
      if (leaf.age >= SPARK.life) {
        leaf.active = false;
        leaf.mesh.visible = false;
        dirty = true;
        continue;
      }
      const t = leaf.age / SPARK.life;
      const s = SPARK.s0 + (SPARK.s1 - SPARK.s0) * t;
      leaf.mesh.scale.set(s, s * 0.5, s);
      leaf.mesh.position.x += leaf.vx * dt;
      leaf.mesh.position.z += leaf.vz * dt;
      leaf.mesh.position.y = groundTop + 1.05 + SPARK.rise * t;
      leaf.mesh.material.opacity = SPARK.opacity * Math.max(0.05, 1 - t * t);
      dirty = true;
    }
    return dirty;
  }

  function bind(slice = null) {
    let dirty = clearWeak();
    if (duel.gateHeld) dirty = releaseGate() || dirty;
    duel = freshDuel();
    hideBand();
    setBarState(null);
    setDuelFill(null);
    for (const leaf of sparks) {
      if (leaf.active) {
        leaf.active = false;
        leaf.mesh.visible = false;
        dirty = true;
      }
    }
    if (hideIcon()) dirty = true;
    if (slice?.wave?.bossIncoming !== undefined) {
      duel.warning = { encounter: waveBossUnit(slice.wave) };
    }
    const foes = slice?.enemies ?? [];
    for (const foe of foes) {
      if (foe.alive === false || !foe.duel) continue;
      if (foe.duel.entrance !== undefined) {
        duel.entrance = { enemy: foe.id, x: foe.x, steps: null };
        duel.gateHeld = eagleHq?.duelGateHold?.(foe.x) === true;
      }
      if (foe.attack?.stage === "recover") {
        duel.weak = { enemy: foe.id };
        dirty = applyWeak(true) || dirty;
      }
      if (foe.duel.finale !== undefined) duel.finale = true;
      if (foe.attack?.stage === "cue") {
        duel.breakLeft = Math.max(duel.breakLeft, foe.attack.remaining ?? 0);
        if (Number.isInteger(foe.attack.phase)) breakSegment(foe.attack.phase);
      }
    }
    return dirty;
  }

  function snapshot() {
    return {
      warning: duel.warning ? { ...duel.warning } : null,
      entrance: duel.entrance ? { ...duel.entrance } : null,
      weak: duel.weak ? { ...duel.weak } : null,
      breakLeft: duel.breakLeft,
      finale: duel.finale,
      gateHeld: duel.gateHeld,
      barState,
      duelFill,
      bandVisible,
      iconVisible,
      sparks: sparks.filter((leaf) => leaf.active).length,
      sparkPool: sparks.length,
      ...stats,
    };
  }

  function dispose() {
    bind();
    if (iconAdded) {
      iconAdded = false;
      scene.remove(icon);
    }
    for (const leaf of sparks) scene.remove(leaf.mesh);
    sparks.length = 0;
    if (band && typeof band.remove === "function") band.remove();
    band = null;
    bandLabel = null;
  }

  return { update, bind, snapshot, dispose, clear: bind };
}
