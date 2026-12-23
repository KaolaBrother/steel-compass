import assert from "node:assert/strict";
import test from "node:test";
import { skipOutputDither } from "./output-dither.mjs";

function fakeScope() {
  const made = [];
  class GPUDevice {
    createRenderPipeline(desc) {
      made.push(desc);
      return { label: desc.label };
    }
  }
  return { scope: { GPUDevice }, made };
}

test("the composite pipeline is built without the engine's output dither", () => {
  const { scope, made } = fakeScope();
  const restore = skipOutputDither(scope);
  const device = new scope.GPUDevice();
  const desc = { label: "composite", fragment: { entryPoint: "fs_main", constants: { OUTPUT_DITHER: 1, OTHER: 3 } } };
  assert.deepEqual(device.createRenderPipeline(desc), { label: "composite" });
  assert.deepEqual(made[0].fragment, { entryPoint: "fs_main", constants: { OUTPUT_DITHER: 0, OTHER: 3 } });
  assert.equal(desc.fragment.constants.OUTPUT_DITHER, 1);
  restore();
  device.createRenderPipeline(desc);
  assert.equal(made[1], desc);
});

test("every other pipeline reaches the device as the engine wrote it", () => {
  const { scope, made } = fakeScope();
  skipOutputDither(scope);
  const device = new scope.GPUDevice();
  const list = [{ label: "depth only" }, { label: "mesh", fragment: { entryPoint: "fs_main" } }, { label: "pick", fragment: { constants: { LAYERS: 2 } } }];
  for (const desc of list) device.createRenderPipeline(desc);
  assert.ok(made.every((desc, k) => desc === list[k]));
  assert.equal(skipOutputDither({}), null);
});
