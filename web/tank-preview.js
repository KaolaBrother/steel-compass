import {
  AmbientLight,
  App,
  Box3,
  DirectionalLight,
  HemisphereLight,
  Mesh,
  MeshStandardMaterial,
  PerspectiveCamera,
  PlaneGeometry,
  Vector3,
} from "@vrpai/sdk";
import { WebGPURenderer } from "@vrpai/sdk/webgpu";
import * as engine from "@vrpai/web-engine";
import {
  createTankModel,
  TANK_FAMILY_KINDS,
  TANK_KIND_LABELS,
} from "./tank-models.mjs";

const hud = document.getElementById("hud");
const report = { state: "boot" };
window.__vrpaiReport = report;

const MAX_HEALTH = {
  player: 3,
  basic: 1,
  fast: 1,
  power: 2,
  armor: 3,
  boss: 4,
  mortar: 2,
  rail: 2,
  bulwark: 3,
  guard: 6,
  marshal: 9,
  crown: 12,
};
const LINEUP_KINDS = Object.freeze(["player", "basic", "fast", "power", "armor"]);
const LINEUP_X = { player: -8, basic: -4, fast: 0, power: 4, armor: 8 };
const FAMILY_X = Object.freeze({
  basic: -15.2,
  fast: -12,
  power: -8.8,
  armor: -5.6,
  mortar: -1.6,
  rail: 1.6,
  bulwark: 4.8,
  guard: 8.8,
  marshal: 12,
  crown: 15.2,
});

function say(lines) {
  hud.textContent = lines.join("\n");
}

function gameViewCamera(canvas) {
  const camera = new PerspectiveCamera(50, canvas.clientWidth / Math.max(1, canvas.clientHeight), 0.1, 500);
  camera.position.set(0, 28.7, 8.7);
  camera.lookAt(0, -0.3, 0.9);
  return camera;
}

function closeupCamera(canvas, tank, angle) {
  tank.root.updateMatrixWorld(true);
  const box = new Box3().setFromObject(tank.root);
  const size = box.getSize(new Vector3());
  const center = box.getCenter(new Vector3());
  const fit = Math.min(1.3, Math.max(1, Math.max(size.x, size.z) / 2.9));
  const camera = new PerspectiveCamera(50, canvas.clientWidth / Math.max(1, canvas.clientHeight), 0.1, 500);
  if (angle === "low") {
    camera.position.set(center.x + 2.6 * fit, 1.9 * fit + 0.15, center.z + 2.6 * fit);
    camera.lookAt(center.x, 0.55, center.z);
  } else {
    camera.position.set(center.x, 6.4 * fit, center.z + 1.7 * fit);
    camera.lookAt(center.x, 0, center.z);
  }
  return camera;
}

const GRAY_ROLE = Object.freeze([0.78, 0.5, 0.16]);

function grayHex(value) {
  const channel = Math.round(Math.max(0, Math.min(1, value)) * 255);
  return (channel << 16) | (channel << 8) | channel;
}

function collectModelCounts(root) {
  const materials = new Set();
  const geometries = new Set();
  const casters = [];
  let meshes = 0;
  (function walk(node) {
    if (node.isMesh) {
      meshes += 1;
      materials.add(node.material);
      geometries.add(node.geometry);
      if (node.castShadow) casters.push(node.name);
    }
    for (const child of node.children ?? []) walk(child);
  })(root);
  return { meshes, materials: materials.size, geometries: geometries.size, shadowCasters: casters.length, casters };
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
  let grayscale = params.get("gray") === "1";
  const night = params.get("night") === "1";
  if (params.get("hud") === "0") hud.style.display = "none";

  const pin = await fetch("/vendor/vrpai-pin.json").then((r) => r.json());
  const canvas = document.getElementById("scene");
  const renderer = new WebGPURenderer({ canvas, engine });
  await renderer.init();

  const app = new App({ renderer });

  const sun = new DirectionalLight(0xfff0dd, night ? 0.12 : 4.2);
  sun.position.set(6, 10, 8);
  sun.target.set(0, 1.5, 0);
  app.scene.add(sun);
  app.scene.add(new AmbientLight(0xaec4e8, night ? 0.04 : 1.6));
  app.scene.add(new HemisphereLight(0xbdd0f0, 0x5a6a5a, night ? 0.05 : 1.4));

  const groundMaterial = new MeshStandardMaterial({ color: night ? 0x07100c : 0x2e4433, roughness: 1 });
  const ground = new Mesh(new PlaneGeometry(40, 40), groundMaterial);
  ground.rotation.x = -Math.PI / 2;
  app.scene.add(ground);

  const tanks = new Map();
  const grayOriginals = new Map();
  const log = [];
  const rebuildLog = [];
  const effectiveDamage = damageSpec || (view === "damage" ? "power:1,armor:1,boss:1" : "");
  const damage = {};
  const carrierAll = [];
  const carrierByKind = {};
  for (const part of carrierSpec.split(",").filter(Boolean)) {
    const [first, second] = part.split(":");
    if (second === undefined) carrierAll.push(first);
    else carrierByKind[first] = second;
  }
  const appliedCarriers = {};

  function note(type, detail) {
    log.push({ t: Math.round(performance.now()), type, ...detail });
    if (log.length > 200) log.splice(0, log.length - 200);
  }

  function lineupKinds() {
    if (view === "closeup") return [closeKind];
    if (view === "family") return TANK_FAMILY_KINDS;
    return LINEUP_KINDS;
  }

  function positionOf(kind) {
    if (view === "closeup") return 0;
    if (view === "family") return FAMILY_X[kind];
    return LINEUP_X[kind];
  }

  function addTank(key, kind, x) {
    const tank = createTankModel(kind);
    tank.root.position.set(x, 0, 0);
    if (face === "front") tank.root.rotation.y = Math.PI;
    else if (face === "left") tank.root.rotation.y = Math.PI / 2;
    else if (face === "right") tank.root.rotation.y = -Math.PI / 2;
    app.scene.add(tank.root);
    tanks.set(key, tank);
    return tank;
  }

  function buildTanks() {
    for (const kind of lineupKinds()) addTank(kind, kind, positionOf(kind));
    if (view === "damage") {
      for (const [suffix, x, hp] of [["h2", -14, 2], ["h1", 14, 1]]) {
        addTank(`player_${suffix}`, "player", x).setDamage(hp, MAX_HEALTH.player);
      }
    }
  }

  function applyConfiguredDamage() {
    for (const key of Object.keys(damage)) delete damage[key];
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
    if (view === "damage" || params.get("cycle") === "0" || grayscale) {
      tanks.get("boss")?.setCycling(false);
    }
  }

  function setMaterialGray(material, on, value) {
    if (on) {
      if (!grayOriginals.has(material)) {
        grayOriginals.set(material, {
          color: material.color,
          emissive: material.emissive ?? 0,
          emissiveIntensity: material.emissiveIntensity,
        });
      }
      material.color = grayHex(value);
      material.emissive = 0;
      material.emissiveIntensity = 0;
    } else if (grayOriginals.has(material)) {
      const original = grayOriginals.get(material);
      material.color = original.color;
      material.emissive = original.emissive;
      material.emissiveIntensity = original.emissiveIntensity;
    }
  }

  function applyCarriers() {
    for (const key of Object.keys(appliedCarriers)) delete appliedCarriers[key];
    for (const [key, tank] of tanks) {
      const type = carrierByKind[key] ?? carrierAll[0];
      if (type && tank.setCarrier(type)) appliedCarriers[key] = type;
    }
  }

  function applyGrayscale(on) {
    for (const tank of tanks.values()) {
      tank.materials.forEach((material, index) => {
        setMaterialGray(material, on, GRAY_ROLE[index] ?? GRAY_ROLE[1]);
      });
    }
    setMaterialGray(groundMaterial, on, 0.055);
    if (on) tanks.get("boss")?.setCycling(false);
    grayscale = on;
  }

  buildTanks();
  applyConfiguredDamage();
  applyCarriers();
  if (grayscale) applyGrayscale(true);

  const camera = view === "closeup"
    ? closeupCamera(canvas, tanks.get(closeKind), closeAngle)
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

  function tankState(key, tank) {
    tank.root.updateMatrixWorld(true);
    const muzzle = tank.shootPoint.getWorldPosition(new Vector3());
    const yaw = tank.root.rotation.y;
    let trackPad = null;
    (function findPad(node) {
      if (trackPad) return;
      if (node.isMesh && node.name.startsWith("TrackPad_")) {
        const point = node.getWorldPosition(new Vector3());
        trackPad = { x: point.x, y: point.y, z: point.z };
        return;
      }
      for (const child of node.children ?? []) findPad(child);
    })(tank.root);
    return {
      kind: tank.kind,
      key,
      position: { x: tank.root.position.x, y: tank.root.position.y, z: tank.root.position.z },
      yaw,
      forward: { x: -Math.sin(yaw), z: -Math.cos(yaw) },
      muzzle: { x: muzzle.x, y: muzzle.y, z: muzzle.z },
      trackPad,
      attached: tank.root.parent === app.scene,
      materialColors: tank.materials.map((material) => material.color),
      ...collectModelCounts(tank.root),
    };
  }

  function states() {
    return [...tanks.entries()].map(([key, tank]) => tankState(key, tank));
  }

  function survey() {
    const entries = states();
    const geometries = new Set();
    for (const tank of tanks.values()) {
      for (const geometry of collectGeometrySet(tank.root)) geometries.add(geometry);
    }
    return {
      view,
      face,
      grayscale,
      night,
      kinds: [...tanks.keys()],
      sceneChildren: app.scene.children.length,
      uniqueGeometries: geometries.size,
      meshTotal: entries.reduce((sum, entry) => sum + entry.meshes, 0),
      states: entries,
    };
  }

  function collectGeometrySet(root) {
    const geometries = new Set();
    (function walk(node) {
      if (node.isMesh) geometries.add(node.geometry);
      for (const child of node.children ?? []) walk(child);
    })(root);
    return geometries;
  }

  async function rebuild() {
    const previous = [...tanks.values()];
    for (const tank of previous) tank.dispose();
    const stillAttached = previous.filter((tank) => tank.root.parent !== null).length;
    tanks.clear();
    buildTanks();
    applyConfiguredDamage();
    applyCarriers();
    if (grayscale) applyGrayscale(true);
    await app.commit();
    const entry = {
      rebuild: rebuildLog.length + 1,
      disposed: previous.length,
      stillAttached,
      ...survey(),
    };
    rebuildLog.push(entry);
    note("rebuild", { rebuild: entry.rebuild, sceneChildren: entry.sceneChildren, meshTotal: entry.meshTotal });
    return entry;
  }

  window.__tankPreview = {
    app,
    kinds: () => [...tanks.keys()],
    frames: () => rebuildLog.length,
    state: states,
    survey,
    async rebuild() {
      const entry = await rebuild();
      return {
        rebuild: entry.rebuild,
        disposed: entry.disposed,
        stillAttached: entry.stillAttached,
        sceneChildren: entry.sceneChildren,
        meshTotal: entry.meshTotal,
        kinds: entry.kinds,
      };
    },
    setDamage(kind, health) {
      const tank = tanks.get(kind);
      if (!tank) return false;
      tank.setDamage(health, MAX_HEALTH[tank.kind]);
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
    setGrayscale(on) {
      applyGrayscale(Boolean(on));
      flush();
      return grayscale;
    },
    advance(kind, distance) {
      const tank = tanks.get(kind);
      if (!tank) return false;
      const moved = tank.advance(distance);
      flush();
      return moved;
    },
    frame() {
      return typeof engine.get_frame_counter === "function" ? engine.get_frame_counter() : null;
    },
  };

  Object.assign(report, {
    state: "ready",
    view,
    face,
    grayscale,
    kinds: [...tanks.keys()],
    family: view === "family" ? TANK_FAMILY_KINDS : null,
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
    survey: {
      enumerable: true,
      get() {
        return survey();
      },
    },
  });

  say([
    `tank preview ${view} face=${face} gray=${grayscale ? "on" : "off"} kinds=${[...tanks.keys()].join(",")}`,
    `labels ${[...tanks.values()].map((tank) => TANK_KIND_LABELS[tank.kind]).join(",")}`,
    `damage ${damageSpec || "none"}  carrier ${carrierSpec || "none"}  bossHue=${bossHue ?? "cycling"}`,
    `pin ${pin.source.revision.slice(0, 12)}  sdk ${pin.packages["@vrpai/sdk"].version}  first frame #${firstFrame}`,
  ]);
}

main().catch((err) => {
  Object.assign(report, { state: "error", error: String(err?.stack ?? err) });
  hud.innerHTML = `<span class="err">${String(err?.stack ?? err)}</span>`;
});
