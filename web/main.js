import {
  AmbientLight,
  App,
  BoxGeometry,
  CanvasTexture,
  DirectionalLight,
  HemisphereLight,
  Mesh,
  MeshStandardMaterial,
  PerspectiveCamera,
  PlaneGeometry,
} from "@vrpai/sdk";
import { WebGPURenderer } from "@vrpai/sdk/webgpu";
import * as engine from "@vrpai/web-engine";

const hud = document.getElementById("hud");
const report = { state: "boot" };
window.__vrpaiReport = report;

function say(lines) {
  hud.textContent = lines.join("\n");
}

function makeBrickTexture() {
  const canvas = document.createElement("canvas");
  canvas.width = 128;
  canvas.height = 64;
  const g = canvas.getContext("2d");
  g.fillStyle = "#93331f";
  g.fillRect(0, 0, 128, 64);
  for (let i = 0; i < 320; i += 1) {
    const x = (i * 53 + 11) % 128;
    const y = (i * 97 + 7) % 64;
    g.fillStyle = i % 3 === 0 ? "#7d2a1b" : "#a03d26";
    g.globalAlpha = 0.28 + ((i * 13) % 10) / 40;
    g.fillRect(x, y, 3 + (i % 4), 2);
  }
  g.globalAlpha = 1;
  g.strokeStyle = "#cbbfa8";
  g.lineWidth = 6;
  g.strokeRect(0, 0, 128, 64);
  g.strokeStyle = "#c05a40";
  g.lineWidth = 2;
  g.strokeRect(5, 5, 118, 54);
  g.fillStyle = "rgba(255,255,255,0.10)";
  g.fillRect(6, 6, 116, 8);
  g.fillStyle = "rgba(0,0,0,0.18)";
  g.fillRect(6, 50, 116, 8);
  return new CanvasTexture(canvas);
}

function makeWall() {
  const texture = makeBrickTexture();
  const variants = [0xffffff, 0xf2d8cc, 0xe8c2b2].map(
    (color) => new MeshStandardMaterial({ color, map: texture, roughness: 0.9 }),
  );
  const geometry = new BoxGeometry(2, 1, 1);
  const wall = [];
  const rows = 4;
  const cols = 6;
  for (let row = 0; row < rows; row += 1) {
    const offset = row % 2 === 0 ? 0 : 1;
    for (let col = -1; col < cols; col += 1) {
      const brick = new Mesh(geometry, variants[(row + col + 10) % variants.length]);
      brick.position.set((col + offset) * 2 - (cols - 1), row + 0.5, 0);
      wall.push(brick);
    }
  }
  return wall;
}

async function adapterInfo() {
  const adapter = await navigator.gpu?.requestAdapter({ powerPreference: "high-performance" });
  if (!adapter) return { available: false };
  const info = adapter.info ?? {};
  return {
    available: true,
    vendor: info.vendor ?? "",
    architecture: info.architecture ?? "",
    device: info.device ?? "",
    description: info.description ?? "",
    isFallbackAdapter: info.isFallbackAdapter ?? adapter.isFallbackAdapter ?? null,
  };
}

async function main() {
  const pin = await fetch("/vendor/vrpai-pin.json").then((r) => r.json());
  const canvas = document.getElementById("scene");
  const renderer = new WebGPURenderer({ canvas, engine });
  await renderer.init();

  const app = new App({ renderer });
  const camera = new PerspectiveCamera(50, 16 / 9, 0.1, 500);
  camera.position.set(9.5, 5, 12);
  camera.lookAt(0, 1.6, 0);
  app.setCamera(camera);

  const sun = new DirectionalLight(0xfff0dd, 2.8);
  sun.position.set(6, 10, 8);
  sun.target.set(0, 1.5, 0);
  app.scene.add(sun);
  app.scene.add(new AmbientLight(0xaec4e8, 0.6));
  app.scene.add(new HemisphereLight(0x9fb8e8, 0x3a4a3a, 0.7));

  const ground = new Mesh(
    new PlaneGeometry(40, 40),
    new MeshStandardMaterial({ color: 0x2e4433, roughness: 1 }),
  );
  ground.rotation.x = -Math.PI / 2;
  app.scene.add(ground);

  for (const brick of makeWall()) app.scene.add(brick);

  const loose = new Mesh(
    new BoxGeometry(2, 1, 1),
    new MeshStandardMaterial({ color: 0xffffff, map: makeBrickTexture(), roughness: 0.9 }),
  );
  loose.position.set(4.5, 0.5, 3.5);
  loose.rotation.y = 0.6;
  app.scene.add(loose);

  say(["engine up — committing the brick scene…"]);
  const result = await app.commit();
  const adapter = await adapterInfo();
  const firstFrame = typeof engine.get_frame_counter === "function" ? engine.get_frame_counter() : null;

  Object.assign(report, {
    state: "ready",
    pinRevision: pin.source.revision,
    packages: pin.packages,
    adapter,
    userAgent: navigator.userAgent,
    commitCommandCount: result?.commandCount ?? null,
    firstFrame,
    get frameNow() {
      return typeof engine.get_frame_counter === "function" ? engine.get_frame_counter() : null;
    },
  });

  const lines = [
    `vrpai pin   ${pin.source.revision.slice(0, 12)}  sdk ${pin.packages["@vrpai/sdk"].version}  engine ${pin.packages["@vrpai/web-engine"].version}`,
    `wasm sha256 ${pin.packages["@vrpai/web-engine"].wasm_sha256.slice(0, 16)}…`,
    `adapter     ${adapter.available ? `${adapter.vendor} ${adapter.architecture} ${adapter.device}`.trim() || "webgpu adapter" : "unavailable"}`,
    `browser     ${navigator.userAgent}`,
    `frame       first presented #${firstFrame}  live #…`,
  ];
  say(lines);
  if (typeof engine.get_frame_counter === "function") {
    setInterval(() => {
      lines[4] = `frame       first presented #${firstFrame}  live #${engine.get_frame_counter()}`;
      say(lines);
    }, 500);
  }
}

main().catch((err) => {
  Object.assign(report, { state: "error", error: String(err?.stack ?? err) });
  hud.innerHTML = `<span class="err">${String(err?.stack ?? err)}</span>`;
});
