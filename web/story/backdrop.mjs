const W = 1600;
const H = 900;
const INK = "#0a101b";
const WARM = "#ffd27a";

const SKIES = Object.freeze({
  sunrise: Object.freeze({ top: "#1a2747", mid: "#75587c", low: "#eda371", disc: "#ffe3b0", at: Object.freeze([640, 452, 46]), stars: 0 }),
  sun: Object.freeze({ top: "#173a58", mid: "#46799a", low: "#d8c594", disc: "#fff3cf", at: Object.freeze([700, 220, 40]), stars: 0 }),
  sunset: Object.freeze({ top: "#221a3e", mid: "#8c4155", low: "#f39a55", disc: "#ffd38c", at: Object.freeze([690, 440, 58]), stars: 12 }),
  cloud: Object.freeze({ top: "#1c2632", mid: "#41515f", low: "#8d9ba4", disc: "#d6dfe4", at: Object.freeze([720, 230, 34]), stars: 0 }),
  moon: Object.freeze({ top: "#070d1d", mid: "#14264b", low: "#3b5c88", disc: "#e8f0ff", at: Object.freeze([700, 200, 38]), stars: 90 }),
  flame: Object.freeze({ top: "#130a12", mid: "#541d20", low: "#e5692f", disc: "#ffb27a", at: Object.freeze([720, 430, 30]), stars: 20 }),
});

const TOWER = Object.freeze([Object.freeze([930, 560, 1])]);
const FIVE_TOWERS = Object.freeze([[655, 560, 0.42], [735, 548, 0.5], [812, 556, 0.6], [893, 552, 0.76], [968, 572, 1]].map(Object.freeze));

export const LAMP_CHANGES = Object.freeze({
  "prologue-2": false,
  "ring-line-close-1": true,
  "stage-04-close-1": true,
  "mist-lake-close-2": true,
  "stage-07-close-2": true,
});

export function mix(a, b, k) {
  const read = (hex) => [1, 3, 5].map((at) => Number.parseInt(hex.slice(at, at + 2), 16));
  const [from, to] = [read(a), read(b)];
  return `#${from.map((value, i) => Math.round(value + (to[i] - value) * k).toString(16).padStart(2, "0")).join("")}`;
}

function randomFrom(text) {
  let seed = 7;
  for (const letter of text) seed = (seed * 31 + letter.codePointAt(0)) >>> 0;
  return () => {
    seed = (seed + 0x6d2b79f5) >>> 0;
    let t = seed;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hills(random, y, swing, step) {
  let x = -120;
  let at = y;
  let path = `M${x} ${H}V${at.toFixed(0)}`;
  while (x < W + 120) {
    const next = y + (random() - 0.5) * 2 * swing;
    path += `C${(x + step * 0.5).toFixed(0)} ${at.toFixed(0)} ${(x + step * 0.5).toFixed(0)} ${next.toFixed(0)} ${(x + step).toFixed(0)} ${next.toFixed(0)}`;
    x += step;
    at = next;
  }
  return `${path}V${H}Z`;
}

function windows(random, x, y, w, h, chance) {
  let out = "";
  for (let wx = x + 12; wx < x + w - 14; wx += 24) {
    for (let wy = y + 16; wy < Math.min(y + h, 700); wy += 34) {
      if (random() < chance) out += `<rect x="${wx.toFixed(0)}" y="${wy.toFixed(0)}" width="8" height="12" rx="1"/>`;
    }
  }
  return out;
}

function town(random, y, scale, chance) {
  let path = "";
  let lights = "";
  for (let x = -100; x < W + 100;) {
    const w = (60 + random() * 80) * scale;
    const h = (50 + random() * 110) * scale;
    const top = y - h;
    const roof = (18 + random() * 34) * scale;
    path += random() < 0.6
      ? `M${x} ${H}V${top.toFixed(0)}L${(x + w / 2).toFixed(0)} ${(top - roof).toFixed(0)}L${(x + w).toFixed(0)} ${top.toFixed(0)}V${H}Z`
      : `M${x} ${H}V${top.toFixed(0)}h${w.toFixed(0)}V${H}Z`;
    if (random() < 0.45) path += `M${(x + w * 0.7).toFixed(0)} ${top.toFixed(0)}v${(-roof - 14 * scale).toFixed(0)}h${(10 * scale).toFixed(0)}v${(roof + 20 * scale).toFixed(0)}Z`;
    lights += windows(random, x, top, w, h, chance);
    x = Math.round(x + w + (random() < 0.3 ? 14 * scale : 0));
  }
  return { path, lights };
}

function trees(random, y, scale) {
  let path = `M-60 ${H}V${y}H${W + 60}V${H}Z`;
  for (let x = -60; x < W + 60; x += (18 + random() * 26) * scale) {
    const h = (60 + random() * 90) * scale;
    const w = h * 0.34;
    path += `M${(x - w / 2).toFixed(0)} ${y + 4}L${(x - w * 0.18).toFixed(0)} ${(y - h * 0.45).toFixed(0)}h${(-w * 0.16).toFixed(0)}L${x.toFixed(0)} ${(y - h).toFixed(0)}L${(x + w * 0.34).toFixed(0)} ${(y - h * 0.45).toFixed(0)}h${(-w * 0.16).toFixed(0)}L${(x + w / 2).toFixed(0)} ${y + 4}Z`;
  }
  return path;
}

function works(random, y, scale) {
  let path = `M-60 ${H}V${y}`;
  for (let x = -60; x < W + 60; x += 40 * scale) path += `h${20 * scale}v${-14 * scale}h${20 * scale}v${14 * scale}`;
  path += `V${H}Z`;
  const stacks = [];
  for (let x = 40 + random() * 60; x < W; x += (110 + random() * 150) * scale) {
    const h = (130 + random() * 130) * scale;
    const w = 26 * scale;
    path += `M${x.toFixed(0)} ${y}L${(x + w * 0.18).toFixed(0)} ${(y - h).toFixed(0)}h${(w * 0.64).toFixed(0)}L${(x + w).toFixed(0)} ${y}Z`;
    stacks.push([x + w / 2, y - h]);
    if (random() < 0.5) path += `M${(x + 50 * scale).toFixed(0)} ${y}v${(-70 * scale).toFixed(0)}l${(30 * scale).toFixed(0)} ${(-24 * scale).toFixed(0)}v${(24 * scale).toFixed(0)}l${(30 * scale).toFixed(0)} ${(-24 * scale).toFixed(0)}V${y}Z`;
  }
  return { path, stacks };
}

function sea(random, y, colour) {
  let waves = "";
  for (let k = 0; k < 46; k += 1) {
    const depth = random();
    const w = 30 + depth * 130;
    waves += `<rect x="${(random() * W).toFixed(0)}" y="${(y + 10 + depth * depth * (H - y)).toFixed(0)}" width="${w.toFixed(0)}" height="${(1.5 + depth * 2).toFixed(1)}" rx="2" opacity="${(0.14 + random() * 0.24).toFixed(2)}"/>`;
  }
  return `<rect x="-60" y="${y}" width="${W + 120}" height="${H - y}" fill="${colour}"/><g fill="#dfe9f5" class="story-waves">${waves}</g>`;
}

function boats(random, y, count) {
  let out = "";
  for (let k = 0; k < count; k += 1) {
    const x = 480 + (k / count) * 760 + random() * 40;
    const depth = random();
    const at = y + 8 + depth * 100;
    const s = 0.5 + depth * 0.8;
    out += `<g transform="translate(${x.toFixed(0)} ${at.toFixed(0)}) scale(${s.toFixed(2)})"><path d="M-24 0h48l-9 13h-30zM-4 0v-20h16v20z" fill="${INK}"/><circle cy="-26" cx="4" r="13" fill="${WARM}" opacity="0.22"/><circle cy="-26" cx="4" r="3.4" fill="${WARM}"/></g>`;
  }
  return out;
}

function mist(y, opacity) {
  return `<g class="story-mist" fill="url(#story-mist)" opacity="${opacity}"><ellipse cx="420" cy="${y}" rx="620" ry="46"/><ellipse cx="1240" cy="${y + 44}" rx="700" ry="54"/></g>`;
}

function lighthouse([x, y, s], k, colour) {
  return `<g class="story-tower" style="--order:${k}" transform="translate(${x} ${y}) scale(${s})">
<g class="story-beam"><path d="M0 -176L-760 -262V-96Z" fill="url(#story-beam-left)"/><path d="M0 -176L760 -262V-96Z" fill="url(#story-beam-right)"/></g>
<path d="M-60 60l12-40h96l12 40z" fill="${colour}"/>
<path d="M-24 40L-13 -152h26L24 40z" fill="${colour}"/>
<path d="M-19.5 -40h39l1.8 30h-42.6zM-16 -104h32l1.8 30h-35.6z" fill="#ffffff" opacity="0.13"/>
<path d="M-20 -158h40v7h-40zM-10 -188h20v30h-20zM-14 -188L0 -204L14 -188z" fill="${colour}"/>
<circle class="story-glow" cy="-174" r="120" fill="url(#story-glow)"/>
<rect class="story-lamp" x="-7" y="-185" width="14" height="22" rx="2" fill="#fff4cf"/>
</g>`;
}

function land(kind, random, tones) {
  if (kind === "old-town") {
    const far = town(random, 560, 0.8, 0.1);
    const near = town(random, 690, 1.25, 0.16);
    return {
      behind: `<path d="${far.path}" fill="${tones.far}"/><g fill="${WARM}" opacity="0.55">${far.lights}</g>`,
      front: `<path d="${near.path}" fill="${tones.near}"/><g fill="${WARM}" opacity="0.7">${near.lights}</g>`,
    };
  }
  if (kind === "desert") {
    return {
      behind: `<path d="M-60 ${H}V560L180 548L236 470H470L520 540L760 566L1080 556L1130 486H1340L1392 552L1660 560V${H}Z" fill="${tones.far}"/><path d="${hills(random, 600, 34, 340)}" fill="${tones.mid}"/>`,
      front: `<path d="${hills(random, 680, 56, 460)}" fill="${mix(tones.mid, tones.near, 0.6)}"/><path d="${hills(random, 770, 44, 520)}" fill="${tones.near}"/>`,
    };
  }
  if (kind === "river") {
    return {
      behind: `<path d="${hills(random, 520, 60, 300)}" fill="${tones.far}"/>${mist(560, 0.6)}<path d="${trees(random, 600, 0.8)}" fill="${tones.mid}"/>`,
      front: `${sea(random, 604, mix(tones.mid, tones.near, 0.45))}${mist(620, 0.75)}<path d="${trees(random, 800, 1.7)}" fill="${tones.near}"/>`,
    };
  }
  if (kind === "citadel") {
    const far = works(random, 560, 0.9);
    const near = works(random, 720, 1.5);
    const smoke = far.stacks.map(([x, y], k) => `<ellipse cx="${(x + 50).toFixed(0)}" cy="${(y - 26).toFixed(0)}" rx="${80 + (k % 3) * 24}" ry="20"/>`).join("");
    return {
      behind: `<g class="story-smoke" fill="url(#story-mist)" opacity="0.5">${smoke}</g><path d="${far.path}" fill="${tones.far}"/>`,
      front: `${mist(590, 0.4)}<path d="${near.path}" fill="${tones.near}"/>`,
    };
  }
  return {
    behind: `<path d="${hills(random, 548, 26, 260)}" fill="${tones.far}"/>`,
    front: `${sea(random, 584, mix(tones.mid, tones.near, 0.5))}${kind === "home" ? boats(random, 590, 17) : ""}<path d="${hills(random, 850, 26, 380)}" fill="${tones.near}"/>`,
  };
}

export function backdropSvg({ land: kind, hour }) {
  const sky = SKIES[hour] ?? SKIES.moon;
  const random = randomFrom(`${kind}-${hour}`);
  const tones = { far: mix(sky.low, mix(sky.mid, INK, 0.45), 0.62), mid: mix(sky.mid, INK, 0.62), near: mix(sky.top, INK, 0.72) };
  let stars = "";
  for (let k = 0; k < sky.stars; k += 1) {
    stars += `<circle cx="${(random() * W).toFixed(0)}" cy="${(random() * 470).toFixed(0)}" r="${(0.8 + random() * 1.5).toFixed(1)}" opacity="${(0.3 + random() * 0.7).toFixed(2)}"/>`;
  }
  let clouds = "";
  for (let k = 0; k < 7; k += 1) clouds += `<ellipse cx="${(k * 260 + random() * 160).toFixed(0)}" cy="${(120 + random() * 280).toFixed(0)}" rx="${(180 + random() * 200).toFixed(0)}" ry="${(14 + random() * 22).toFixed(0)}"/>`;
  const { behind, front } = land(kind, random, tones);
  const towers = (kind === "shore" ? FIVE_TOWERS : TOWER).map((tower, k) => lighthouse(tower, k, mix(tones.far, tones.near, 0.7))).join("");
  const [x, y, r] = sky.at;
  return `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
<defs>
<linearGradient id="story-sky" x1="0" y1="0" x2="0" y2="0.72"><stop offset="0" stop-color="${sky.top}"/><stop offset="0.55" stop-color="${sky.mid}"/><stop offset="1" stop-color="${sky.low}"/></linearGradient>
<radialGradient id="story-disc"><stop offset="0" stop-color="${sky.disc}" stop-opacity="0.75"/><stop offset="0.25" stop-color="${sky.disc}" stop-opacity="0.24"/><stop offset="1" stop-color="${sky.disc}" stop-opacity="0"/></radialGradient>
<radialGradient id="story-glow"><stop offset="0" stop-color="${WARM}" stop-opacity="0.95"/><stop offset="0.2" stop-color="${WARM}" stop-opacity="0.4"/><stop offset="1" stop-color="${WARM}" stop-opacity="0"/></radialGradient>
<radialGradient id="story-mist"><stop offset="0" stop-color="${mix(sky.low, "#ffffff", 0.25)}" stop-opacity="0.6"/><stop offset="1" stop-color="${mix(sky.low, "#ffffff", 0.25)}" stop-opacity="0"/></radialGradient>
<linearGradient id="story-beam-left" x1="1" x2="0"><stop offset="0" stop-color="${WARM}" stop-opacity="0.55"/><stop offset="1" stop-color="${WARM}" stop-opacity="0"/></linearGradient>
<linearGradient id="story-beam-right" x1="0" x2="1"><stop offset="0" stop-color="${WARM}" stop-opacity="0.55"/><stop offset="1" stop-color="${WARM}" stop-opacity="0"/></linearGradient>
</defs>
<rect width="${W}" height="${H}" fill="url(#story-sky)"/>
<g fill="#ffffff">${stars}</g>
<circle cx="${x}" cy="${y}" r="${r * 6}" fill="url(#story-disc)"/><circle cx="${x}" cy="${y}" r="${r}" fill="${sky.disc}" opacity="0.92"/>
<g class="story-clouds" fill="url(#story-mist)" opacity="0.5">${clouds}</g>
<g class="story-far">${behind}</g>
${towers}
<g class="story-near">${front}</g>
</svg>`;
}

function litAt(setting, id) {
  return LAMP_CHANGES[id] ?? setting.lit;
}

export function createBackdrop() {
  return {
    draw(host, setting, id) {
      host.innerHTML = backdropSvg(setting);
      host.dataset.land = setting.land;
      host.dataset.lit = String(litAt(setting, id));
    },
    follow(host, id) {
      if (LAMP_CHANGES[id] !== undefined) host.dataset.lit = String(LAMP_CHANGES[id]);
    },
  };
}
