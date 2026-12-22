import { createWarden, interruptWarden, wardenAction, wardenAfterDrive, wardenBeforeDrive, wardenBroken, wardenCause, wardenCharge, wardenDown, wardenFire, wardenHits, wardenPhase, wardenSummary } from "./duel.mjs";
import { createMarshal, interruptMarshal, marshalAction, marshalBroken, marshalCause, marshalDown, marshalFire, marshalHits, marshalPhase, marshalSummary } from "./marshal.mjs";
import { createCrown, crownAction, crownBroken, crownCause, crownDown, crownFire, crownHits, crownImpact, crownPhase, crownSummary, interruptCrown } from "./crown.mjs";
import { createTrain, interruptTrain, trainAction, trainAfterDrive, trainBeforeDrive, trainBroken, trainCause, trainDown, trainHits, trainImpact, trainLive, trainPhase, trainSummary } from "./train.mjs";
import { createHive, hiveAction, hiveAfterDrive, hiveBeforeDrive, hiveBroken, hiveCause, hiveDown, hiveFire, hiveHits, hiveImpact, hiveLive, hivePhase, hiveSummary, interruptHive } from "./hive.mjs";
import { CROWN, HIVE, MARSHAL, TRAIN, WARDEN } from "./tuning.mjs";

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
  train: Object.freeze({
    spec: TRAIN,
    create: createTrain,
    live: trainLive,
    action: trainAction,
    beforeDrive: trainBeforeDrive,
    afterDrive: trainAfterDrive,
    fire: none,
    impact: trainImpact,
    hits: trainHits,
    interrupt: interruptTrain,
    phase: trainPhase,
    broken: trainBroken,
    down: trainDown,
    cause: trainCause,
    summary: trainSummary,
  }),
  hive: Object.freeze({
    spec: HIVE,
    create: createHive,
    live: hiveLive,
    action: hiveAction,
    beforeDrive: hiveBeforeDrive,
    afterDrive: hiveAfterDrive,
    fire: hiveFire,
    impact: hiveImpact,
    hits: hiveHits,
    interrupt: interruptHive,
    phase: hivePhase,
    broken: hiveBroken,
    down: hiveDown,
    cause: hiveCause,
    summary: hiveSummary,
  }),
});

export function bossKind(encounter) {
  const kind = BOSS_KINDS[encounter];
  if (!kind) throw new Error(`unknown duel ${encounter}`);
  return kind;
}
