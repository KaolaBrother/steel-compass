export function gpuErrorKind(error) {
  const name = error?.constructor?.name ?? "";
  if (/OutOfMemory/i.test(name)) return "out-of-memory";
  if (/Validation/i.test(name)) return "validation";
  if (/Internal/i.test(name)) return "internal";
  return "unknown";
}

export function watchGpuDevices(scope = globalThis, onEvent = () => {}) {
  const proto = scope.GPUAdapter?.prototype;
  if (!proto || typeof proto.requestDevice !== "function") return null;
  const original = proto.requestDevice;
  proto.requestDevice = async function requestDevice(...args) {
    const device = await original.apply(this, args);
    device?.addEventListener?.("uncapturederror", (event) => {
      onEvent({ type: "gpu-error", kind: gpuErrorKind(event?.error), message: String(event?.error?.message ?? event?.error ?? "").slice(0, 400) });
    });
    device?.lost?.then?.((info) => {
      onEvent({ type: "gpu-lost", reason: String(info?.reason ?? "unknown"), message: String(info?.message ?? "").slice(0, 400) });
    });
    return device;
  };
  return () => {
    proto.requestDevice = original;
  };
}
