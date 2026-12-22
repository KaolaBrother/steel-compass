export const FEEL_TIERS = Object.freeze({
  none: Object.freeze({ stop: 0, shake: 0, flash: false }),
  light: Object.freeze({ stop: 0, shake: 0, flash: false }),
  medium: Object.freeze({ stop: 0.045, shake: 0.12, flash: true }),
  heavy: Object.freeze({ stop: 0.09, shake: 0, flash: true }),
});

export const FEEL_KEYS = Object.freeze({
  "player-shot": "light",
  "brick-chipped": "light",
  "enemy-hit": "light",
  "player-hit": "medium",
  "heavy-tank-hit": "medium",
  "steel-ricochet": "medium",
  "enemy-destroyed": "light",
  "missile-wall-impact": "medium",
  "missile-ground-impact": "medium",
  "boss-phase-break": "light",
  "boss-destroyed": "light",
  "bomb-exploded": "heavy",
  "player-destroyed": "heavy",
  "missile-impact": "heavy",
});

const damaged = (event) => event.blocked !== true && Number(event.damage) > 0;

export const FEEL_EVENTS = Object.freeze({
  "shot-fired": (event) => (event.source === "player" && event.kind !== "drone" ? "player-shot" : null),
  "shot-expired": null,
  "shots-collided": null,
  "wall-hit": (event) => {
    if (event.source !== "player") return null;
    if (event.material === "steel" || event.material === "rock") return "steel-ricochet";
    return event.material === "masonry" || event.material === "sandbag" ? "brick-chipped" : null;
  },
  "beacon-ward-absorbed": null,
  "beacon-threatened": null,
  "tank-hit": (event) => {
    if (!damaged(event)) return null;
    if (event.faction === "player") return Number(event.damage) >= 2 ? "heavy-tank-hit" : "player-hit";
    return event.destroyed ? null : "enemy-hit";
  },
  "armour-hit": (event) => (Number(event.damage) > 0 ? "enemy-hit" : "steel-ricochet"),
  "shell-ricochet": "steel-ricochet",
  "tank-destroyed": null,
  "enemy-spawned": null,
  "ally-spawned": null,
  "ally-destroyed": null,
  "wave-marched": null,
  "outpost-changed": null,
  "base-shield": null,
  "base-destroyed": null,
  "boss-destroyed": "boss-destroyed",
  "boss-phase-changed": "boss-phase-break",
  "duel-commitment-started": null,
  "boss-incoming": null,
  "duel-entrance-completed": null,
  "duel-weak-window-opened": null,
  "duel-weak-window-closed": null,
  "duel-phase-broken": "boss-phase-break",
  "duel-escort-removed": null,
  "duel-finale-started": null,
  "special-windup-started": null,
  "special-windup-cancelled": null,
  "mortar-impact": null,
  "phase-changed": "boss-phase-break",
  "twins-joined": "boss-phase-break",
  "twins-split": "boss-phase-break",
  "target-escaping": null,
  "fortify-started": null,
  "marshal-reposition": null,
  "marshal-rack-lost": "enemy-hit",
  "rail-charge-started": null,
  "warden-charge": null,
  "warden-charge-ended": null,
  "warden-track-hit": "enemy-hit",
  "ghost-hidden": null,
  "ward-raised": null,
  "ward-dropped": null,
  "unit-mended": null,
  "ram-armed": null,
  "ram-blast": null,
  "ghost-revealed": null,
  "ghost-track": null,
  "barrel-glint": null,
  "crown-shelling-marked": null,
  "crown-beam-blocked": null,
  "crown-beam-hit": "enemy-hit",
  "crown-sweep-started": null,
  "crown-sweep-ended": null,
  "crown-shelled": "enemy-hit",
  "crown-turret-lost": "enemy-hit",
  "iron-rain-mark": null,
  "iron-rain-shell": "missile-ground-impact",
  "gunboat-marked": null,
  "gunboat-shelled": "enemy-hit",
  "objective-progress": null,
  "field-event": null,
  "field-shell-mark": null,
  "field-shell": "missile-ground-impact",
  "hauler-escaped": null,
  "hauler-destroyed": null,
  "ace-destroyed": null,
  "supply-landed": null,
  "upgrade-offered": null,
  "upgrade-picked": null,
  "mine-dropped": null,
  "mine-detonated": "bomb-exploded",
  "fire-started": null,
  "fire-ended": null,
  "smoke-deployed": null,
  "cover-triggered": null,
  "cover-settled": null,
  "storm-front": null,
  "prop-settled": null,
  "prop-triggered": null,
  "chunk-cracked": null,
  "chunk-collapsed": "missile-ground-impact",
  "chunk-cleared": null,
  "solid-broken": "missile-ground-impact",
  "chunk-raised": null,
  "wall-kind-changed": null,
  "beat-started": null,
  "enemy-spawn-blocked": null,
  "enemy-stalled": null,
  "player-destroyed": "player-destroyed",
  "player-respawned": null,
  "game-over": null,
  "level-complete": null,
  "style-kill": "enemy-destroyed",
  "overdrive-started": null,
  "overdrive-ended": null,
  "bonus-spawned": null,
  "bonus-collected": null,
  "bonus-expired": null,
  "bonus-effect-applied": null,
  "bonus-effect-expired": null,
  "missile-launched": null,
  "missile-homing": null,
  "missile-target-lost": null,
  "missile-impact": (event) => event.faction === "enemy" ? "enemy-hit" : "missile-impact",
  "missile-wall-impact": "missile-wall-impact",
  "missile-ground-impact": "missile-ground-impact",
  "missile-expired": null,
  "missile-cleanup": null,
  "missile-strike-started": null,
  "missile-strike-complete": null,
  "air-support-called": null,
  "air-support-complete": null,
  "bomber-entered-map": null,
  "bomber-exited-map": null,
  "bomber-despawned": null,
  "bomb-dropped": null,
  "bomb-exploded": (event) => {
    const targets = event.hitTargetIds ?? [];
    return targets.length > 0 && !targets.includes("player") ? "enemy-hit" : "bomb-exploded";
  },
  "explosion-cleaned": null,
  "target-damaged": null,
  "target-damage-ignored": null,
});

export function prefersReducedMotion() {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") return false;
  return Boolean(window.matchMedia("(prefers-reduced-motion: reduce)").matches);
}

export function feelForEvent(event) {
  if (!event || typeof event.type !== "string" || event.friend === true || event.helper === true) return { tier: "none", key: null };
  const entry = FEEL_EVENTS[event.type];
  const key = typeof entry === "function" ? entry(event) : entry ?? null;
  if (key === null) return { tier: "none", key: null };
  return { tier: FEEL_KEYS[key] ?? "none", key };
}
