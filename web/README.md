# vrpai web slice

Browser slice of 3D Battle City on the vrpai WebGPU/WASM engine. The engine and
SDK are vendored, pinned to `KaolaBrother/vrpai-cli@799453c8cac9e071df7bece65dd0808c561bdd57`
(see `vendor/vrpai-pin.json` for package versions, tarball digests and the wasm
SHA-256 — the engine binary itself is never rebuilt here).

## Requirements

- Node.js >= 20.19 and `openssl` (macOS ships both)
- A WebGPU-capable browser (Chrome/Edge on macOS; Safari 18+)

## Build (clean checkout)

```sh
cd web
npm install
```

The install unpacks the two pinned tarballs in `vendor/` into `node_modules/`.
There is no other build step — the page runs the shipped ESM bundles directly
through an import map.

## Launch (HTTPS)

```sh
npm run serve
```

First run generates a self-signed localhost certificate into `.certs/` (gitignored).
The server binds `https://localhost:8443` — open it in your browser and accept
the certificate prompt. `PORT=<port>` overrides the port.

The page renders a procedural brick wall on a WebGPU canvas and shows the pinned
revision, wasm digest, WebGPU adapter and live frame counter in the HUD.
