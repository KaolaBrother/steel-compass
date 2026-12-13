import assert from "node:assert/strict";
import test from "node:test";
import { BOOT_HINTS, bootErrorText, bootHint, readBootEnvironment, renderErrorText, showBootError } from "./boot-error.mjs";

const RAW = "Error: WebGPURenderer: navigator.gpu is unavailable";

test("an insecure page is told to switch to https and keeps the raw error", () => {
  const text = bootErrorText(new Error("WebGPURenderer: navigator.gpu is unavailable"), { secure: false, gpu: false });
  assert.ok(text.startsWith(BOOT_HINTS.insecure));
  assert.match(text, /https:\/\//);
  assert.ok(text.includes(RAW));
});

test("a secure page without WebGPU is told to use a WebGPU browser", () => {
  const text = bootErrorText(RAW, { secure: true, gpu: false });
  assert.ok(text.startsWith(BOOT_HINTS.noGpu));
  assert.match(text, /WebGPU/);
  assert.ok(text.endsWith(RAW));
});

test("any other boot failure gets the generic hint and the raw error", () => {
  assert.equal(bootHint(), BOOT_HINTS.failed);
  assert.equal(bootErrorText("boom", { secure: true, gpu: true }), `${BOOT_HINTS.failed}\n\nboom`);
  assert.equal(bootErrorText(null), BOOT_HINTS.failed);
  for (const hint of Object.values(BOOT_HINTS)) assert.match(hint, /[一-鿿]/);
});

test("a render failure during play explains itself and keeps the detail", () => {
  assert.equal(renderErrorText("GPU device lost (unknown)"), `${BOOT_HINTS.lost}\n\nGPU device lost (unknown)`);
  assert.equal(renderErrorText(""), BOOT_HINTS.lost);
  assert.match(BOOT_HINTS.lost, /低/);
});

test("readBootEnvironment reads the secure context and navigator.gpu", () => {
  assert.deepEqual(readBootEnvironment({ isSecureContext: false, navigator: {} }), { secure: false, gpu: false });
  assert.deepEqual(readBootEnvironment({ isSecureContext: true, navigator: { gpu: {} } }), { secure: true, gpu: true });
  assert.deepEqual(readBootEnvironment({}), { secure: true, gpu: false });
});

test("showBootError reveals the boot-error box with the text", () => {
  const el = { hidden: true, textContent: "" };
  const doc = { getElementById: (id) => (id === "boot-error" ? el : null) };
  assert.equal(showBootError("hello", doc), true);
  assert.deepEqual(el, { hidden: false, textContent: "hello" });
  assert.equal(showBootError("hello", { getElementById: () => null }), false);
  assert.equal(showBootError("hello", undefined), false);
});
