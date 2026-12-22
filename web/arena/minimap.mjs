import { turretsOf } from "../../slice/turrets.mjs";
import { paintTerrain } from "./campaign-map.mjs";
import { captiveStates } from "./session.mjs";
import { SIDE_LOOK } from "./sides.mjs";

const TERRAIN_LABEL = "战场地图 · 青色为我方，红色为敌军，黄色为目标，橙色为增援入口";
const ALLY_LABEL = `${TERRAIN_LABEL}，蓝色为友军`;
const LANE_LABEL = `${ALLY_LABEL}，方块为基地，菱形为据点`;
const ROAD_LABEL = "，橙色线为卡车路线";
const SIDE_INK = Object.freeze(Object.fromEntries(Object.entries(SIDE_LOOK).map(([side, { color }]) => [side, `#${color.toString(16).padStart(6, "0")}`])));

export function createMinimap(root, arena, palette) {
  const terrain = document.createElement("canvas");
  terrain.width = terrain.height = 256;
  const ground = { r: 0.04, g: 0.07, b: 0.1 };
  const map = paintTerrain(terrain.getContext("2d"), arena, { ...palette, ground, groundAccent: ground }, 256, 3);
  const canvas = terrain.cloneNode();
  canvas.className = "ahud-map";
  canvas.setAttribute("aria-label", TERRAIN_LABEL);
  root.append(canvas);
  const ctx = canvas.getContext("2d");
  ctx.lineWidth = 3;
  ctx.strokeStyle = "#111a24";

  function symbol(x, y, color, shape, angle = 0) {
    ctx.save();
    ctx.translate(...map(x, y));
    ctx.rotate(angle);
    ctx.fillStyle = color;
    ctx.beginPath();
    if (shape === "enemy") ctx.arc(0, 0, 7, 0, Math.PI * 2);
    else if (shape === "hq") ctx.rect(-12, -12, 24, 24);
    else if (shape === "barracks") ctx.rect(-9, -9, 18, 18);
    else if (shape === "objective") ctx.rect(-7, -7, 14, 14);
    else if (shape === "captive") ctx.rect(-11, -11, 22, 22);
    else {
      ctx.moveTo(14, 0);
      ctx.lineTo(-10, -10);
      ctx.lineTo(-6, 0);
      ctx.lineTo(-10, 10);
      ctx.closePath();
    }
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  function describe({ field = null, road = null }) {
    const label = `${field === null ? TERRAIN_LABEL : field.bases.length > 0 ? LANE_LABEL : ALLY_LABEL}${road === null ? "" : ROAD_LABEL}`;
    if (canvas.getAttribute("aria-label") !== label) canvas.setAttribute("aria-label", label);
  }

  function drawLanes(field) {
    for (const post of field.posts) if (post.live) symbol(post.x, post.y, SIDE_INK[post.owner ?? "none"], "objective", Math.PI / 4);
    for (const base of field.bases) {
      ctx.globalAlpha = base.live ? 1 : 0.35;
      symbol(base.x, base.y, base.live ? SIDE_INK[base.side] : "#59616b", base.form);
      ctx.globalAlpha = 1;
      if (base.live && base.shield) {
        ctx.save();
        ctx.translate(...map(base.x, base.y));
        ctx.strokeStyle = "#ffffff";
        ctx.beginPath();
        ctx.arc(0, 0, base.form === "hq" ? 20 : 16, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
    }
    for (const t of field.allies) symbol(t.x, t.y, SIDE_INK.own, "enemy");
    for (const t of field.troops) symbol(t.x, t.y, SIDE_INK.foe, "enemy");
  }

  function trace(target, points, color, width) {
    target.save();
    target.strokeStyle = color;
    target.lineWidth = width;
    target.lineJoin = "round";
    target.lineCap = "round";
    target.beginPath();
    points.forEach(([x, y], i) => target[i === 0 ? "moveTo" : "lineTo"](...map(x, y)));
    target.stroke();
    target.restore();
  }

  let laid = false;
  function layRails(rail) {
    laid = true;
    const pen = terrain.getContext("2d");
    for (const line of [...rail.spurs.map((spur) => spur.path), ...rail.lines]) {
      trace(pen, line, "#1a1f26", 7);
      trace(pen, line, "#8d97a3", 3);
    }
  }

  function drawRail(rail) {
    for (const spur of rail.spurs) {
      if (spur.thrown) trace(ctx, spur.path, "#49ff9a", 4);
      if (rail.train.length > 0) symbol(spur.x, spur.y, spur.thrown ? "#49ff9a" : spur.ready ? "#ffffff" : "#59616b", "objective");
    }
    if (rail.train.length > 1) trace(ctx, rail.train.map(({ x, y }) => [x, y]), "#ff515a", 10);
  }

  function drawRoad(path) {
    const points = path.map(([x, y]) => map(x, y));
    ctx.save();
    ctx.lineJoin = "round";
    for (const [color, width] of [["#111a24", 10], [SIDE_INK.foe, 5]]) {
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.beginPath();
      points.forEach(([u, v], i) => (i === 0 ? ctx.moveTo(u, v) : ctx.lineTo(u, v)));
      ctx.stroke();
    }
    ctx.restore();
    const [from, to] = path.slice(-2);
    symbol(to[0], to[1], SIDE_INK.foe, "exit", Math.atan2(to[1] - from[1], to[0] - from[0]));
  }

  let last = -1;
  return (state, readout, gates) => {
    if (state.time >= last && state.time - last < 0.08) return;
    last = state.time;
    if (readout.rail && !laid) layRails(readout.rail);
    ctx.drawImage(terrain, 0, 0);
    ctx.fillStyle = "rgba(8, 17, 29, 0.32)";
    ctx.fillRect(0, 0, 256, 256);
    arena.markers.gates.forEach(({ at: [x, y] }, i) => {
      const [u, v] = map(x, y);
      symbol(x, y, gates[i].state === "warning" ? "#fff" : "#ff9245", "gate", Math.atan2(128 - v, 128 - u));
    });
    describe(readout);
    if (readout.road) drawRoad(readout.road);
    for (const c of captiveStates(state)) symbol(c.x, c.y, "#ffda45", "captive", Math.PI / 4);
    if (readout.field) drawLanes(readout.field);
    if (readout.rail) drawRail(readout.rail);
    for (const t of readout.entities) if (t.kind === "threat") symbol(t.x, t.y, "#ff515a", "enemy");
    for (const m of readout.markers) if (m.kind === "objective") symbol(m.x, m.y, "#ffda45", "objective", Math.PI / 4);
    for (const t of turretsOf(state)) symbol(t.x, t.y, "#49ffe2", "objective");
    const p = state.player;
    if (state.alive) symbol(p.x, p.y, "#49ffe2", "player", Math.atan2(p.fy, p.fx));
  };
}
