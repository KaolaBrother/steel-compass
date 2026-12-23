const BITRATES = Object.freeze([0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320]);
const RATES = Object.freeze([44100, 48000, 32000]);
export const FRAME_SAMPLES = 1152;

function tagEnd(bytes) {
  if (bytes.length < 10 || bytes[0] !== 0x49 || bytes[1] !== 0x44 || bytes[2] !== 0x33) return 0;
  return 10 + ((bytes[6] & 0x7f) << 21 | (bytes[7] & 0x7f) << 14 | (bytes[8] & 0x7f) << 7 | (bytes[9] & 0x7f));
}

export function indexFrames(bytes) {
  const offsets = [];
  let rate = null;
  let at = tagEnd(bytes);
  while (at + 4 <= bytes.length && bytes[at] === 0xff && (bytes[at + 1] & 0xfe) === 0xfa) {
    const kilobits = BITRATES[bytes[at + 2] >> 4];
    const hertz = RATES[(bytes[at + 2] >> 2) & 3];
    if (!kilobits || !hertz || (rate !== null && hertz !== rate)) break;
    const size = Math.floor((144000 * kilobits) / hertz) + ((bytes[at + 2] >> 1) & 1);
    if (at + size > bytes.length) break;
    rate = hertz;
    offsets.push(at);
    at += size;
  }
  if (offsets.length === 0) throw new Error("no MP3 frames");
  offsets.push(at);
  return { offsets, rate, count: offsets.length - 1, frameSeconds: FRAME_SAMPLES / rate };
}

export function cutFrames(bytes, index, first, last) {
  return bytes.slice(index.offsets[first], index.offsets[last]).buffer;
}
