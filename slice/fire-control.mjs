import { slewTurret } from "./kinematics.mjs";
import { ARMOUR, COPTER, FIRE, GUNS, SIM } from "./tuning.mjs";

const DEG = Math.PI / 180;
const FRONT_COS = Math.cos(ARMOUR.frontArc * DEG);
const HOLD_COS = Math.cos(FIRE.holdCone * DEG);
const ASSIST_COS = Math.cos(FIRE.assistCone * DEG);
const GLINT_STEPS = Math.round(FIRE.glint / SIM.dt);
const EPS = 1e-9;

const solution = { x: 0, y: 0, t: 0, exact: false };
const probe = { x: 0, y: 0, t: 0, exact: false };

export function intercept(out, sx, sy, tx, ty, vx, vy, speed, cap = FIRE.leadCap) {
  const rx = tx - sx;
  const ry = ty - sy;
  const a = vx * vx + vy * vy - speed * speed;
  const b = 2 * (rx * vx + ry * vy);
  const c = rx * rx + ry * ry;
  let t = -1;
  if (a > -EPS && a < EPS) {
    if (b < 0) t = -c / b;
  } else {
    const disc = b * b - 4 * a * c;
    if (disc >= 0) {
      const sq = Math.sqrt(disc);
      const t1 = (-b - sq) / (2 * a);
      const t2 = (-b + sq) / (2 * a);
      const lo = t1 < t2 ? t1 : t2;
      const hi = t1 < t2 ? t2 : t1;
      t = lo >= 0 ? lo : hi;
    }
  }
  out.exact = t >= 0 && t <= cap;
  const lead = t >= 0 && t < cap ? t : cap;
  const px = rx + vx * lead;
  const py = ry + vy * lead;
  const l = Math.sqrt(px * px + py * py);
  out.t = lead;
  if (l === 0) {
    out.exact = false;
    return false;
  }
  out.x = px / l;
  out.y = py / l;
  return true;
}

export function createFireControl() {
  return {
    target: null,
    sx: 0,
    sy: 0,
    solved: false,
    exact: false,
    reload: 0,
    glint: 0,
  };
}

function gunOf(tank) {
  const gun = GUNS[tank.gun];
  if (!gun) throw new Error(`unknown gun ${tank.gun}`);
  return gun;
}

function solve(out, tank, target) {
  return intercept(out, tank.x, tank.y, target.x, target.y, target.vx ?? 0, target.vy ?? 0, gunOf(tank).speed);
}

function inRange(tank, target, range) {
  const dx = target.x - tank.x;
  const dy = target.y - tank.y;
  return dx * dx + dy * dy <= range * range;
}

export function candidatesFor(tank, tanks, visible, range = FIRE.range) {
  const out = [];
  for (const t of tanks) {
    if (t === tank || t.faction === tank.faction || !(t.sp > 0)) continue;
    if (!inRange(tank, t, range)) continue;
    if (visible && !visible(tank, t)) continue;
    out.push(t);
  }
  return out;
}

export function aloft(t) {
  return t.air > COPTER.air.over;
}

export function shootsUp(tank) {
  return tank.unit === "turret" || tank.flies === true;
}

export function threatAhead(tank, tanks, visible) {
  let best = Infinity;
  let ahead = false;
  for (const t of candidatesFor(tank, tanks, visible)) {
    const dx = t.x - tank.x;
    const dy = t.y - tank.y;
    const d2 = dx * dx + dy * dy;
    if (d2 < best) {
      best = d2;
      ahead = dx * tank.fx + dy * tank.fy >= Math.sqrt(d2) * FRONT_COS;
    }
  }
  return ahead;
}

export function selectTarget(fc, tank, candidates) {
  const units = candidates.some((c) => c.strongpoint !== true);
  const keep = (1 + FIRE.lockBonus) * (1 + FIRE.lockBonus);
  let best = null;
  let bestD = Infinity;
  for (const c of candidates) {
    if (c.strongpoint === true && (units || c.invincible === Infinity)) continue;
    if (!solve(probe, tank, c)) continue;
    const dx = c.x - tank.x;
    const dy = c.y - tank.y;
    const d = c.id === fc.target ? (dx * dx + dy * dy) / keep : dx * dx + dy * dy;
    if (d < bestD || (d === bestD && best !== null && c.id < best.id)) {
      best = c;
      bestD = d;
    }
  }
  fc.target = best ? best.id : null;
  return best;
}

function assistSnap(tank, candidates, ax, ay) {
  let bestCos = ASSIST_COS;
  let snapped = false;
  for (const c of candidates) {
    if (!solve(probe, tank, c) || !probe.exact) continue;
    const cos = ax * probe.x + ay * probe.y;
    if (cos >= bestCos) {
      bestCos = cos;
      solution.x = probe.x;
      solution.y = probe.y;
      snapped = true;
    }
  }
  return snapped;
}

function tickReload(fc) {
  fc.reload = fc.reload > SIM.dt ? fc.reload - SIM.dt : 0;
}

function shoot(fc, tank) {
  fc.reload = gunOf(tank).reload * (tank.mods?.reload ?? 1);
  return true;
}

export function aligned(tank, x, y) {
  return tank.tx * x + tank.ty * y >= HOLD_COS;
}

export function stepFireControl(fc, tank, action, view = {}) {
  tickReload(fc);
  const candidates = candidatesFor(tank, view.tanks ?? [], view.visible);
  const aim = action?.aim;
  const al = aim ? Math.sqrt(aim.x * aim.x + aim.y * aim.y) : 0;
  if (al > 0) {
    const ax = aim.x / al;
    const ay = aim.y / al;
    fc.target = null;
    fc.solved = action.assist === true && assistSnap(tank, candidates, ax, ay);
    if (fc.solved) {
      fc.sx = solution.x;
      fc.sy = solution.y;
      fc.exact = true;
      slewTurret(tank, solution.x, solution.y);
    } else slewTurret(tank, ax, ay);
  } else {
    const target = selectTarget(fc, tank, candidates.filter((t) => t.swarm !== true && !aloft(t)));
    fc.solved = target !== null && solve(solution, tank, target);
    if (fc.solved) {
      fc.sx = solution.x;
      fc.sy = solution.y;
      fc.exact = solution.exact;
      slewTurret(tank, solution.x, solution.y);
    }
  }
  if (action?.fire !== true || view.big === false || fc.reload > 0) return false;
  if (fc.solved && !aligned(tank, fc.sx, fc.sy)) return false;
  return shoot(fc, tank);
}

export function aimAt(fc, tank, order) {
  if (order.target) {
    fc.solved = solve(solution, tank, order.target);
    if (fc.solved) {
      fc.sx = solution.x;
      fc.sy = solution.y;
      fc.exact = solution.exact;
    }
  } else if (order.point) {
    const dx = order.point[0] - tank.x;
    const dy = order.point[1] - tank.y;
    const l = Math.sqrt(dx * dx + dy * dy);
    fc.solved = l > 0;
    if (fc.solved) {
      fc.sx = dx / l;
      fc.sy = dy / l;
      fc.exact = true;
    }
  } else if (order.face) {
    fc.solved = false;
    slewTurret(tank, order.face.x, order.face.y);
    return false;
  } else fc.solved = false;
  if (fc.solved) slewTurret(tank, fc.sx, fc.sy);
  return fc.solved;
}

function chance(id, step, salt) {
  let v = Math.imul((id + 1) ^ Math.imul(salt, 0x9e3779b1), 0x85ebca6b) ^ Math.imul(step + 1, 0xc2b2ae35);
  v = Math.imul(v ^ (v >>> 15), 0x2c1b3c6d);
  v = Math.imul(v ^ (v >>> 12), 0x297a2d39);
  return ((v ^ (v >>> 15)) >>> 0) / 4294967296;
}

function commit(fc, tank, target, at) {
  const { lead, spread } = FIRE.guess;
  const wait = fc.glint * SIM.dt;
  const step = Math.round((at ?? 0) / SIM.dt);
  const share = lead[0] + (lead[1] - lead[0]) * chance(tank.id, step, 1);
  const vx = (target.vx ?? 0) * share;
  const vy = (target.vy ?? 0) * share;
  if (!intercept(solution, tank.x, tank.y, target.x + vx * wait, target.y + vy * wait, vx, vy, gunOf(tank).speed)) return;
  const off = spread * (2 * chance(tank.id, step, 2) - 1);
  const x = solution.x - solution.y * off;
  const y = solution.y + solution.x * off;
  const l = Math.sqrt(x * x + y * y);
  fc.sx = x / l;
  fc.sy = y / l;
}

export function stepEnemyGun(fc, tank, order, view = {}) {
  tickReload(fc);
  const atPlayer = order.target?.unit === "player";
  const locked = atPlayer && fc.glint > 0 && order.fire === true;
  if (locked) slewTurret(tank, fc.sx, fc.sy);
  const wants = locked || (aimAt(fc, tank, order) && order.fire === true);
  const pace = view.pace ?? null;
  if (fc.glint > 0) {
    if (!wants) {
      fc.glint = 0;
      return false;
    }
    fc.glint -= 1;
    if (fc.glint > 0) return false;
    shoot(fc, tank);
    if (pace) fc.reload *= pace.reload;
    return true;
  }
  if (!wants || order.ready === false || fc.reload > 0 || !aligned(tank, fc.sx, fc.sy)) return false;
  fc.glint = pace ? Math.round((FIRE.glint * pace.glint) / SIM.dt) : GLINT_STEPS;
  if (atPlayer) commit(fc, tank, order.target, view.at);
  view.events?.push({
    type: "barrel-glint",
    at: view.at ?? null,
    owner: tank.id,
    x: tank.x,
    y: tank.y,
    heading: { x: tank.tx, y: tank.ty },
    target: order.target ? order.target.id : null,
    lead: fc.glint * SIM.dt,
  });
  return false;
}
