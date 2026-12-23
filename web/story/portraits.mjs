import { mix } from "./backdrop.mjs";
import { CAST } from "./cast.mjs";

export const PORTRAITS = Object.freeze({ base: "./story/portraits/" });

export const CAST_COLOURS = Object.freeze({
  lan: "#f2c14e",
  wei: "#e08a3c",
  man: "#5cc8ff",
  batu: "#8fbf6a",
  xu: "#36d6c3",
  yan: "#e9edf5",
  ye: "#a9a4e8",
  gu: "#ff6a5a",
});

const HEAD = "M150 74c40 0 60 30 58 72-2 44-26 82-58 82s-56-38-58-82c-2-42 18-72 58-72z";
const NECK = "M118 200h64v96h-64z";

const FIGURES = Object.freeze({
  lan: Object.freeze({
    body: "M22 400c2-70 24-112 72-130l34-14c12 14 32 14 44 0l34 14c48 18 70 60 72 130z",
    back: "M84 150c-8-58 22-96 66-96s74 38 66 96c-3 34 8 66 2 98-20 14-116 14-136 0-6-32 5-64 2-98z",
    top: "M90 138c0-48 24-74 60-74s60 26 60 74c-14-22-34-36-60-36s-46 14-60 36z",
    trim: "M112 266l38 40 38-40M150 306v94",
  }),
  wei: Object.freeze({
    body: "M4 400c0-78 26-116 82-132l36-12c16 12 40 12 56 0l36 12c56 16 82 54 82 132z",
    back: "",
    top: "M82 124c0-44 28-70 68-70s68 26 68 70l22 8c2 8-6 12-16 12H92c-8 0-12-10-10-20z",
    trim: "M96 264l-8 136M204 264l8 136M88 330h124",
  }),
  man: Object.freeze({
    body: "M30 400c2-66 26-106 70-124l28-12c12 12 32 12 44 0l28 12c44 18 68 58 70 124z",
    back: "M88 132c-26 12-42 50-34 92 20 6 38-6 42-30zM212 132c26 12 42 50 34 92-20 6-38-6-42-30z",
    top: "M86 132c-2-50 26-78 64-78s66 28 64 78c-10 2-16-6-20-14-26 8-62 8-88 0-4 8-10 16-20 14zM96 106c0-14 22-20 54-20s54 6 54 20-14 22-30 20c-10-2-14-10-24-10s-14 8-24 10c-16 2-30-6-30-20z",
    trim: "M100 276c14 28 86 28 100 0M150 298v102",
  }),
  batu: Object.freeze({
    body: "M0 400c0-84 24-124 84-138l34-10c18 14 46 14 64 0l34 10c60 14 84 54 84 138z",
    back: "M80 128c0-52 28-80 70-80s70 28 70 80l6 62c-10 12-20 8-22-6H96c-2 14-12 18-22 6z",
    top: "M82 132c-2-54 26-84 68-84s70 30 68 84c-20-14-42-20-68-20s-48 6-68 20zM150 48v64",
    trim: "M70 280l80 44 80-44M150 324v76",
  }),
  xu: Object.freeze({
    body: "M26 400c2-68 24-110 70-128l32-12c12 12 32 12 44 0l32 12c46 18 68 60 70 128z",
    back: "M70 178c-6-74 26-128 80-128s86 54 80 128c-2 38 14 66 24 92-46 28-162 28-208 0 10-26 26-54 24-92z",
    top: "M92 152c-4-54 18-86 58-86s62 32 58 86c-10-32-30-50-58-50s-48 18-58 50z",
    trim: "M60 292c40 34 140 34 180 0",
  }),
  yan: Object.freeze({
    body: "M20 400c2-70 24-108 72-126l32-12c12 12 40 12 52 0l32 12c48 18 70 56 72 126z",
    back: "M84 138c-8 2-14 14-14 28s6 26 14 28zM216 138c8 2 14 14 14 28s-6 26-14 28z",
    top: "M86 140c-6-52 22-82 66-82s70 30 62 82c-8-16-16-26-28-32-24 10-52 6-74-6-10 10-20 22-26 38z",
    trim: "M96 264l-12 136M204 264l12 136M150 296v104M82 192c4 24 20 34 42 36",
  }),
  ye: Object.freeze({
    body: "M14 400c0-72 24-112 76-128l30-14 30 26 30-26 30 14c52 16 76 56 76 128z",
    back: "",
    top: "M74 116c10-40 38-62 76-62s66 22 76 62c-22 8-48 12-76 12s-54-4-76-12zM88 118c18 10 40 14 62 14s44-4 62-14l4 16c-16 12-40 18-66 18s-50-6-66-18z",
    trim: "M120 262l30 34 30-34M150 296v104M52 296h42M206 296h42",
  }),
  gu: Object.freeze({
    body: "M10 400c0-76 26-114 80-130l30-14c14 18 46 18 60 0l30 14c54 16 80 54 80 130z",
    back: "M86 146c-10-52 18-90 64-90s74 38 64 90c-2 14-4 26-8 36H94c-4-10-6-22-8-36z",
    top: "M88 142c-2-50 22-78 62-78s64 28 62 78c-8-20-18-34-34-40-22 6-46 4-60-4-14 8-24 24-30 44z",
    trim: "M96 268l54 70 54-70M112 398l38-60 38 60",
  }),
});

let drawn = 0;

export function silhouetteSvg(who) {
  const { call, side } = CAST[who];
  const colour = CAST_COLOURS[who];
  const { body, back, top, trim } = FIGURES[who];
  const [near, far] = side === "own" ? [1, 0] : [0, 1];
  drawn += 1;
  const id = `story-${who}-${drawn}`;
  const tone = (k) => mix("#0d1421", colour, k);
  const shade = (name, from, to) => `<linearGradient id="${id}-${name}" x1="${far}" y1="0.7" x2="${near}" y2="0.2"><stop offset="0" stop-color="${tone(from)}"/><stop offset="1" stop-color="${tone(to)}"/></linearGradient>`;
  const rim = `stroke="url(#${id}-rim)" stroke-width="3.5" stroke-linejoin="round" stroke-linecap="round"`;
  const layer = (path, name) => (path === "" ? "" : `<path d="${path}" fill="url(#${id}-${name})" ${rim}/>`);
  return `<svg class="story-silhouette" viewBox="0 0 300 400" aria-hidden="true">
<defs>${shade("back", 0.04, 0.16)}${shade("skin", 0.12, 0.46)}${shade("body", 0.06, 0.26)}${shade("top", 0.08, 0.34)}
<linearGradient id="${id}-rim" gradientUnits="userSpaceOnUse" x1="${far * 300}" y1="300" x2="${near * 300}" y2="120"><stop offset="0.42" stop-color="${colour}" stop-opacity="0"/><stop offset="0.85" stop-color="${colour}"/></linearGradient>
</defs>
${layer(back, "back")}<path d="${NECK}" fill="${tone(0.1)}"/>${layer(HEAD, "skin")}${layer(body, "body")}${layer(top, "top")}
<path d="${trim}" fill="none" stroke="${colour}" stroke-width="3" stroke-opacity="0.22" stroke-linecap="round"/>
<text x="150" y="346" text-anchor="middle" font-size="26" font-weight="800" letter-spacing="5" fill="${colour}" stroke="${tone(0.1)}" stroke-width="7" paint-order="stroke">${call}</text>
</svg>`;
}

export function readPortraitManifest(value) {
  const { format, faces } = value ?? {};
  if (typeof format !== "string" || !/^[a-z0-9]{3,5}$/.test(format) || !Array.isArray(faces)) return null;
  return { format, faces: new Set(faces.filter((face) => typeof face === "string")) };
}

export function createPortraits({ document, fetch: fetcher = globalThis.fetch?.bind(globalThis), base = PORTRAITS.base }) {
  let table = null;
  let loading = null;
  const images = new Map();

  function manifest() {
    loading ??= fetcher(`${base}manifest.json`)
      .then((response) => (response.ok === false ? null : response.json()))
      .then((value) => {
        table = readPortraitManifest(value);
      })
      .catch(() => {});
    return loading;
  }

  function image(who, face) {
    const key = `${who}-${face}`;
    if (table === null || !table.faces.has(key)) return null;
    if (!images.has(key)) {
      const node = document.createElement("img");
      const entry = { node, ready: false };
      node.alt = "";
      node.addEventListener("load", () => {
        entry.ready = true;
      });
      node.src = `${base}${key}.${table.format}`;
      images.set(key, entry);
    }
    return images.get(key);
  }

  return {
    preload: (lines) => manifest().then(() => {
      for (const { who, face } of lines) image(who, face);
    }),
    element(who, face) {
      const holder = document.createElement("div");
      holder.className = "story-portrait";
      holder.dataset.who = who;
      holder.dataset.face = face;
      holder.innerHTML = silhouetteSvg(who);
      const swap = () => {
        const entry = image(who, face);
        if (entry === null) return;
        const show = () => holder.replaceChildren(entry.node.cloneNode());
        if (entry.ready) show();
        else entry.node.addEventListener("load", show, { once: true });
      };
      if (table !== null) swap();
      else manifest().then(swap);
      return holder;
    },
  };
}
