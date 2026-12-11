export const DETAIL_SIZE = 128;

function hash2(x, y, seed) {
  let h = Math.imul(x | 0, 0x27d4eb2d) ^ Math.imul(y | 0, 0x165667b1) ^ Math.imul(seed | 0, 0x9e3779b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function wrap(v, n) {
  return ((v % n) + n) % n;
}

function smooth(t) {
  return t * t * (3 - 2 * t);
}

export function tileNoise(x, y, period, seed) {
  const fx = (x * period) % period;
  const fy = (y * period) % period;
  const x0 = Math.floor(fx);
  const y0 = Math.floor(fy);
  const tx = smooth(fx - x0);
  const ty = smooth(fy - y0);
  const a = hash2(wrap(x0, period), wrap(y0, period), seed);
  const b = hash2(wrap(x0 + 1, period), wrap(y0, period), seed);
  const c = hash2(wrap(x0, period), wrap(y0 + 1, period), seed);
  const d = hash2(wrap(x0 + 1, period), wrap(y0 + 1, period), seed);
  return a + (b - a) * tx + (c - a) * ty + (a - b - c + d) * tx * ty;
}

function fbm(x, y, period, seed, octaves = 3) {
  let sum = 0;
  let amp = 0.5;
  let total = 0;
  let p = period;
  for (let o = 0; o < octaves; o += 1) {
    sum += tileNoise(x, y, p, seed + o * 17) * amp;
    total += amp;
    amp *= 0.5;
    p *= 2;
  }
  return sum / total;
}

function bond(x, y, cols, rows, seed) {
  const row = Math.floor(y * rows);
  const shift = (row % 2) * 0.5 + (hash2(row, 7, seed) - 0.5) * 0.3;
  const fx = wrap(x * cols + shift, cols);
  const col = Math.floor(fx);
  const u = fx - col;
  const v = y * rows - row;
  return { id: hash2(col, wrap(row, rows), seed + 3), u, v, col, row };
}

function edge(u, v, w, h) {
  return Math.min(u, 1 - u) * w < Math.min(v, 1 - v) * h ? Math.min(u, 1 - u) * w : Math.min(v, 1 - v) * h;
}

function relief(u, v, w, h, reach) {
  const light = Math.max(0, 1 - (u * w) / reach) + Math.max(0, 1 - (v * h) / reach);
  const shade = Math.max(0, 1 - ((1 - u) * w) / reach) + Math.max(0, 1 - ((1 - v) * h) / reach);
  return (light - shade) * 0.5;
}

const PATTERNS = {
  paving(x, y) {
    const cols = 4;
    const rows = 8;
    const b = bond(x, y, cols, rows, 11);
    const w = DETAIL_SIZE / cols;
    const h = DETAIL_SIZE / rows;
    const d = edge(b.u, b.v, w, h);
    const joint = Math.min(1, d / 1.3);
    const tone = 0.86 + b.id * 0.13;
    const grain = (fbm(x, y, 16, 5, 2) - 0.5) * 0.07;
    const k = (tone + grain + relief(b.u, b.v, w, h, 2.2) * 0.035) * (0.74 + 0.26 * joint);
    const warm = (b.id - 0.5) * 0.03;
    return [k * (1 + warm), k, k * (1 - warm)];
  },
  cobble(x, y) {
    const n = 10;
    const gx = x * n;
    const gy = y * n;
    let best = 9;
    let second = 9;
    let id = 0;
    for (let j = -1; j <= 1; j += 1) {
      for (let i = -1; i <= 1; i += 1) {
        const cx = Math.floor(gx) + i;
        const cy = Math.floor(gy) + j;
        const px = cx + 0.2 + hash2(wrap(cx, n), wrap(cy, n), 31) * 0.6;
        const py = cy + 0.2 + hash2(wrap(cx, n), wrap(cy, n), 37) * 0.6;
        const d = Math.hypot(gx - px, gy - py);
        if (d < best) {
          second = best;
          best = d;
          id = hash2(wrap(cx, n), wrap(cy, n), 41);
        } else if (d < second) second = d;
      }
    }
    const gap = Math.min(1, (second - best) / 0.16);
    const dome = 1 - best * 0.25;
    const k = (0.84 + id * 0.14) * dome * (0.7 + 0.3 * gap);
    return [k, k, k * 1.01];
  },
  sand(x, y) {
    const drift = fbm(x, y, 4, 51, 3);
    const ripple = Math.sin((y * 14 + drift * 3.2 + Math.sin(x * 2 * Math.PI) * 0.35) * 2 * Math.PI) * 0.5 + 0.5;
    const grit = hash2(Math.floor(x * DETAIL_SIZE), Math.floor(y * DETAIL_SIZE), 53);
    const pebble = grit > 0.992 ? -0.16 : grit > 0.975 ? 0.04 : 0;
    const k = 0.9 + ripple * 0.07 + (drift - 0.5) * 0.08 + pebble;
    return [k * 1.01, k, k * 0.98];
  },
  turf(x, y) {
    const a = fbm(x, y, 5, 61, 3);
    const b = fbm(x + 0.37, y + 0.61, 11, 67, 2);
    const fleck = hash2(Math.floor(x * DETAIL_SIZE), Math.floor(y * DETAIL_SIZE), 71);
    const k = 0.84 + (a - 0.5) * 0.22 + (b - 0.5) * 0.1 + (fleck > 0.93 ? -0.07 : fleck < 0.06 ? 0.05 : 0);
    const lush = (a - 0.5) * 0.12;
    return [k * (1 - lush), k * (1 + lush * 0.6), k * (1 - lush * 1.4)];
  },
  earth(x, y) {
    const a = fbm(x, y, 4, 81, 4);
    const rut = Math.abs(Math.sin((x * 3 + fbm(x, y, 3, 83, 2) * 0.8) * 2 * Math.PI));
    const stone = hash2(Math.floor(x * 64), Math.floor(y * 64), 87);
    const k = 0.82 + (a - 0.5) * 0.26 + (rut < 0.14 ? -0.07 : 0) + (stone > 0.985 ? 0.1 : 0);
    return [k * 1.01, k, k * 0.98];
  },
  slab(x, y) {
    const cols = 2;
    const rows = 2;
    const fx = wrap(x * cols, cols);
    const fy = wrap(y * rows, rows);
    const u = fx - Math.floor(fx);
    const v = fy - Math.floor(fy);
    const id = hash2(Math.floor(fx), Math.floor(fy), 91);
    const w = DETAIL_SIZE / cols;
    const d = edge(u, v, w, w);
    const joint = Math.min(1, d / 1.4);
    const stain = fbm(x, y, 5, 93, 3);
    const crack = Math.abs(fbm(x, y, 7, 97, 2) - 0.5) < 0.012 ? -0.12 : 0;
    const k = (0.88 + id * 0.08 + (stain - 0.5) * 0.14 + crack + relief(u, v, w, w, 2.5) * 0.03) * (0.72 + 0.28 * joint);
    return [k, k, k];
  },
  plate(x, y) {
    const n = 2;
    const fx = wrap(x * n, n);
    const fy = wrap(y * n, n);
    const u = fx - Math.floor(fx);
    const v = fy - Math.floor(fy);
    const w = DETAIL_SIZE / n;
    const d = edge(u, v, w, w);
    const seam = Math.min(1, d / 1.2);
    const rx = Math.abs(((u * 4) % 1) - 0.5) * (w / 4);
    const ry = Math.abs(((v * 4) % 1) - 0.5) * (w / 4);
    const band = d > 3.5 && d < 6.5;
    const rivet = band && Math.hypot(rx, ry) < 1.7 ? 0.1 : 0;
    const streak = (fbm(x * 3, y, 9, 103, 2) - 0.5) * 0.08;
    const k = (0.9 + streak + rivet + relief(u, v, w, w, 2) * 0.05) * (0.7 + 0.3 * seam);
    return [k, k, k * 1.01];
  },
  crag(x, y) {
    const a = fbm(x, y, 5, 111, 4);
    const ridge = 1 - Math.abs(fbm(x + 0.3, y + 0.7, 6, 113, 3) - 0.5) * 2;
    const k = 0.78 + (a - 0.5) * 0.24 + ridge * ridge * 0.14;
    return [k, k, k];
  },
  plank(x, y) {
    const n = 8;
    const fx = wrap(x * n, n);
    const board = Math.floor(fx);
    const u = fx - board;
    const id = hash2(board, 3, 121);
    const grain = (fbm(x * 6, y * 0.6 + id * 7, 12, 123, 2) - 0.5) * 0.12;
    const w = DETAIL_SIZE / n;
    const gap = Math.min(1, (Math.min(u, 1 - u) * w) / 1.1);
    const k = (0.84 + id * 0.14 + grain) * (0.66 + 0.34 * gap);
    return [k * 1.02, k, k * 0.97];
  },
  sack(x, y) {
    const cols = 3;
    const rows = 6;
    const b = bond(x, y, cols, rows, 131);
    const cx = (b.u - 0.5) * 2;
    const cy = (b.v - 0.5) * 2;
    const bulge = Math.max(0, 1 - (Math.abs(cx) ** 2.6 + Math.abs(cy) ** 2.2));
    const weave = hash2(Math.floor(x * DETAIL_SIZE * 0.5), Math.floor(y * DETAIL_SIZE), 137) * 0.05;
    const k = (0.6 + 0.36 * Math.sqrt(bulge)) * (0.9 + b.id * 0.1) + weave - cy * 0.05;
    return [k, k, k * 0.98];
  },
  masonry(x, y) {
    const cols = 4;
    const rows = 8;
    const b = bond(x, y, cols, rows, 141);
    const w = DETAIL_SIZE / cols;
    const h = DETAIL_SIZE / rows;
    const d = edge(b.u, b.v, w, h);
    const joint = Math.min(1, d / 1.2);
    const stain = fbm(x, y, 3, 143, 3);
    const k = (0.9 + b.id * 0.07 + (stain - 0.5) * 0.12 + relief(b.u, b.v, w, h, 2) * 0.025) * (0.84 + 0.16 * joint);
    return [k, k, k];
  },
};

export const DETAIL_KINDS = Object.freeze(Object.keys(PATTERNS));

function encode(v) {
  const c = Math.min(1, Math.max(0, v));
  const s = c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055;
  return Math.round(s * 255);
}

const cache = new Map();

export function detailPixels(kind) {
  const pattern = PATTERNS[kind];
  if (!pattern) throw new Error(`unknown detail pattern: ${kind}`);
  if (cache.has(kind)) return cache.get(kind);
  const size = DETAIL_SIZE;
  const data = new Uint8Array(size * size * 4);
  for (let j = 0; j < size; j += 1) {
    for (let i = 0; i < size; i += 1) {
      const [r, g, b] = pattern((i + 0.5) / size, (j + 0.5) / size);
      const o = (j * size + i) * 4;
      data[o] = encode(r);
      data[o + 1] = encode(g);
      data[o + 2] = encode(b);
      data[o + 3] = 255;
    }
  }
  cache.set(kind, data);
  return data;
}

export function detailMean(kind) {
  const data = detailPixels(kind);
  let sum = 0;
  for (let i = 0; i < data.length; i += 4) {
    const lin = (c) => {
      const s = c / 255;
      return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
    };
    sum += 0.2126 * lin(data[i]) + 0.7152 * lin(data[i + 1]) + 0.0722 * lin(data[i + 2]);
  }
  return sum / (data.length / 4);
}
