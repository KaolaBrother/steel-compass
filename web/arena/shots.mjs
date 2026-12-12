import { ARENA_VIEW } from "../../slice/tuning.mjs";

const S = ARENA_VIEW.shots;

const ease = (t) => t * t * (3 - 2 * t);
const mix = (a, b, t) => a + (b - a) * t;
const mixPoint = (a, b, t) => ({ x: mix(a.x, b.x, t), y: mix(a.y, b.y, t) });

export function inputBusy(state) {
  if (!state) return false;
  if (state.keys?.length || state.space || state.shift || state.supportKey || state.touchAbility || state.touchSupport || state.mouse?.ability) return true;
  if (state.ordering || state.fireHeld?.length || state.stick || state.aimPad) return true;
  const pad = state.pad;
  if (pad && (pad.fire || pad.ability || pad.support || pad.aim || Math.hypot(pad.move?.x ?? 0, pad.move?.y ?? 0) > 0)) return true;
  return false;
}

const FRAMES = {
  flyover(shot, u) {
    const e = ease(u);
    return { focus: mixPoint(shot.a, shot.b, e), dolly: mix(S.flyover.dolly, 1, e) };
  },
  boss(shot, u) {
    const spec = S.boss;
    if (u < spec.arrive) {
      const e = ease(u / spec.arrive);
      return { focus: mixPoint(shot.a, shot.b, e), dolly: mix(1, spec.dolly, e) };
    }
    if (u < spec.hold) return { focus: { ...shot.b }, dolly: spec.dolly };
    const e = ease((u - spec.hold) / (1 - spec.hold));
    return { focus: mixPoint(shot.b, shot.a, e), dolly: mix(spec.dolly, 1, e) };
  },
  kill(shot, u) {
    const spec = S.kill;
    if (u < spec.arrive) {
      const e = ease(u / spec.arrive);
      return { focus: mixPoint(shot.a, shot.b, e), dolly: mix(1, spec.dolly, e) };
    }
    if (u < spec.hold) return { focus: { ...shot.b }, dolly: spec.dolly };
    const e = ease((u - spec.hold) / (1 - spec.hold));
    return { focus: mixPoint(shot.b, shot.a, e), dolly: mix(spec.dolly, 1, e) };
  },
};

const BLOCKS_SIM = new Set(["flyover"]);
const WITH_DOF = new Set(["flyover"]);

export function createShots() {
  let shot = null;
  let last = null;

  function start(kind, point, play) {
    if (shot || !point || !Number.isFinite(point.x) || !Number.isFinite(point.y)) return false;
    shot = { kind, a: { x: play.focus.x, y: play.focus.y }, b: { x: point.x, y: point.y }, t: 0, waited: 0 };
    if (kind === "flyover") {
      shot.a = { x: point.x, y: point.y };
      shot.b = { x: play.focus.x, y: play.focus.y };
    }
    last = null;
    return true;
  }

  return {
    get active() {
      return shot?.kind ?? null;
    },
    start,
    flyover(point, play) {
      return start("flyover", point, play);
    },
    bossEntrance(point, play) {
      return start("boss", point, play);
    },
    lastKill(point, play) {
      return start("kill", point, play);
    },
    skip() {
      shot = null;
      last = null;
    },
    blocksSim() {
      return shot !== null && shot.t > 0 && BLOCKS_SIM.has(shot.kind);
    },
    dof() {
      return shot !== null && shot.t > 0 && WITH_DOF.has(shot.kind) && S.dof.enabled ? (last ?? shot.a) : null;
    },
    step(dt, play, held) {
      if (!shot) return null;
      if (held) {
        if (shot.t > 0) {
          shot = null;
          last = null;
          return null;
        }
        shot.waited += dt;
        if (shot.waited > S.abandon) {
          shot = null;
          last = null;
          return null;
        }
        return { focus: { ...play.focus }, dolly: play.dolly };
      }
      shot.waited = 0;
      shot.t += dt;
      const spec = S[shot.kind];
      const u = Math.min(1, shot.t / spec.seconds);
      if (u >= 1) {
        shot = null;
        last = null;
        return null;
      }
      const s = FRAMES[shot.kind](shot, u);
      const b = u > 1 - S.blend ? ease((u - (1 - S.blend)) / S.blend) : 0;
      const pose = {
        focus: { x: mix(s.focus.x, play.focus.x, b), y: mix(s.focus.y, play.focus.y, b) },
        dolly: mix(s.dolly, play.dolly, b),
      };
      last = pose.focus;
      return pose;
    },
    snapshot() {
      return shot ? { kind: shot.kind, t: Math.round(shot.t * 1000) / 1000, waited: Math.round(shot.waited * 1000) / 1000 } : null;
    },
  };
}
