# Deployment guide

**[English](deployment.md) | [简体中文](deployment.zh-CN.md)**

Steel Compass is a static site. It has no backend, database or account system; progress is saved
in the player's browser. To play on your own computer, follow
[Play it locally](../README.md#play-it-locally) instead.

Hosting must stay noncommercial, and the copy must carry the license terms: see
[LICENSE](../LICENSE).

## 1. Build the site folder

You need git, Node.js 20.19 or newer and npm. The commands are for macOS or Linux.

```sh
git clone https://github.com/KaolaBrother/steel-compass.git
cd steel-compass
(cd web && npm ci)
mkdir ../steel-compass-site
cp -R web slice ../steel-compass-site/
cd ../steel-compass-site
rm -rf web/.certs
mv web/node_modules web/lib
sed 's#node_modules/#lib/#g' ../steel-compass/web/index.html > web/index.html
echo '<!doctype html><meta http-equiv="refresh" content="0; url=web/">' > index.html
```

The folder is about 125 MB. `web/` and `slice/` must stay side by side, because the page loads the
simulation from `../slice/`. The engine moves from `node_modules/` to `lib/` because some hosts
skip folders named `node_modules`.

## 2. Try it

In `steel-compass-site`:

```sh
python3 -m http.server 8000 --directory .
```

Open <http://localhost:8000>. The main menu should appear.

## 3. Put it online

Upload everything in `steel-compass-site` to any static host. A subfolder of a site works too.

- **HTTPS is required.** Browsers offer WebGPU only on HTTPS pages and on `localhost`.
- **File types matter.** `.mjs` must be served as `text/javascript` and `.wasm` as
  `application/wasm`.
- **Check the limits of your host:** about 2,200 files, the largest about 14 MB.

An example for nginx (adapt the names and paths; this file has not been run as written):

```nginx
server {
    listen 443 ssl;
    server_name game.example.com;
    ssl_certificate     /etc/ssl/game.example.com.pem;
    ssl_certificate_key /etc/ssl/game.example.com.key;

    root /var/www/steel-compass-site;
    index index.html;

    location ~ \.mjs$  { types {} default_type text/javascript; }
    location ~ \.wasm$ { types {} default_type application/wasm; }
}
```

## 4. Update or roll back

Pull the new version and build a fresh folder under another name, try it, then switch the host to
it. Keep the old folder: switching back is the rollback.

## When it does not work

| What you see | Cause |
| --- | --- |
| A message that WebGPU is missing | the browser has no WebGPU, or the page is not on HTTPS |
| A blank page and "MIME type" in the console | `.mjs` or `.wasm` is served with the wrong type |
| 404 for `/slice/...` | `slice/` was not uploaded beside `web/` |
| 404 for `lib/@vrpai/...` | `npm ci` was skipped, or the host dropped the folder |
| A blank page after opening the file directly | the page needs a web server |
