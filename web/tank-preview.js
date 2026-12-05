import {
  AmbientLight,
  App,
  DirectionalLight,
  HemisphereLight,
  Mesh,
  MeshStandardMaterial,
  PerspectiveCamera,
  PlaneGeometry,
} from "@vrpai/sdk";
import { WebGPURenderer } from "@vrpai/sdk/webgpu";
import * as engine from "@vrpai/web-engine";
import { createTankModel, TANK_KINDS } from "./tank-models.mjs";

const hud = document.getElementById("hud");
const report = { state: "boot" };
window.__vrpaiReport = report;

const MAX_HEALTH = { player: 3, basic: 1, fast: 1, power: 2, armor: 3, boss: 4 };
const LINEUP_X = { player: -10, basic: -6, fast: -2, power: 2, armor: 6, boss: 10 };

function say(lines) {
  hud.textContent = lines.join("\n");
}

function gameViewCamera(canvas) {
  const camera = new PerspectiveCamera(50, canvas.clientWidth / Math.max(1, canvas.clientHeight), 0.1, 500);
  camera.position.set(0, 28.7, 8.7);
  camera.lookAt(0, -0.3, 0.9);
  return camera;
}

function closeupCamera(canvas, x, z, angle) {
  const camera = new PerspectiveCamera(50, canvas.clientWidth / Math.max(1, canvas.clientHeight), 0.1, 500);
  if (angle === "low") {
    camera.position.set(x + 2.6, 1.9, z + 2.6);
    camera.lookAt(x, 0.55, z);
  } else {
    camera.position.set(x, 6.4, z + 1.7);
    camera.lookAt(x, 0, z);
  }
  return camera;
}

async function main() {
  const params = new URLSearchParams(location.search);
  const view = params.get("view") ?? "lineup";
  const face = params.get("face") ?? "back";
  const closeKind = params.get("kind") ?? "player";
  const closeAngle = params.get("angle") ?? "high";
  const damageSpec = params.get("damage") ?? "";
  const carrierSpec = params.get("carrier") ?? "";
  const bossHue = params.get("bossHue");
  if (params.get("hud") === "0") hud.style.display = "none";

  const pin = await fetch("/vendor/vrpai-pin.json").then((r) => r.json());
  const canvas = document.getElementById("scene");
  const renderer = new WebGPURenderer({ canvas, engine });
  await renderer.init();

  const app = new App({ renderer });

  const sun = new DirectionalLight(0xfff0dd, 4.2);
  sun.position.set(6, 10, 8);
  sun.target.set(0, 1.5, 0);
  app.scene.add(sun);
  app.scene.add(new AmbientLight(0xaec4e8, 1.6));
  app.scene.add(new HemisphereLight(0xbdd0f0, 0x5a6a5a, 1.4));

  const ground = new Mesh(
    new PlaneGeometry(40, 40),
    new MeshStandardMaterial({ color: 0x2e4433, roughness: 1 }),
  );
  ground.rotation.x = -Math.PI / 2;
  app.scene.add(ground);

  const tanks = new Map();
  const kinds = view === "closeup" ? [closeKind] : TANK_KINDS;
  for (const kind of kinds) {
    const tank = createTankModel(kind);
    const x = view === "closeup" ? 0 : LINEUP_X[kind];
    tank.root.position.set(x, 0, 0);
    if (face === "front") tank.root.rotation.y = Math.PI;
    app.scene.add(tank.root);
    tanks.set(kind, tank);
  }
  if (view === "damage") {
    for (const [suffix, x, hp] of [["h2", -14, 2], ["h1", 14, 1]]) {
      const extra = createTankModel("player");
      extra.root.position.set(x, 0, 0);
      extra.setDamage(hp, MAX_HEALTH.player);
      app.scene.add(extra.root);
      tanks.set(`player_${suffix}`, extra);
    }
  }

  const damage = {};
  const effectiveDamage = damageSpec || (view === "damage" ? "power:1,armor:1,boss:1" : "");
  for (const part of effectiveDamage.split(",")) {
    const [kind, hp] = part.split(":");
    if (tanks.has(kind) && hp !== undefined) {
      damage[kind] = Number(hp);
      tanks.get(kind).setDamage(Number(hp), MAX_HEALTH[kind]);
    }
  }
  if (bossHue !== null && bossHue !== undefined && tanks.has("boss")) {
    tanks.get("boss").setBossHueOffset(Number(bossHue));
  }
  const carrierAll = [];
  const carrierByKind = {};
  for (const part of carrierSpec.split(",").filter(Boolean)) {
    const [first, second] = part.split(":");
    if (second === undefined) carrierAll.push(first);
    else carrierByKind[first] = second;
  }
  const appliedCarriers = {};
  for (const [kind, tank] of tanks) {
    const type = carrierByKind[kind] ?? carrierAll[0];
    if (type) {
      tank.setCarrier(type);
      appliedCarriers[kind] = type;
    }
  }
  if (view === "damage" || params.get("cycle") === "0") {
    tanks.get("boss")?.setCycling(false);
  }

  const camera = view === "closeup"
    ? closeupCamera(canvas, 0, 0, closeAngle)
    : gameViewCamera(canvas);
  app.setCamera(camera);

  say(["engine up — committing the tank lineup…"]);
  const result = await app.commit();
  const firstFrame = typeof engine.get_frame_counter === "function" ? engine.get_frame_counter() : null;

  let committing = false;
  let wantCommit = false;
  function flush() {
    if (committing) {
      wantCommit = true;
      return;
    }
    committing = true;
    app.commit()
      .catch((err) => note("commit-error", { error: String(err?.message ?? err) }))
      .finally(() => {
        committing = false;
        if (wantCommit) {
          wantCommit = false;
          flush();
        }
      });
  }

  const log = [];
  function note(type, detail) {
    log.push({ t: Math.round(performance.now()), type, ...detail });
    if (log.length > 200) log.splice(0, log.length - 200);
  }

  let lastTick = performance.now();
  function tick(now) {
    const dt = Math.min((now - lastTick) / 1000, 0.1);
    lastTick = now;
    let dirty = false;
    for (const tank of tanks.values()) {
      if (tank.hasSmoke() || tank.isCycling() || tank.hasCarrier()) {
        tank.update(dt);
        dirty = true;
      }
    }
    if (dirty) flush();
    requestAnimationFrame(tick);
  }
  requestAnimationFrame(tick);

  window.__tankPreview = {
    app,
    kinds: [...tanks.keys()],
    state: () => [...tanks.entries()].map(([kind, t]) => ({
      kind,
      position: { x: t.root.position.x, y: t.root.position.y, z: t.root.position.z },
      yaw: t.root.rotation.y,
    })),
    setDamage(kind, health) {
      const tank = tanks.get(kind);
      if (!tank) return false;
      tank.setDamage(health, MAX_HEALTH[kind]);
      flush();
      return true;
    },
    setBossHue(offset) {
      const boss = tanks.get("boss");
      if (!boss) return false;
      boss.setBossHueOffset(offset);
      flush();
      return true;
    },
    setCarrier(kind, type) {
      const tank = tanks.get(kind);
      if (!tank) return false;
      if (!tank.setCarrier(type)) return false;
      if (type) appliedCarriers[kind] = type;
      else delete appliedCarriers[kind];
      flush();
      return true;
    },
    frame() {
      return typeof engine.get_frame_counter === "function" ? engine.get_frame_counter() : null;
    },
  };

  Object.assign(report, {
    state: "ready",
    view,
    face,
    kinds: [...tanks.keys()],
    damage,
    carriers: appliedCarriers,
    pinRevision: pin.source.revision,
    packages: pin.packages,
    userAgent: navigator.userAgent,
    commitCommandCount: result?.commandCount ?? null,
    firstFrame,
    interaction: { log },
  });
  Object.defineProperties(report, {
    frameNow: {
      enumerable: true,
      get() {
        return typeof engine.get_frame_counter === "function" ? engine.get_frame_counter() : null;
      },
    },
  });

  say([
    `tank preview ${view} face=${face} kinds=${[...tanks.keys()].join(",")}`,
    `damage ${damageSpec || "none"}  carrier ${carrierSpec || "none"}  bossHue=${bossHue ?? "cycling"}`,
    `pin ${pin.source.revision.slice(0, 12)}  sdk ${pin.packages["@vrpai/sdk"].version}  first frame #${firstFrame}`,
  ]);
}

main().catch((err) => {
  Object.assign(report, { state: "error", error: String(err?.stack ?? err) });
  hud.innerHTML = `<span class="err">${String(err?.stack ?? err)}</span>`;
});
