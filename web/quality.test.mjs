import assert from "node:assert/strict";
import test from "node:test";
import { QUALITY_COARSE_QUERY, QUALITY_DEVICE, QUALITY_MONITOR, QUALITY_PIXEL_STEPS, QUALITY_PRESETS, QUALITY_SETTINGS, QUALITY_TIERS, createQuality, deviceTier, handheldDevice, qualityFromSearch, qualitySetting, readDevice, rememberedQuality, renderSize } from "./quality.mjs";

const IPHONE = { userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1", touchPoints: 5, shortSide: 402 };
const IPAD_MINI = { userAgent: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Safari/605.1.15", touchPoints: 5, shortSide: 744 };
const IPAD_PRO = { ...IPAD_MINI, shortSide: 1024 };
const ANDROID_TABLET = { userAgent: "Mozilla/5.0 (Linux; Android 12; BAH4-W09) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/114.0 Safari/537.36", touchPoints: 5, shortSide: 800 };
const HARMONY_TABLET = { userAgent: "Mozilla/5.0 (Tablet; OpenHarmony 5.0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/114.0 Safari/537.36 ArkWeb/4.1", touchPoints: 5, shortSide: 800 };
const ANDROID_PHONE = { ...ANDROID_TABLET, shortSide: 412 };
const MAC = { ...IPAD_MINI, touchPoints: 0, shortSide: 1080 };
const TOUCH_LAPTOP = { userAgent: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Safari/537.36", touchPoints: 10, shortSide: 1080 };
const MATEPAD_SE = { userAgent: "Mozilla/5.0 (Linux; Android 12; HarmonyOS; AGS5-W09; HMSCore 6.13.0.302) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/114.0.5735.196 HuaweiBrowser/15.0.4.312 Safari/537.36", touchPoints: 10, shortSide: 800, coarse: true };
const MATEPAD_SE_X11 = { ...MATEPAD_SE, userAgent: "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/114.0.5735.196 HuaweiBrowser/15.0.4.312 Safari/537.36" };
const MATEPAD_SE_WINDOWS = { ...MATEPAD_SE, userAgent: TOUCH_LAPTOP.userAgent };

function makeMemory(kept = null) {
  const writes = [];
  let reads = 0;
  return {
    writes,
    get reads() {
      return reads;
    },
    read() {
      reads += 1;
      return writes.length > 0 ? writes[writes.length - 1] : kept;
    },
    write(value) {
      writes.push(JSON.parse(JSON.stringify(value)));
    },
  };
}

function feed(quality, frameMs, count = QUALITY_MONITOR.window) {
  let changes = 0;
  for (let index = 0; index < count; index += 1) {
    if (quality.update(frameMs)) changes += 1;
  }
  return changes;
}

test("medium drops bloom, pulses and depth of field and keeps the look and FXAA; low also drops the look and anti-aliasing and cuts the budgets further", () => {
  assert.deepEqual(Object.keys(QUALITY_PRESETS), ["high", "medium", "low"]);
  assert.deepEqual(QUALITY_TIERS, ["high", "medium", "low"]);
  assert.deepEqual(QUALITY_PRESETS.high, { name: "high", bloom: true, pulses: true, look: true, dof: true, maxLamps: 4, resolutionScale: 1, antialias: "fxaa", maxPixelRatio: 2, maxRenderPixels: 2073600, maxHandheldPixels: 1200000, shadowMapSize: 2048 });
  assert.deepEqual(QUALITY_PRESETS.medium, { name: "medium", bloom: false, pulses: false, look: true, dof: false, maxLamps: 2, resolutionScale: 1, antialias: "fxaa", maxPixelRatio: 1.5, maxRenderPixels: 1000000, maxHandheldPixels: 850000, shadowMapSize: 1024 });
  assert.deepEqual(QUALITY_PRESETS.low, { name: "low", bloom: false, pulses: false, look: false, dof: false, maxLamps: 2, resolutionScale: 1, antialias: "none", maxPixelRatio: 1.25, maxRenderPixels: 600000, maxHandheldPixels: 600000, shadowMapSize: 512 });
  assert.deepEqual(QUALITY_SETTINGS, ["auto", "high", "medium", "low"]);
  assert.deepEqual(QUALITY_PIXEL_STEPS, [1, 0.7, 0.5]);
  assert.equal(qualitySetting("low"), "low");
  assert.equal(qualitySetting("medium"), "medium");
  assert.equal(qualitySetting("ultra"), "auto");
  assert.equal(qualitySetting(undefined), "auto");
});

test("?quality= forces a tier, keeps the old names as aliases and never changes", () => {
  assert.equal(qualityFromSearch("?quality=low"), "low");
  assert.equal(qualityFromSearch("?stage=3&quality=high"), "high");
  assert.equal(qualityFromSearch("?quality=lite"), "low");
  assert.equal(qualityFromSearch("?quality=medium"), "medium");
  assert.equal(qualityFromSearch("?stage=2&quality=med"), "medium");
  assert.equal(qualityFromSearch("?stage=3&quality=full"), "high");
  assert.equal(qualityFromSearch("?quality=ultra"), null);
  assert.equal(qualityFromSearch("?quality=toString"), null);
  assert.equal(qualityFromSearch(""), null);

  const memory = makeMemory({ tier: "low", step: 2, settled: true, trail: [] });
  const forced = createQuality({ search: "?quality=high", setting: "low", device: IPAD_MINI, memory });
  assert.equal(forced.preset.name, "high");
  assert.equal(forced.pixelScale, 1);
  assert.equal(feed(forced, 50, 500), 0);
  assert.equal(forced.choose("low"), false);
  assert.equal(forced.preset.name, "high");
  assert.equal(forced.snapshot().forced, "high");
  assert.equal(memory.reads, 0);
  assert.deepEqual(memory.writes, []);

  const low = createQuality({ search: "?quality=lite" });
  assert.equal(low.preset.name, "low");
  assert.equal(feed(low, 50, 500), 0);
  assert.equal(low.pixelScale, 1);
});

test("the device prior starts small pads on medium, Android or Harmony tablets on low and leaves phones, large pads and desktops on high", () => {
  assert.equal(deviceTier(IPHONE), "high");
  assert.equal(deviceTier(ANDROID_PHONE), "high");
  assert.equal(deviceTier(MAC), "high");
  assert.equal(deviceTier(TOUCH_LAPTOP), "high");
  assert.equal(deviceTier(IPAD_PRO), "high");
  assert.equal(deviceTier({ ...IPAD_MINI, shortSide: QUALITY_DEVICE.smallPadShortSide + 10 }), "high");
  assert.equal(deviceTier(IPAD_MINI), "medium");
  assert.equal(deviceTier({ ...IPAD_MINI, coarse: true }), "medium");
  assert.equal(deviceTier({ ...IPAD_MINI, userAgent: "Mozilla/5.0 (iPad; CPU OS 17_7 like Mac OS X) AppleWebKit/605.1.15", shortSide: 768 }), "medium");
  assert.equal(deviceTier({ ...IPAD_MINI, shortSide: QUALITY_DEVICE.smallPadShortSide }), "medium");
  assert.equal(deviceTier({ ...IPAD_MINI, shortSide: QUALITY_DEVICE.tabletShortSide }), "medium");
  assert.equal(deviceTier(ANDROID_TABLET), "low");
  assert.equal(deviceTier(HARMONY_TABLET), "low");
  assert.equal(deviceTier({ ...ANDROID_TABLET, userAgent: "Mozilla/5.0 (Linux; HarmonyOS; MRX-W09) AppleWebKit/537.36" }), "low");
  assert.equal(deviceTier(), "high");
  assert.equal(deviceTier({}), "high");

  assert.equal(createQuality({ device: IPAD_MINI }).preset.name, "medium");
  assert.equal(createQuality({ device: IPAD_MINI }).snapshot().prior, "medium");
  assert.equal(createQuality({ device: MATEPAD_SE }).preset.name, "low");
  assert.equal(createQuality({ device: IPHONE }).preset.name, "high");
  assert.equal(createQuality().preset.name, "high");
});

test("a touch tablet whose browser sends a desktop agent starts on low when its pointer is coarse", () => {
  assert.equal(deviceTier(MATEPAD_SE), "low");
  assert.equal(deviceTier(MATEPAD_SE_X11), "low");
  assert.equal(deviceTier(MATEPAD_SE_WINDOWS), "low");
  assert.equal(deviceTier({ ...MATEPAD_SE_X11, shortSide: 600 }), "low");
  assert.equal(deviceTier({ ...MATEPAD_SE_X11, coarse: false }), "high");
  assert.equal(deviceTier({ ...TOUCH_LAPTOP, coarse: false }), "high");
  assert.equal(deviceTier({ ...MATEPAD_SE_X11, touchPoints: 0 }), "high");
  assert.equal(deviceTier({ ...IPHONE, coarse: true }), "high");
  assert.equal(deviceTier({ ...ANDROID_PHONE, coarse: true }), "high");
  assert.equal(deviceTier({ ...IPAD_PRO, coarse: true }), "high");
  assert.equal(deviceTier({ ...MAC, coarse: true }), "high");
  assert.equal(createQuality({ device: MATEPAD_SE_X11 }).preset.name, "low");
  assert.equal(createQuality({ device: { ...IPHONE, coarse: true } }).preset.name, "high");
});

test("readDevice reads the agent, the touch points, the screen's short side and a coarse primary pointer", () => {
  const queries = [];
  const matchMedia = (query) => {
    queries.push(query);
    return { matches: true };
  };
  const scope = { navigator: { userAgent: IPAD_MINI.userAgent, maxTouchPoints: 5 }, screen: { width: 744, height: 1133 } };
  assert.deepEqual(readDevice(scope), { ...IPAD_MINI, coarse: false });
  assert.deepEqual(readDevice({ ...scope, screen: { width: 1133, height: 744 } }), { ...IPAD_MINI, coarse: false });
  assert.deepEqual(readDevice({ ...scope, matchMedia }), { ...IPAD_MINI, coarse: true });
  assert.deepEqual(queries, [QUALITY_COARSE_QUERY]);
  assert.equal(QUALITY_COARSE_QUERY, "(pointer: coarse) and (hover: none)");
  assert.equal(readDevice({ ...scope, matchMedia: () => ({ matches: false }) }).coarse, false);
  assert.equal(readDevice({ ...scope, matchMedia: () => { throw new Error("no media"); } }).coarse, false);
  assert.deepEqual(readDevice({}), { userAgent: "", touchPoints: 0, shortSide: 0, coarse: false });
});

test("renderSize caps the pixel ratio and the pixel budget of the tier", () => {
  const phone = renderSize({ cssWidth: 402, cssHeight: 874, devicePixelRatio: 3 });
  assert.deepEqual([phone.width, phone.height, phone.ratio], [804, 1748, 2]);
  const desktop = renderSize({ cssWidth: 1920, cssHeight: 1080, devicePixelRatio: 1 }, QUALITY_PRESETS.high);
  assert.deepEqual([desktop.width, desktop.height, desktop.ratio], [1920, 1080, 1]);
  const pad = { cssWidth: 1133, cssHeight: 744, devicePixelRatio: 2 };
  const high = renderSize(pad, QUALITY_PRESETS.high);
  assert.deepEqual([high.width, high.height], [1777, 1167]);
  const medium = renderSize(pad, QUALITY_PRESETS.medium);
  assert.deepEqual([medium.width, medium.height], [1234, 810]);
  const low = renderSize(pad, QUALITY_PRESETS.low);
  assert.deepEqual([low.width, low.height], [956, 628]);
  const matepad = renderSize({ cssWidth: 1280, cssHeight: 800, devicePixelRatio: 1.5 }, QUALITY_PRESETS.low);
  assert.deepEqual([matepad.width, matepad.height], [980, 612]);
  for (const scale of QUALITY_PIXEL_STEPS) {
    const size = renderSize(pad, QUALITY_PRESETS.low, scale);
    assert.ok(size.width * size.height <= QUALITY_PRESETS.low.maxRenderPixels * scale * 1.002, `scale ${scale}`);
    assert.ok(size.width * size.height >= QUALITY_PRESETS.low.maxRenderPixels * scale * 0.998, `scale ${scale}`);
    assert.ok(Math.abs(size.width / size.height - pad.cssWidth / pad.cssHeight) < 0.005);
  }
  const lowPhone = renderSize({ cssWidth: 402, cssHeight: 874, devicePixelRatio: 3 }, QUALITY_PRESETS.low);
  assert.deepEqual([lowPhone.width, lowPhone.height, lowPhone.ratio], [503, 1093, 1.25]);
  const small = renderSize({ cssWidth: 0, cssHeight: 0, devicePixelRatio: 0 }, QUALITY_PRESETS.low);
  assert.deepEqual([small.width, small.height, small.ratio], [1, 1, 1]);
});

test("phones and small pads draw fewer pixels in the same tier, and large pads and desktops keep the full budget", () => {
  for (const device of [IPHONE, IPAD_MINI, ANDROID_PHONE, MATEPAD_SE]) assert.equal(handheldDevice({ ...device, coarse: true }), true);
  for (const device of [IPAD_PRO, TOUCH_LAPTOP]) assert.equal(handheldDevice({ ...device, coarse: true }), false);
  for (const device of [MAC, { ...IPHONE, coarse: false }, { ...IPHONE, coarse: true, shortSide: 0 }, {}, undefined]) assert.equal(handheldDevice(device), false);

  const phone = { cssWidth: 440, cssHeight: 956, devicePixelRatio: 3 };
  const pocket = renderSize(phone, QUALITY_PRESETS.high, 1, true);
  assert.deepEqual([pocket.width, pocket.height], [743, 1615]);
  assert.deepEqual([renderSize(phone, QUALITY_PRESETS.high).width, renderSize(phone, QUALITY_PRESETS.high).height], [880, 1912]);
  const mini = renderSize({ cssWidth: 744, cssHeight: 1133, devicePixelRatio: 2 }, QUALITY_PRESETS.medium, 1, true);
  assert.deepEqual([mini.width, mini.height], [747, 1138]);
  for (const preset of Object.values(QUALITY_PRESETS)) assert.ok(preset.maxHandheldPixels <= preset.maxRenderPixels, preset.name);
  assert.ok(QUALITY_PRESETS.high.maxHandheldPixels > QUALITY_PRESETS.medium.maxHandheldPixels);

  const quality = createQuality({ device: { ...IPHONE, coarse: true } });
  assert.deepEqual([quality.preset.name, quality.handheld, quality.snapshot().handheld], ["high", true, true]);
  assert.equal(createQuality({ device: IPAD_PRO }).handheld, false);
  assert.equal(createQuality().handheld, false);
});

test("rememberedQuality keeps only a valid state and a clean trail", () => {
  for (const junk of [null, undefined, "low", 3, {}, { tier: "ultra", step: 0 }, { tier: "high", step: 1 }, { tier: "medium", step: 1 }, { tier: "low", step: 3 }, { tier: "low", step: -1 }, { tier: "low", step: 0.5 }, { tier: "low" }]) {
    assert.equal(rememberedQuality(junk), null);
  }
  assert.deepEqual(rememberedQuality({ tier: "low", step: 2 }), { tier: "low", step: 2, settled: false, trail: [] });
  assert.deepEqual(rememberedQuality({ tier: "medium", step: 0 }), { tier: "medium", step: 0, settled: false, trail: [] });
  assert.deepEqual(rememberedQuality({ tier: "high", step: 0, settled: true, extra: 1 }), { tier: "high", step: 0, settled: true, trail: [] });
  assert.deepEqual(rememberedQuality({ tier: "low", step: 1, settled: "yes", trail: "none" }), { tier: "low", step: 1, settled: false, trail: [] });
  const trail = [{ tier: "high", step: 0, pace: 33.3, more: true }, { tier: "low", step: 0, pace: 0 }, { tier: "low", step: 9, pace: 20 }, null, { tier: "low", step: 0, pace: 33.4 }, { tier: "low", step: 1, pace: Infinity }];
  assert.deepEqual(rememberedQuality({ tier: "low", step: 1, trail }).trail, [{ tier: "high", step: 0, pace: 33.3 }, { tier: "low", step: 0, pace: 33.4 }]);
  const long = Array.from({ length: 9 }, () => ({ tier: "low", step: 0, pace: 30 }));
  assert.equal(rememberedQuality({ tier: "low", step: 0, trail: long }).trail.length, QUALITY_TIERS.length - 1 + QUALITY_PIXEL_STEPS.length);
});

test("occasional hitches never move auto off high", () => {
  const quality = createQuality();
  assert.equal(quality.preset.name, "high");
  for (let index = 0; index < 1000; index += 1) assert.equal(quality.update(index % 20 === 0 ? 40 : 16.7), false);
  for (let index = 0; index < 1000; index += 1) assert.equal(quality.update(index % 5 === 0 ? 40 : 16.7), false);
  assert.equal(quality.preset.name, "high");
  assert.equal(quality.snapshot().dropped, false);
  assert.equal(quality.update(0), false);
  assert.equal(quality.update(NaN), false);
});

test("a slow window drops high to medium once, and a good window after it keeps medium for the session", () => {
  const memory = makeMemory();
  const quality = createQuality({ memory });
  assert.equal(feed(quality, 40, QUALITY_MONITOR.window - 1), 0);
  assert.equal(quality.preset.name, "high");
  assert.equal(quality.update(40), true);
  assert.equal(quality.preset.name, "medium");
  assert.equal(quality.pixelScale, 1);
  assert.deepEqual(memory.writes, [{ tier: "medium", step: 0, settled: false, trail: [{ tier: "high", step: 0, pace: 40 }] }]);

  assert.equal(feed(quality, 16.7), 0);
  assert.deepEqual(memory.writes[memory.writes.length - 1], { tier: "medium", step: 0, settled: false, trail: [] });
  const writes = memory.writes.length;
  for (let index = 0; index < 1000; index += 1) assert.equal(quality.update(index % 20 === 0 ? 40 : 5), false);
  assert.equal(memory.writes.length, writes);
  assert.equal(quality.preset.name, "medium");
  assert.deepEqual({ dropped: quality.snapshot().dropped, drops: quality.snapshot().drops, settled: quality.snapshot().settled }, { dropped: true, drops: 1, settled: false });

  const resumed = createQuality({ memory });
  assert.equal(resumed.preset.name, "medium");
  assert.equal(resumed.pixelScale, 1);
});

test("a page that stays slow walks high, medium, low, low x0.7, low x0.5 and settles on the sharpest state as fast as the best", () => {
  const memory = makeMemory();
  const quality = createQuality({ memory });
  assert.equal(feed(quality, 60), 1);
  assert.deepEqual([quality.preset.name, quality.pixelScale], ["medium", 1]);
  assert.equal(feed(quality, 50), 1);
  assert.deepEqual([quality.preset.name, quality.pixelScale], ["low", 1]);
  assert.equal(feed(quality, 33.3), 1);
  assert.deepEqual([quality.preset.name, quality.pixelScale], ["low", 0.7]);
  assert.equal(feed(quality, 33.3), 1);
  assert.deepEqual([quality.preset.name, quality.pixelScale], ["low", 0.5]);
  assert.equal(feed(quality, 33.3), 1);
  assert.deepEqual([quality.preset.name, quality.pixelScale], ["low", 1]);
  assert.equal(quality.snapshot().settled, true);
  assert.equal(quality.snapshot().drops, 4);
  assert.deepEqual(memory.writes[memory.writes.length - 1].trail.map(({ tier, step }) => `${tier}:${step}`), ["high:0", "medium:0", "low:0", "low:1", "low:2"]);
  assert.equal(feed(quality, 80, 1000), 0);
  assert.deepEqual([quality.preset.name, quality.pixelScale], ["low", 1]);
  const kept = memory.writes[memory.writes.length - 1];
  assert.deepEqual({ tier: kept.tier, step: kept.step, settled: kept.settled }, { tier: "low", step: 0, settled: true });

  const resumed = createQuality({ memory });
  assert.deepEqual([resumed.preset.name, resumed.pixelScale, resumed.snapshot().settled], ["low", 1, true]);
  assert.equal(feed(resumed, 80, 1000), 0);
});

test("a frame-rate cap is not taken for a slow device: every step that brings nothing is undone", () => {
  const memory = makeMemory();
  const quality = createQuality({ device: IPHONE, memory });
  const seen = [];
  for (let round = 0; round < 5; round += 1) {
    assert.equal(feed(quality, 33.3), 1);
    seen.push(`${quality.preset.name}:${quality.pixelScale}`);
  }
  assert.deepEqual(seen, ["medium:1", "low:1", "low:0.7", "low:0.5", "high:1"]);
  assert.equal(quality.snapshot().settled, true);
  assert.equal(feed(quality, 33.3, 2000), 0);
  assert.equal(quality.preset.name, "high");
  const resumed = createQuality({ device: IPHONE, memory });
  assert.deepEqual([resumed.preset.name, resumed.pixelScale, resumed.snapshot().settled], ["high", 1, true]);
});

test("hitches in a window do not hide a frame-rate cap", () => {
  const quality = createQuality({ device: IPHONE });
  const seen = [];
  for (let round = 0; round < 5; round += 1) {
    let changes = 0;
    for (let index = 0; index < QUALITY_MONITOR.window; index += 1) {
      if (quality.update(round === 0 && index % 12 === 0 ? 250 : 33.3)) changes += 1;
    }
    assert.equal(changes, 1);
    seen.push(`${quality.preset.name}:${quality.pixelScale}`);
  }
  assert.deepEqual(seen, ["medium:1", "low:1", "low:0.7", "low:0.5", "high:1"]);
  assert.equal(quality.snapshot().settled, true);
});

test("a step that helps is kept, and a later slow window on the floor ends the search there", () => {
  const memory = makeMemory();
  const quality = createQuality({ device: ANDROID_TABLET, memory });
  assert.deepEqual([quality.preset.name, quality.pixelScale], ["low", 1]);
  assert.equal(feed(quality, 40), 1);
  assert.equal(feed(quality, 36), 1);
  assert.deepEqual([quality.preset.name, quality.pixelScale], ["low", 0.5]);
  assert.equal(feed(quality, 16.7), 0);
  assert.deepEqual(memory.writes[memory.writes.length - 1], { tier: "low", step: 2, settled: false, trail: [] });
  assert.equal(feed(quality, 33.3), 0);
  assert.deepEqual([quality.preset.name, quality.pixelScale, quality.snapshot().settled], ["low", 0.5, true]);
  assert.equal(feed(quality, 80, 1000), 0);
  assert.deepEqual([quality.preset.name, quality.pixelScale], ["low", 0.5]);
});

test("the ladder resumes mid-way from the session memory with its trail", () => {
  const memory = makeMemory();
  const first = createQuality({ memory });
  assert.equal(feed(first, 33.3), 1);
  assert.equal(feed(first, 33.3), 1);
  assert.equal(feed(first, 33.3), 1);
  const second = createQuality({ memory });
  assert.deepEqual([second.preset.name, second.pixelScale], ["low", 0.7]);
  assert.equal(feed(second, 33.3), 1);
  assert.equal(feed(second, 33.3), 1);
  assert.deepEqual([second.preset.name, second.pixelScale, second.snapshot().settled], ["high", 1, true]);
});

test("a chosen tier is pinned, and choosing auto again resolves from the session memory or the device", () => {
  const memory = makeMemory({ tier: "low", step: 1, settled: false, trail: [] });
  const high = createQuality({ setting: "high", device: IPAD_MINI, memory });
  assert.equal(high.preset.name, "high");
  assert.equal(high.setting, "high");
  assert.equal(feed(high, 50, 500), 0);
  assert.equal(high.preset.name, "high");

  const low = createQuality({ setting: "low", device: IPHONE, memory });
  assert.deepEqual([low.preset.name, low.pixelScale], ["low", 1]);
  assert.equal(feed(low, 50, 500), 0);
  assert.deepEqual([low.preset.name, low.pixelScale], ["low", 1]);
  assert.equal(memory.reads, 0);
  assert.deepEqual(memory.writes, []);

  const quality = createQuality({ setting: "auto", device: IPHONE, memory });
  assert.deepEqual([quality.preset.name, quality.pixelScale], ["low", 0.7]);
  assert.equal(quality.choose("high"), true);
  assert.deepEqual([quality.preset.name, quality.pixelScale, quality.setting], ["high", 1, "high"]);
  assert.equal(quality.choose("high"), false);
  assert.equal(quality.choose("low"), true);
  assert.deepEqual([quality.preset.name, quality.pixelScale, quality.setting], ["low", 1, "low"]);
  assert.equal(quality.choose("auto"), true);
  assert.deepEqual([quality.preset.name, quality.pixelScale, quality.setting], ["low", 0.7, "auto"]);
  assert.equal(quality.choose("ultra"), false);
  assert.equal(quality.setting, "auto");

  assert.equal(quality.choose("medium"), true);
  assert.deepEqual([quality.preset.name, quality.pixelScale, quality.setting], ["medium", 1, "medium"]);
  assert.equal(feed(quality, 50, 500), 0);
  assert.equal(quality.preset.name, "medium");

  const fresh = createQuality({ setting: "high", device: IPAD_MINI });
  assert.equal(fresh.choose("auto"), true);
  assert.equal(fresh.preset.name, "medium");
  assert.equal(createQuality({ setting: "medium", device: MATEPAD_SE }).preset.name, "medium");
});

test("a render failure falls straight to low for the page, whatever the tier, setting or ladder", () => {
  for (const [options, before] of [[{ device: IPHONE }, "high"], [{ device: IPAD_MINI }, "medium"], [{ setting: "high", device: MATEPAD_SE }, "high"], [{ search: "?quality=medium" }, "medium"]]) {
    const quality = createQuality(options);
    assert.equal(quality.preset.name, before);
    assert.equal(quality.snapshot().fallback, false);
    assert.equal(quality.fallback(), true);
    assert.deepEqual([quality.preset.name, quality.pixelScale], ["low", 1]);
    assert.equal(quality.preset.look, false);
    assert.equal(quality.preset.antialias, "none");
    assert.equal(quality.snapshot().fallback, true);
    assert.equal(quality.fallback(), false);
    quality.choose("high");
    assert.equal(quality.preset.name, "low");
    quality.choose("auto");
    assert.equal(quality.preset.name, "low");
  }

  const memory = makeMemory();
  const ladder = createQuality({ memory });
  assert.equal(feed(ladder, 40), 1);
  assert.equal(ladder.preset.name, "medium");
  const writes = memory.writes.length;
  assert.equal(ladder.fallback(), true);
  assert.equal(memory.writes.length, writes);
  assert.equal(feed(ladder, 33.3), 1);
  assert.deepEqual([ladder.preset.name, ladder.pixelScale], ["low", 0.7]);
  assert.equal(feed(ladder, 33.3), 1);
  assert.equal(feed(ladder, 33.3), 1);
  assert.deepEqual([ladder.preset.name, ladder.pixelScale, ladder.snapshot().settled], ["low", 1, true]);

  const resumed = createQuality({ memory: makeMemory({ tier: "low", step: 2, settled: false, trail: [{ tier: "high", step: 0, pace: 33.3 }, { tier: "low", step: 0, pace: 40 }] }) });
  resumed.choose("high");
  assert.equal(resumed.fallback(), true);
  assert.equal(resumed.choose("auto"), true);
  assert.deepEqual([resumed.preset.name, resumed.pixelScale], ["low", 0.5]);
  assert.equal(feed(resumed, 33.3), 0);
  assert.deepEqual([resumed.preset.name, resumed.pixelScale, resumed.snapshot().settled], ["low", 0.5, true]);

  const low = createQuality({ device: MATEPAD_SE });
  assert.equal(low.fallback(), false);
  assert.deepEqual([low.preset.name, low.snapshot().fallback], ["low", true]);
});

test("a stage bind resets the window so a load hitch never counts", () => {
  const quality = createQuality();
  feed(quality, 40, QUALITY_MONITOR.window - 1);
  quality.reset();
  assert.equal(feed(quality, 16, QUALITY_MONITOR.window - 1), 0);
  assert.equal(quality.preset.name, "high");
  assert.equal(quality.snapshot().samples, QUALITY_MONITOR.window - 1);
});
