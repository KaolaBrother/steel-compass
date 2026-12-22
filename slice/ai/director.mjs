import { DIRECTOR, UNITS } from "../tuning.mjs";
import { ROLE_NAMES } from "./roles.mjs";

const EPS = 1e-9;
const TRIGGERS = Object.freeze(["at", "left", "progress"]);
const PACED = Object.freeze(["hold", "escort"]);

export function phaseMarks(phase) {
  let n = 0;
  for (const beat of phase.beats) for (const u of beat.units) if (u.mark) n += 1;
  return n;
}

export function phaseCap(phase, index) {
  return phase.cap ?? DIRECTOR.caps[Math.min(index, DIRECTOR.caps.length - 1)];
}

function phaseRoster(phase) {
  let n = 0;
  for (const beat of phase.beats) n += beat.units.length;
  return n;
}

export function squadRoom(director, active) {
  const front = director.queue[0];
  return active === 0 || active + Math.max(1, Math.min(front.mates, DIRECTOR.squad.room)) <= director.cap;
}

export function progressPaced(director, stage, view) {
  const phase = stage.phases[director.phase];
  if (!phase || !PACED.includes(phase.objective.kind) || director.queue.length === 0 || director.queue[0].mates === 0) return false;
  const roster = phaseRoster(phase);
  let released = roster - director.queue.length;
  phase.beats.forEach((beat, b) => {
    if (!director.fired[b]) released -= beat.units.length;
  });
  const head = Math.min(roster, director.cap);
  const share = (along) => head + Math.floor((roster - head) * Math.min(1, along / DIRECTOR.paced.end) + EPS);
  const byBar = share(view.progress);
  const byTime = share((view.time - director.phaseAt) / (view.span * DIRECTOR.paced.slack));
  const allowed = Math.max(byBar, Math.min(byBar + DIRECTOR.paced.ahead, byTime));
  return released + Math.floor(director.queue[0].mates / 2) >= allowed;
}

export function stageRoster(stage) {
  let n = 0;
  for (const phase of stage.phases) n += phaseRoster(phase);
  return n;
}

function triggerOf(beat) {
  const t = beat.trigger ?? { at: 0 };
  const keys = Object.keys(t);
  if (keys.length !== 1 || !TRIGGERS.includes(keys[0])) throw new Error(`beat ${beat.id} needs one trigger of ${TRIGGERS.join(", ")}`);
  return [keys[0], t[keys[0]]];
}

export function validateStage(stage, arena) {
  const problems = [];
  const roster = stageRoster(stage);
  const [lo, hi] = DIRECTOR.roster;
  if (roster < lo || roster > hi) problems.push(`roster ${roster} is outside ${lo}–${hi}`);
  if (stage.phases.length < 1 || stage.phases.length > 3) problems.push(`${stage.phases.length} phases; a stage has one to three`);
  const gates = new Set(arena.markers.gates.map((g) => g.name));
  let marked = 0;
  stage.phases.forEach((phase, p) => {
    if (phase.beats.length === 0 && !phase.objective.boss) problems.push(`phase ${p} has no beat`);
    let phaseMarked = 0;
    for (const beat of phase.beats) {
      triggerOf(beat);
      if (!Array.isArray(beat.gates) || beat.gates.length === 0) problems.push(`beat ${beat.id} names no gate`);
      for (const g of beat.gates ?? []) if (!gates.has(g)) problems.push(`beat ${beat.id} names unknown gate ${g}`);
      for (const u of beat.units) {
        if (!UNITS[u.unit] || UNITS[u.unit].roles.length === 0) problems.push(`beat ${beat.id} names unit ${u.unit} without a role`);
        if (u.role !== undefined && !ROLE_NAMES.includes(u.role)) problems.push(`beat ${beat.id} names unknown role ${u.role}`);
        if (u.mark) phaseMarked += 1;
      }
    }
    const twins = phase.beats.flatMap((beat) => beat.units).filter((u) => u.mark && u.role === "twin").length;
    const alone = phase.objective.gunboat || phase.objective.boss;
    const wanted = alone ? 0 : twins === 2 ? 2 : 1;
    if (phase.objective.kind === "hunt" && phaseMarked !== wanted) problems.push(`hunt phase ${p} marks ${phaseMarked} units; it needs ${phase.objective.gunboat ? "none beside its gunboat" : phase.objective.boss ? "none beside its boss" : "one, or a pair of twins"}`);
    if (phase.objective.boss && (phase.objective.kind !== "hunt" || !stage.arena?.boss)) problems.push(`phase ${p} names boss ${phase.objective.boss} without a hunt and the arena's boss gate`);
    if (phase.objective.kind !== "hunt" && phaseMarked > 0) problems.push(`phase ${p} marks a unit but is not a hunt`);
    marked += phaseMarked;
  });
  if (stage.phases.length > 1 && !arena.markers.supply?.length) problems.push("a stage with several phases needs a supply marker");
  return { roster, marked, problems };
}

export function createDirector() {
  return { phase: -1, phaseAt: 0, cap: 0, fired: [], queue: [], timer: 0, spawned: 0, blocked: 0, emptySince: null };
}

export function startPhase(director, stage, index, time) {
  const phase = stage.phases[index];
  director.phase = index;
  director.phaseAt = time;
  director.cap = phaseCap(phase, index);
  director.fired = phase.beats.map(() => false);
  director.queue = [];
  director.timer = DIRECTOR.firstDelay;
  director.emptySince = null;
  return director;
}

function fire(director, phase, b, events, view) {
  const at = view.time;
  const beat = phase.beats[b];
  const { size } = DIRECTOR.squad;
  let gate = null;
  director.fired[b] = true;
  beat.units.forEach((u, k) => {
    const lead = k % size === 0;
    if (lead) gate = beat.gates[Math.floor(view.random() * beat.gates.length)];
    director.queue.push({ beat: b, slot: k, mates: lead ? Math.min(size, beat.units.length - k) : 0, unit: u.unit, role: u.role ?? null, gate, gates: beat.gates, mark: u.mark === true, carrier: u.carrier ?? null, sp: u.sp ?? null });
  });
  events.push({ type: "beat-started", at, phase: director.phase, beat: beat.id, units: beat.units.length });
}

function due(director, phase, b, view) {
  const [kind, value] = triggerOf(phase.beats[b]);
  if (kind === "at") return view.time - director.phaseAt >= value - EPS;
  if (kind === "left") return view.active + director.queue.length <= value;
  return view.progress >= value - EPS;
}

export function phaseSpent(director) {
  return director.queue.length === 0 && director.fired.every(Boolean);
}

export function stepDirector(director, stage, view, events) {
  const at = view.time;
  const phase = stage.phases[director.phase];
  if (!phase) return [];
  for (let b = 0; b < phase.beats.length; b += 1) {
    if (!director.fired[b] && due(director, phase, b, view)) fire(director, phase, b, events, view);
  }
  if (view.active === 0 && director.queue.length === 0) {
    const next = director.fired.indexOf(false);
    if (next >= 0) fire(director, phase, next, events, view);
  }
  director.timer -= view.dt;
  const empty = view.active === 0 && director.queue.length > 0;
  if (empty && director.emptySince === null) director.emptySince = at;
  const spawned = [];
  let active = view.active;
  while (director.queue.length > 0 && squadRoom(director, active) && (director.timer <= EPS || active === 0) && !progressPaced(director, stage, view)) {
    const entry = director.queue[0];
    const placed = view.place(entry);
    if (!placed) {
      director.blocked += 1;
      events.push({ type: "enemy-spawn-blocked", at, phase: director.phase, unit: entry.unit, remaining: director.queue.length, active });
      break;
    }
    director.queue.shift();
    director.spawned += 1;
    director.timer = director.queue[0]?.mates === 0 ? DIRECTOR.squad.gap : DIRECTOR.interval;
    director.emptySince = null;
    active += 1;
    spawned.push({ entry, tank: placed });
  }
  return spawned;
}
