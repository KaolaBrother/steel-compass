import { SCREENS } from "./screens.mjs";
import { STAKES } from "./stakes.mjs";

export const SNAPSHOT_VERSION = 1;

const UINT32_MAX = 0xffffffff;
const VALID_CHECKPOINT_SCREENS = new Set([SCREENS.playing, SCREENS.paused, SCREENS.levelComplete]);

export class SnapshotError extends Error {
  constructor(code, message) {
    super(message);
    this.name = "SnapshotError";
    this.code = code;
  }
}

function fail(code, message) {
  throw new SnapshotError(code, message);
}

function isPlainObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function isUint32(value) {
  return Number.isInteger(value) && value >= 0 && value <= UINT32_MAX;
}

function assertPlainObject(value, path, code = "invalid-shape") {
  if (!isPlainObject(value)) fail(code, `${path} must be an object`);
}

function assertNonNegativeInt(value, path, code = "invalid-number") {
  if (!Number.isInteger(value) || value < 0) fail(code, `${path} must be a non-negative integer`);
  return value;
}

function assertPositiveInt(value, path, code = "invalid-number") {
  if (!Number.isInteger(value) || value <= 0) fail(code, `${path} must be a positive integer`);
  return value;
}

export function hydrateCampaignSnapshot(snapshot) {
  assertPlainObject(snapshot, "snapshot");
  if (snapshot.version !== SNAPSHOT_VERSION) {
    fail("unsupported-version", `unsupported snapshot version: ${snapshot.version}`);
  }
  if (!VALID_CHECKPOINT_SCREENS.has(snapshot.screen)) {
    fail("invalid-checkpoint", `unsupported checkpoint screen: ${snapshot.screen}`);
  }
  const level = assertPositiveInt(snapshot.level, "snapshot.level", "invalid-stage");
  const s = snapshot.slice;
  assertPlainObject(s, "slice");
  const score = assertNonNegativeInt(s.score, "slice.score");
  const lives = Math.min(assertPositiveInt(s.lives, "slice.lives"), STAKES.maxLives);
  assertPlainObject(s.rng, "slice.rng", "invalid-rng");
  if (s.rng.type !== "mulberry32" || !isUint32(s.rng.state)) {
    fail("invalid-rng", "slice.rng must be mulberry32 with a uint32 state");
  }
  return {
    version: SNAPSHOT_VERSION,
    screen: snapshot.screen,
    level,
    stageStart: false,
    slice: {
      score,
      lives,
      rng: Object.freeze({ type: "mulberry32", state: s.rng.state }),
    },
  };
}
