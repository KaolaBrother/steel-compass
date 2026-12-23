import { Mesh, MeshStandardMaterial, Object3D, Vector3 } from "@vrpai/sdk";
import { createFxBatch } from "../fx-batch.mjs";
import { uv2SphereGeometry } from "../fx-cards.mjs";
import { enter, leave, shown, stow } from "../fx-park.mjs";
import { EXPLOSIONS, hash } from "./explosions.mjs";
import { ordnanceShape } from "./ordnance-models.mjs";

export const ORDNANCE_VIEW = Object.freeze({
  scale: Object.freeze({ missile: 1.35, bomb: 1.3, bomber: 1.15, micro: 0.6, rocket: 0.95, grenade: 1.1 }),
  cap: 32,
  ready: Object.freeze({ bomb: 2 }),
  micro: Object.freeze({ blast: 0.7 }),
  rocket: Object.freeze({ lift: 0.9 }),
  slope: 5,
  flame: Object.freeze({ length: 0.55, width: 0.13, color: 0xffd27a, emissive: 0xff7a18, intensity: 4.2 }),
  spacing: Object.freeze({ high: 0.5, low: 0.7, crowd: 0.35 }),
  launch: Object.freeze({ puffs: Object.freeze({ high: 6, low: 3 }), life: 1.3, size: Object.freeze([0.35, 1.25]), speed: 1.6, color: 0xb9b2a4 }),
});

const AREA_SHELLS = new Set(["field-shell", "iron-rain-shell", "gunboat-shelled", "crown-shelled"]);
const BLAST_EVENTS = new Set(["missile-impact", "missile-wall-impact", "missile-ground-impact"]);
const UP = new Vector3(0, 1, 0);

export function createOrdnanceView(scene, { explosions, height = () => 0 }) {
  const { tier, spawn, blast, puff } = explosions;
  const missiles = new Map();
  const bombs = new Map();
  const spare = { bomb: [] };
  let bomber = null;
  let seed = 0;
  const stats = { missiles: 0, bombs: 0, bombers: 0, launches: 0 };
  const made = { bomb: 0 };
  const scratch = new Vector3();

  const bodyMaterial = new MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.5, metalness: 0.25 });
  const flameGeometry = uv2SphereGeometry(1, 10, 8);
  const flameMaterial = new MeshStandardMaterial({ color: ORDNANCE_VIEW.flame.color, emissive: ORDNANCE_VIEW.flame.emissive, emissiveIntensity: ORDNANCE_VIEW.flame.intensity, transparent: true, opacity: 0.9, depthWrite: false, roughness: 0.4, metalness: 0 });

  function body(kind, name, castShadow = false) {
    const shape = ordnanceShape(kind);
    const mesh = new Mesh(shape.geometry, bodyMaterial);
    mesh.name = name;
    mesh.castShadow = castShadow;
    mesh.receiveShadow = false;
    return { mesh, forward: new Vector3(shape.forward.x, shape.forward.y, shape.forward.z), baked: shape.baked };
  }

  const missileShape = ordnanceShape("missile");
  const missileForward = new Vector3(missileShape.forward.x, missileShape.forward.y, missileShape.forward.z);
  const bodies = createFxBatch(scene, { name: "fx:ordnance:missile", geometry: missileShape.geometry, material: bodyMaterial, cap: ORDNANCE_VIEW.cap });
  bodies.mesh.castShadow = true;
  const flames = createFxBatch(scene, { name: "fx:ordnance:flame", geometry: flameGeometry, material: flameMaterial, cap: ORDNANCE_VIEW.cap });

  const makers = {
    bomb: (index) => body("bomb", `fx:ordnance:bomb:${index}`),
  };

  function draw(kind) {
    if (spare[kind].length > 0) return spare[kind].pop();
    made[kind] += 1;
    return makers[kind](made[kind]);
  }

  function shelve(kind, shape) {
    leave(shape.mesh);
    spare[kind].push(shape);
  }

  function orient(mesh, forward, dx, dy, dz) {
    const length = Math.hypot(dx, dy, dz);
    if (!(length > 1e-6)) return;
    scratch.set(dx / length, dy / length, dz / length);
    mesh.quaternion.setFromUnitVectors(forward, scratch);
  }

  function launch(event) {
    if (!Number.isFinite(event.x) || !Number.isFinite(event.y)) return;
    const L = ORDNANCE_VIEW.launch;
    const ground = height(event.x, event.y);
    const n = L.puffs[tier()];
    seed += 1;
    for (let i = 0; i < n; i += 1) {
      const angle = (i / n) * Math.PI * 2 + hash(seed, i) * 0.8;
      spawn("puff", {
        x: event.x + Math.cos(angle) * 0.3,
        y: ground + 0.35,
        z: event.y + Math.sin(angle) * 0.3,
        vx: Math.cos(angle) * L.speed,
        vy: 0.5,
        vz: Math.sin(angle) * L.speed,
        life: L.life,
        s0: L.size[0],
        s1: L.size[1],
        color0: 0xffc070,
        color1: L.color,
        emissive: 0xff7a18,
        heat: 0.12,
        e0: 1.8,
        e1: 0,
        opacity: 0.66,
        fadeAt: 0.35,
      });
    }
    stats.launches += 1;
  }

  function syncMissiles(list, dt) {
    const live = new Set();
    const spacing = ORDNANCE_VIEW.spacing[tier()] * (1 + Math.max(0, list.length - 2) * ORDNANCE_VIEW.spacing.crowd);
    for (const m of list) {
      live.add(m.id);
      let view = missiles.get(m.id);
      if (!view) {
        view = { mesh: new Object3D(), flame: new Object3D(), last: null, age: 0, small: m.kind === "drone", burst: m.burst ?? 0, at: null };
        missiles.set(m.id, view);
        stats.missiles += 1;
      }
      view.age += dt;
      view.at = { x: m.x, a: m.altitude, y: m.y };
      const s = m.scale ?? (view.small ? ORDNANCE_VIEW.scale.micro : ORDNANCE_VIEW.scale.missile);
      const l = Math.hypot(m.dx, m.dy, m.dAltitude) || 1;
      const dx = m.dx / l;
      const dy = m.dy / l;
      const da = m.dAltitude / l;
      view.mesh.position.set(m.x, m.altitude, m.y);
      view.mesh.scale.set(s, s, s);
      orient(view.mesh, missileForward, dx, da, dy);
      bodies.add(view.mesh);
      const F = ORDNANCE_VIEW.flame;
      const flicker = 0.85 + 0.3 * hash(Math.floor(view.age * 30), m.x);
      const tail = 0.6 * s + F.length * 0.9 * flicker;
      view.flame.position.set(m.x - dx * tail, m.altitude - da * tail, m.y - dy * tail);
      view.flame.scale.set(F.width * s, F.length * flicker, F.width * s);
      orient(view.flame, UP, dx, da, dy);
      flames.add(view.flame);
      const tx = m.x - dx * 0.8 * s;
      const ta = m.altitude - da * 0.8 * s;
      const ty = m.y - dy * 0.8 * s;
      if (view.last === null) view.last = { x: tx, a: ta, y: ty };
      let gap = Math.hypot(tx - view.last.x, ta - view.last.a, ty - view.last.y);
      let emitted = 0;
      while (gap >= spacing && emitted < 4) {
        const f = spacing / gap;
        view.last = { x: view.last.x + (tx - view.last.x) * f, a: view.last.a + (ta - view.last.a) * f, y: view.last.y + (ty - view.last.y) * f };
        puff(view.last.x, view.last.a, view.last.y);
        gap -= spacing;
        emitted += 1;
      }
      if (emitted === 4) view.last = { x: tx, a: ta, y: ty };
    }
    for (const [id, view] of missiles) {
      if (live.has(id)) continue;
      if (view.burst > 0 && view.at) blast(view.at.x, view.at.y, view.at.a, view.burst);
      missiles.delete(id);
    }
    bodies.flush();
    flames.flush();
  }

  function syncBombs(list) {
    const live = new Set();
    for (const b of list) {
      const id = b.id ?? `${b.position.x}:${b.position.z}`;
      live.add(id);
      let view = bombs.get(id);
      if (!view) {
        const shape = draw("bomb");
        view = { shape, mesh: shape.mesh, forward: shape.forward, last: null };
        bombs.set(id, view);
        stats.bombs += 1;
      }
      const p = b.position;
      const s = b.scale ?? ORDNANCE_VIEW.scale.bomb;
      view.mesh.position.set(p.x, Math.max(p.y, height(p.x, p.z) + 0.3), p.z);
      view.mesh.scale.set(s, s, s);
      const v = view.last ? { x: p.x - view.last.x, y: p.y - view.last.y, z: p.z - view.last.z } : { x: 0, y: -1, z: 0 };
      if (Math.hypot(v.x, v.y, v.z) > 1e-5) orient(view.mesh, view.forward, v.x, Math.min(v.y, -1e-3), v.z);
      view.last = { x: p.x, y: p.y, z: p.z };
      enter(scene, view.mesh);
    }
    for (const [id, view] of bombs) {
      if (live.has(id)) continue;
      shelve("bomb", view.shape);
      bombs.delete(id);
    }
  }

  function syncBomber(pass) {
    const b = pass?.bomber;
    if (!b || b.active !== true) {
      if (bomber) leave(bomber.mesh);
      return;
    }
    if (!bomber) {
      bomber = body("bomber", "fx:ordnance:bomber", true);
      stats.bombers += 1;
    }
    const s = ORDNANCE_VIEW.scale.bomber;
    bomber.mesh.position.set(b.position.x, b.position.y, b.position.z);
    bomber.mesh.scale.set(s, s, s);
    orient(bomber.mesh, bomber.forward, b.direction.x, 0, b.direction.z);
    enter(scene, bomber.mesh);
  }

  for (const [kind, count] of Object.entries(ORDNANCE_VIEW.ready)) {
    for (const shape of Array.from({ length: count }, () => draw(kind))) {
      stow(scene, shape.mesh);
      spare[kind].push(shape);
    }
  }

  return {
    frame({ dt = 0, missiles: list = [], rockets = [], grenades = [], air = null, events = [] }) {
      for (const event of events) {
        if (event.type === "missile-launched") {
          if (event.kind !== "drone" && event.tower !== true) launch(event);
        }
        else if (BLAST_EVENTS.has(event.type)) blast(event.x, event.y, event.altitude, missiles.get(event.id)?.small ? ORDNANCE_VIEW.micro.blast : EXPLOSIONS.blast.missile);
        else if (event.type === "bomb-exploded" && event.position) blast(event.position.x, event.position.z, event.position.y, event.radius ?? 3);
        else if (AREA_SHELLS.has(event.type)) blast(event.x, event.y, height(event.x, event.y), event.radius);
        else if (event.type === "mortar-impact" && event.gun === "grenade") blast(event.x, event.y, height(event.x, event.y), event.blast);
      }
      syncMissiles(rockets.length > 0 ? [...list, ...rockets] : list, dt);
      syncBombs(grenades.length > 0 ? [...(air?.bombs ?? []), ...grenades] : air?.bombs ?? []);
      syncBomber(air);
    },
    clear() {
      missiles.clear();
      bodies.flush();
      flames.flush();
      for (const view of bombs.values()) shelve("bomb", view.shape);
      bombs.clear();
      if (bomber) leave(bomber.mesh);
    },
    snapshot() {
      const kit = explosions.snapshot();
      return {
        tier: tier(),
        baked: { missile: ordnanceShape("missile").baked, bomb: ordnanceShape("bomb").baked, bomber: ordnanceShape("bomber").baked },
        missiles: missiles.size,
        bombs: bombs.size,
        bomber: shown(bomber?.mesh),
        active: kit.active,
        pooled: kit.pooled,
        started: { ...kit.started, ...stats },
      };
    },
  };
}
