import { turretsOf } from "../../slice/turrets.mjs";
import { paintTerrain } from "./campaign-map.mjs";
import { SIDE_LOOK } from "./sides.mjs";

const TERRAIN_LABEL = "战场地图 · 青色为我方，红色为敌军，黄色为目标，橙色为增援入口";
const LANE_LABEL = `${TERRAIN_LABEL}，蓝色为友军，方块为基地，菱形为据点`;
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

  function drawLanes(field) {
    if (canvas.getAttribute("aria-label") !== LANE_LABEL) canvas.setAttribute("aria-label", LANE_LABEL);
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

  let last = -1;
  return (state, readout, gates) => {
    if (state.time >= last && state.time - last < 0.08) return;
    last = state.time;
    ctx.drawImage(terrain, 0, 0);
    ctx.fillStyle = "rgba(8, 17, 29, 0.32)";
    ctx.fillRect(0, 0, 256, 256);
    arena.markers.gates.forEach(({ at: [x, y] }, i) => {
      const [u, v] = map(x, y);
      symbol(x, y, gates[i].state === "warning" ? "#fff" : "#ff9245", "gate", Math.atan2(128 - v, 128 - u));
    });
    if (readout.field) drawLanes(readout.field);
    for (const t of readout.entities) if (t.kind === "threat") symbol(t.x, t.y, "#ff515a", "enemy");
    for (const m of readout.markers) if (m.kind === "objective") symbol(m.x, m.y, "#ffda45", "objective", Math.PI / 4);
    for (const t of turretsOf(state)) symbol(t.x, t.y, "#49ffe2", "objective");
    const p = state.player;
    if (state.alive) symbol(p.x, p.y, "#49ffe2", "player", Math.atan2(p.fy, p.fx));
  };
}
