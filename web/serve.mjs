import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { createServer } from "node:https";
import { extname, join, normalize, sep } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL(".", import.meta.url));
const sliceRoot = fileURLToPath(new URL("../slice/", import.meta.url));
const certDir = join(root, ".certs");
const keyPath = join(certDir, "key.pem");
const certPath = join(certDir, "cert.pem");

if (!existsSync(keyPath) || !existsSync(certPath)) {
  mkdirSync(certDir, { recursive: true });
  execFileSync(
    "openssl",
    [
      "req", "-x509", "-newkey", "rsa:2048", "-nodes",
      "-keyout", keyPath,
      "-out", certPath,
      "-days", "365",
      "-subj", "/CN=localhost",
      "-addext", "subjectAltName=DNS:localhost,IP:127.0.0.1",
    ],
    { stdio: "inherit" },
  );
}

const mimeTypes = new Map([
  [".html", "text/html; charset=utf-8"],
  [".js", "text/javascript; charset=utf-8"],
  [".mjs", "text/javascript; charset=utf-8"],
  [".json", "application/json; charset=utf-8"],
  [".css", "text/css; charset=utf-8"],
  [".wasm", "application/wasm"],
  [".mp3", "audio/mpeg"],
  [".png", "image/png"],
  [".svg", "image/svg+xml"],
  [".webp", "image/webp"],
  [".ico", "image/x-icon"],
  [".glb", "model/gltf-binary"],
]);

const port = Number(process.env.PORT ?? process.argv[2] ?? 8443);

let gameRevision = "";
try {
  gameRevision = execFileSync("git", ["rev-parse", "HEAD"], {
    cwd: fileURLToPath(new URL("..", import.meta.url)),
    encoding: "utf8",
  }).trim();
} catch {}

const server = createServer(
  { key: readFileSync(keyPath), cert: readFileSync(certPath) },
  async (req, res) => {
    let pathname = "/";
    try {
      pathname = decodeURIComponent(new URL(req.url ?? "/", "https://localhost").pathname);
    } catch {
      res.writeHead(400).end();
      return;
    }
    if (pathname === "/game-revision.txt") {
      res.writeHead(200, {
        "content-type": "text/plain; charset=utf-8",
        "cache-control": "no-store",
      });
      res.end(`${gameRevision}\n`);
      return;
    }
    if (pathname.endsWith("/")) pathname += "index.html";
    const segments = pathname.split(sep === "\\" ? /[\\/]/ : "/").filter(Boolean);
    const underSlice = segments[0] === "slice";
    const base = underSlice ? sliceRoot : root;
    const parts = underSlice ? segments.slice(1) : segments;
    const file = normalize(join(base, ...parts));
    if (!file.startsWith(base) || parts.length === 0 || parts.some((s) => s.startsWith("."))) {
      res.writeHead(403).end();
      return;
    }
    try {
      const body = await readFile(file);
      res.writeHead(200, {
        "content-type": mimeTypes.get(extname(file)) ?? "application/octet-stream",
        "cache-control": "no-store",
      });
      res.end(body);
    } catch {
      res.writeHead(404).end("not found");
    }
  },
);

server.listen(port, "127.0.0.1", () => {
  console.log(`3dbattlecity web slice: https://localhost:${port}`);
});
