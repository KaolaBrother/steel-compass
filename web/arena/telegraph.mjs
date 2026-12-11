import { FIRE } from "../../slice/tuning.mjs";

export function createTelegraphs({ glint = FIRE.glint } = {}) {
  const active = new Map();
  const stats = { events: 0, glints: 0 };
  return {
    note(events) {
      for (const event of events ?? []) {
        if (event?.type !== "barrel-glint" || !Number.isFinite(event.owner)) continue;
        stats.events += 1;
        stats.glints += 1;
        active.set(event.owner, event.lead > 0 ? event.lead : glint);
      }
    },
    tick(dt) {
      if (!(dt > 0)) return;
      for (const [owner, left] of active) {
        const next = left - dt;
        if (next <= 0) active.delete(owner);
        else active.set(owner, next);
      }
    },
    has(owner) {
      return active.has(owner);
    },
    ids() {
      return new Set(active.keys());
    },
    clear() {
      active.clear();
    },
    get stats() {
      return { ...stats, active: active.size };
    },
  };
}
