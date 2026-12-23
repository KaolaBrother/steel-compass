export function skipOutputDither(scope = globalThis) {
  const proto = scope.GPUDevice?.prototype;
  if (typeof proto?.createRenderPipeline !== "function") return null;
  const original = proto.createRenderPipeline;
  proto.createRenderPipeline = function createRenderPipeline(desc) {
    const constants = desc?.fragment?.constants;
    if (constants?.OUTPUT_DITHER === undefined) return original.call(this, desc);
    return original.call(this, { ...desc, fragment: { ...desc.fragment, constants: { ...constants, OUTPUT_DITHER: 0 } } });
  };
  return () => {
    proto.createRenderPipeline = original;
  };
}
