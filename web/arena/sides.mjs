const PREFIX = "ally-";

export const SIDE_LOOK = Object.freeze({
  own: Object.freeze({ color: 0x3fa9ff, rgb: Object.freeze([0.03, 0.33, 0.86]), bar: Object.freeze([0.1, 0.58, 1.35]), dim: Object.freeze([0.05, 0.2, 0.42]) }),
  foe: Object.freeze({ color: 0xff5a2e, rgb: Object.freeze([0.86, 0.09, 0.02]), bar: Object.freeze([1.5, 0.2, 0.05]), dim: Object.freeze([0.45, 0.09, 0.04]) }),
  none: Object.freeze({ color: 0xe8e0c8, rgb: Object.freeze([0.62, 0.58, 0.46]) }),
});

export const ALLY_PAINT = Object.freeze({
  hull: Object.freeze([0.05, 0.46, 0.78]),
  turret: Object.freeze([0.13, 0.66, 0.96]),
  accent: Object.freeze([0.95, 0.97, 1]),
  glow: Object.freeze({ color: 0x1296c8, intensity: 0.12 }),
});

export const ALLY_DEBRIS = Object.freeze({ hull: 0x2f7fc4, turret: 0x4a9ade, track: 0x2b2b2e, accent: 0xdce8f2 });

export const FORT_DEBRIS = Object.freeze({
  own: Object.freeze({ hull: 0x8f8a80, turret: 0x6a665f, track: 0x3c3a38, accent: 0x3fa9ff }),
  foe: Object.freeze({ hull: 0x8f8a80, turret: 0x6a665f, track: 0x3c3a38, accent: 0xff5a2e }),
});

export function allyKind(unit) {
  return `${PREFIX}${unit}`;
}

export function isAllyKind(kind) {
  return typeof kind === "string" && kind.startsWith(PREFIX);
}

export function unitOf(kind) {
  return isAllyKind(kind) ? kind.slice(PREFIX.length) : kind;
}

export function isAlly(tank) {
  return tank.troop === true && tank.faction === "player";
}

export function isBase(tank) {
  return tank.base === "own" || tank.base === "foe";
}

export function createSideTags() {
  const friends = new Set();
  const mine = new Set();
  const forts = new Map();

  function mark(event, player) {
    if (event.type === "ally-spawned") friends.add(event.ally);
    if (event.type === "shot-fired" && event.owner === player) mine.add(event.shell);
    const tags = {};
    if (friends.has(event.target)) tags.friend = true;
    if (friends.has(event.owner) || (event.type === "shell-ricochet" && event.target !== player && !mine.has(event.shell))) tags.helper = true;
    if (forts.has(event.target)) tags.fort = forts.get(event.target);
    return Object.keys(tags).length === 0 ? event : { ...event, ...tags };
  }

  return {
    tag(state, events) {
      if (!state.allies) return events;
      for (const t of state.allies) friends.add(t.id);
      for (const s of state.strongpoints) {
        if (!isBase(s) || forts.has(s.id)) continue;
        forts.set(s.id, { side: s.base, form: s.form, name: s.name });
        if (s.base === "own") friends.add(s.id);
      }
      return events.map((event) => mark(event, state.player.id));
    },
    clear() {
      friends.clear();
      mine.clear();
      forts.clear();
    },
  };
}
