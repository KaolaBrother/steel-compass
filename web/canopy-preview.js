import {
  AmbientLight,
  App,
  BoxGeometry,
  DirectionalLight,
  HemisphereLight,
  Mesh,
  MeshStandardMaterial,
  PerspectiveCamera,
  PlaneGeometry,
} from "@vrpai/sdk";
import { WebGPURenderer } from "@vrpai/sdk/webgpu";
import * as engine from "@vrpai/web-engine";
import { CANOPY_SKINS, canopyColor, canopyGeometry, canopyMaterial, canopyMetrics } from "./tile-canopy.mjs";
import { createTankModel } from "./tank-models.mjs";
import { stageTheme } from "./stage-themes.mjs";

const hud = document.getElementById("hud");
const report = { state: "boot" };
window.__vrpaiReport = report;

const LEVELS = Object.freeze({ broadleaf: 2, palm: 3, pine: 5, net: 8 });
const LINEUP_X = Object.freeze({ broadleaf: -4.6, palm: -1.55, pine: 1.5, net: 4.55 });
const LEGEND = Object.freeze({
  broadleaf: ["broadleaf", "courtyard"],
  palm: ["palm", "desert"],
  pine: ["pine", "river · siege"],
  net: ["net", "citadel"],
});
const GRAY = Object.freeze({
  broadleaf: Object.freeze({ r: 0.62, g: 0.62, b: 0.62 }),
  palm: Object.freeze({ r: 0.8, g: 0.8, b: 0.8 }),
  pine: Object.freeze({ r: 0.44, g: 0.44, b: 0.44 }),
  net: Object.freeze({ r: 0.68, g: 0.68, b: 0.68 }),
});

function say(lines) {
  hud.textContent = lines.join("\n");
}

async function main() {
  const params = new URLSearchParams(location.search);
  const gray = params.get("gray") === "1";
  if (params.get("hud") === "0") hud.style.display = "none";

  const canvas = document.getElementById("scene");
  const renderer = new WebGPURenderer({ canvas, engine });
  await renderer.init();
  const app = new App({ renderer });

  const sun = new DirectionalLight(0xfff0dd, 5.2);
  sun.position.set(6, 12, 8);
  sun.target.set(0, 1, 0);
  app.scene.add(sun);
  app.scene.add(new AmbientLight(0xaec4e8, 3.4));
  app.scene.add(new HemisphereLight(0xbdd0f0, 0x7a8a7a, 3));

  const groundColor = gray ? 0x4a4a4a : 0x4b5a44;
  const ground = new Mesh(new PlaneGeometry(48, 48), new MeshStandardMaterial({ color: groundColor, roughness: 1 }));
  ground.rotation.x = -Math.PI / 2;
  app.scene.add(ground);

  const plateMaterial = new MeshStandardMaterial({ color: gray ? 0x4a4a4a : 0x4a3322, roughness: 1 });
  const plateGeometry = new BoxGeometry(1.8, 0.06, 1.8);
  const tags = [];
  const skins = [];

  for (const skin of CANOPY_SKINS) {
    const palette = stageTheme(LEVELS[skin]).palette;
    const color = gray ? GRAY[skin] : canopyColor(skin, palette.canopy);
    const metrics = canopyMetrics(skin);
    const mesh = new Mesh(canopyGeometry(skin), canopyMaterial(skin, color));
    mesh.name = `canopy:${skin}`;
    mesh.position.set(LINEUP_X[skin], 0.03, 0);
    app.scene.add(mesh);

    const plate = new Mesh(plateGeometry, plateMaterial);
    plate.name = `plate:${skin}`;
    plate.position.set(LINEUP_X[skin], 0.03, 0);
    app.scene.add(plate);

    const tag = document.createElement("div");
    tag.className = "tag";
    tag.innerHTML = `${LEGEND[skin][0]} <small>· ${LEGEND[skin][1]} · ${metrics.triangles} tris</small>`;
    document.body.appendChild(tag);
    tags.push({ skin, tag });

    skins.push({ skin, color, triangles: metrics.triangles, top: metrics.top });
  }

  const tank = createTankModel("player");
  tank.root.position.set(-8.2, 0, 0);
  tank.root.rotation.y = Math.PI * 0.1;
  app.scene.add(tank.root);
  const tankTag = document.createElement("div");
  tankTag.className = "tag";
  tankTag.innerHTML = "player tank <small>· 1.43 tall</small>";
  document.body.appendChild(tankTag);

  const camera = new PerspectiveCamera(38, canvas.clientWidth / Math.max(1, canvas.clientHeight), 0.1, 200);
  camera.position.set(-1.7, 16.6, 6.7);
  camera.lookAt(-1.7, 1, 0);
  app.setCamera(camera);

  const eye = { x: -1.7, y: 16.6, z: 6.7 };
  const target = { x: -1.7, y: 1, z: 0 };
  const forward = normalize({ x: target.x - eye.x, y: target.y - eye.y, z: target.z - eye.z });
  const right = normalize({
    x: -forward.z,
    y: 0,
    z: forward.x,
  });
  const up = {
    x: right.y * forward.z - right.z * forward.y,
    y: right.z * forward.x - right.x * forward.z,
    z: right.x * forward.y - right.y * forward.x,
  };

  function normalize(vector) {
    const length = Math.hypot(vector.x, vector.y, vector.z) || 1;
    return { x: vector.x / length, y: vector.y / length, z: vector.z / length };
  }

  function project(x, y, z) {
    const rel = { x: x - eye.x, y: y - eye.y, z: z - eye.z };
    const viewX = rel.x * right.x + rel.y * right.y + rel.z * right.z;
    const viewY = rel.x * up.x + rel.y * up.y + rel.z * up.z;
    const viewZ = rel.x * forward.x + rel.y * forward.y + rel.z * forward.z;
    const half = Math.tan((camera.fov * Math.PI) / 360);
    const ndcX = viewX / viewZ / (half * camera.aspect);
    const ndcY = viewY / viewZ / half;
    return { left: (ndcX * 0.5 + 0.5) * 100, top: (-ndcY * 0.5 + 0.5) * 100 };
  }

  renderer.setSize(canvas.clientWidth, canvas.clientHeight);
  say(["engine up — committing the canopy lineup…"]);
  await app.commit();
  await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));

  function place(tag, x, y) {
    const point = project(x, y, 0);
    tag.style.left = `${point.left}%`;
    tag.style.top = `${point.top}%`;
  }
  for (const [index, entry] of tags.entries()) {
    place(entry.tag, LINEUP_X[entry.skin], canopyMetrics(entry.skin).top + (index % 2 === 0 ? 0.45 : 0.95));
  }
  place(tankTag, -8.2, 2.05);

  say([
    `canopy skins — ${gray ? "greyscale" : "colour"}`,
    "left to right:",
    ...CANOPY_SKINS.map((skin) => `  ${skin.padEnd(9)} ${LEGEND[skin][1].padEnd(12)} ${canopyMetrics(skin).triangles} tris`),
    "",
    "one merged mesh per tree tile · top lighter than underside",
  ]);
  Object.assign(report, {
    state: "ready",
    gray,
    skins,
    scene: {
      meshes: app.scene.children.filter((object) => object._type === "Mesh").length,
      geometries: new Set(app.scene.children.filter((object) => object._type === "Mesh").map((object) => object.geometry)).size,
    },
  });
}

main().catch((err) => {
  report.state = "error";
  report.error = String(err?.stack ?? err);
  hud.textContent = String(err?.stack ?? err);
});
