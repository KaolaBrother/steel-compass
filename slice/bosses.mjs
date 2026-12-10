import { createWarden, interruptWarden, wardenAction, wardenAfterDrive, wardenBeforeDrive, wardenBroken, wardenCause, wardenCharge, wardenDown, wardenFire, wardenHits, wardenPhase, wardenSummary } from "./duel.mjs";
import { createMarshal, interruptMarshal, marshalAction, marshalBroken, marshalCause, marshalDown, marshalFire, marshalHits, marshalPhase, marshalSummary } from "./marshal.mjs";
import { createCrown, crownAction, crownBroken, crownCause, crownDown, crownFire, crownHits, crownImpact, crownPhase, crownSummary, interruptCrown } from "./crown.mjs";
import { CROWN, MARSHAL, WARDEN } from "./tuning.mjs";

const none = () => {};

export const BOSS_KINDS = Object.freeze({
  warden: Object.freeze({
    spec: WARDEN,
    create: createWarden,
    action: wardenAction,
    beforeDrive: wardenBeforeDrive,
    afterDrive: wardenAfterDrive,
    fire: wardenFire,
    impact: (ctx, state, duel, t, view, events) => wardenCharge(ctx, state, t, view, events),
    hits: wardenHits,
    interrupt: interruptWarden,
    phase: wardenPhase,
    broken: wardenBroken,
    down: wardenDown,
    cause: wardenCause,
    summary: wardenSummary,
  }),
  marshal: Object.freeze({
    spec: MARSHAL,
    create: createMarshal,
    action: marshalAction,
    beforeDrive: none,
    afterDrive: none,
    fire: marshalFire,
    impact: none,
    hits: marshalHits,
    interrupt: interruptMarshal,
    phase: marshalPhase,
    broken: marshalBroken,
    down: marshalDown,
    cause: marshalCause,
    summary: marshalSummary,
  }),
  crown: Object.freeze({
    spec: CROWN,
    create: createCrown,
    action: crownAction,
    beforeDrive: none,
    afterDrive: none,
    fire: crownFire,
    impact: crownImpact,
    hits: crownHits,
    interrupt: interruptCrown,
    phase: crownPhase,
    broken: crownBroken,
    down: crownDown,
    cause: crownCause,
    summary: crownSummary,
  }),
});

export function bossKind(encounter) {
  const kind = BOSS_KINDS[encounter];
  if (!kind) throw new Error(`unknown duel ${encounter}`);
  return kind;
}
