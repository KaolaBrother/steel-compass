export const MEDAL_CLAUSES = Object.freeze(["event", "absent", "state"]);

function matchValue(got, want) {
  if (want !== null && typeof want === "object") {
    if (want.gt !== undefined && !(got > want.gt)) return false;
    if (want.gte !== undefined && !(got >= want.gte)) return false;
    if (want.lt !== undefined && !(got < want.lt)) return false;
    if (want.lte !== undefined && !(got <= want.lte)) return false;
    if (want.not !== undefined && got === want.not) return false;
    return true;
  }
  return got === want;
}

export function matchEvent(e, clause) {
  for (const key of Object.keys(clause)) {
    if (!matchValue(e[key], clause[key])) return false;
  }
  return true;
}

function stateValue(state, path) {
  let v = state;
  for (const key of path.split(".")) {
    if (v === null || typeof v !== "object") return undefined;
    v = v[key];
  }
  return v;
}

function clausePassed(clause, events, state) {
  if (clause.event) return events.some((e) => matchEvent(e, clause.event));
  if (clause.absent) return !events.some((e) => matchEvent(e, clause.absent));
  if (clause.state) {
    for (const [path, want] of Object.entries(clause.state)) {
      if (!matchValue(stateValue(state, path), want)) return false;
    }
    return true;
  }
  throw new TypeError(`a medal clause must name one of ${MEDAL_CLAUSES.join("/")}`);
}

export function evaluateCheck(check, events, state) {
  const clauses = Array.isArray(check) ? check : [check];
  return clauses.every((clause) => clausePassed(clause, events, state));
}

export function medalEventMatches(event, medals = []) {
  for (const medal of medals) {
    const checks = Array.isArray(medal.check) ? medal.check : [medal.check];
    for (const clause of checks) {
      if ((clause.event && matchEvent(event, clause.event)) || (clause.absent && matchEvent(event, clause.absent))) return true;
    }
  }
  return false;
}

export const SECRET_NAME = "隐藏目标";

export function medalFace(medal, earned, known = earned) {
  const hidden = medal.secret === true && !known;
  return {
    id: medal.id,
    name: hidden ? SECRET_NAME : medal.name,
    desc: (hidden ? medal.hint : medal.desc) ?? null,
    earned,
    secret: medal.secret === true,
  };
}

export function evaluateMedals(events, state, medals = [], known = []) {
  return medals.map((medal) => {
    const earned = evaluateCheck(medal.check, events, state);
    return medalFace(medal, earned, earned || known.includes(medal.id));
  });
}
