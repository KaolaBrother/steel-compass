import { paintTerrain } from "./campaign-map.mjs";

export function createMinimap(root, arena, palette) {
  const terrain = document.createElement("canvas");
  terrain.width = terrain.height = 256;
  const ground = { r: 0.04, g: 0.07, b: 0.1 };
  const map = paintTerrain(terrain.getContext("2d"), arena, { ...palette, ground, groundAccent: ground }, 256, 3);
  const canvas = terrain.cloneNode();
  canvas.className = "ahud-map";
  canvas.setAttribute("aria-label", "战场地图 · 青色为我方，红色为敌军，黄色为目标，橙色为增援入口");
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
    for (const t of readout.entities) if (t.kind === "threat") symbol(t.x, t.y, "#ff515a", "enemy");
    for (const m of readout.markers) if (m.kind === "objective") symbol(m.x, m.y, "#ffda45", "objective", Math.PI / 4);
    const p = state.player;
    if (state.alive) symbol(p.x, p.y, "#49ffe2", "player", Math.atan2(p.fy, p.fx));
  };
}
