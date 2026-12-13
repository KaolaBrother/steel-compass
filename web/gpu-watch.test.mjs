import assert from "node:assert/strict";
import test from "node:test";
import { gpuErrorKind, watchGpuDevices } from "./gpu-watch.mjs";

class GPUValidationError extends Error {}
class GPUOutOfMemoryError extends Error {}

function fakeScope() {
  const listeners = [];
  let lose = null;
  const device = {
    lost: new Promise((resolve) => {
      lose = resolve;
    }),
    addEventListener(type, fn) {
      listeners.push({ type, fn });
    },
  };
  class GPUAdapter {
    async requestDevice(desc) {
      this.asked = desc;
      return device;
    }
  }
  return { scope: { GPUAdapter }, device, listeners, lose: (info) => lose(info) };
}

test("gpuErrorKind names the WebGPU error classes", () => {
  assert.equal(gpuErrorKind(new GPUValidationError("x")), "validation");
  assert.equal(gpuErrorKind(new GPUOutOfMemoryError("x")), "out-of-memory");
  assert.equal(gpuErrorKind(null), "unknown");
});

test("every device the engine requests reports its uncaptured errors and its loss", async () => {
  const { scope, device, listeners, lose } = fakeScope();
  const events = [];
  const restore = watchGpuDevices(scope, (event) => events.push(event));
  const adapter = new scope.GPUAdapter();
  assert.equal(await adapter.requestDevice({ label: "engine" }), device);
  assert.deepEqual(adapter.asked, { label: "engine" });
  assert.deepEqual(listeners.map((l) => l.type), ["uncapturederror"]);
  listeners[0].fn({ error: new GPUValidationError("pipeline failed") });
  lose({ reason: "unknown", message: "gpu hang" });
  await device.lost;
  await Promise.resolve();
  assert.deepEqual(events, [
    { type: "gpu-error", kind: "validation", message: "pipeline failed" },
    { type: "gpu-lost", reason: "unknown", message: "gpu hang" },
  ]);
  restore();
  assert.equal(scope.GPUAdapter.prototype.requestDevice.name, "requestDevice");
  listeners.length = 0;
  await new scope.GPUAdapter().requestDevice();
  assert.equal(listeners.length, 0);
});

test("a page without WebGPU installs nothing", () => {
  assert.equal(watchGpuDevices({}), null);
  assert.equal(watchGpuDevices({ GPUAdapter: { prototype: {} } }), null);
});
