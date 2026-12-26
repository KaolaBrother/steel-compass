export const BOOT_HINTS = Object.freeze({
  insecure: "3D 画面需要 WebGPU，而浏览器只在安全连接（https://）下提供 WebGPU。请改用 https:// 开头的地址打开本页。",
  noGpu: "当前浏览器不支持 WebGPU，无法显示 3D 画面。请使用新版 Chrome、Edge、Safari 或其他支持 WebGPU 的浏览器打开。",
  failed: "3D 画面启动失败。请刷新页面重试；如果仍然失败，请把下面的错误信息发给开发者。",
  lost: "3D 渲染已中断（图形设备丢失或出错）。请重新加载；如果反复出现，请在暂停菜单把画质改为「低」。",
});

export const RELOAD_LABEL = "重新加载";

export function bootHint({ secure = true, gpu = true } = {}) {
  if (secure === false) return BOOT_HINTS.insecure;
  if (gpu === false) return BOOT_HINTS.noGpu;
  return BOOT_HINTS.failed;
}

export function bootErrorText(error, environment = {}) {
  const raw = String(error?.stack ?? error ?? "").trim();
  const hint = bootHint(environment);
  return raw ? `${hint}\n\n${raw}` : hint;
}

export function renderErrorText(detail) {
  const raw = String(detail ?? "").trim();
  return raw ? `${BOOT_HINTS.lost}\n\n${raw}` : BOOT_HINTS.lost;
}

export function readBootEnvironment(scope = globalThis) {
  return {
    secure: scope.isSecureContext !== false,
    gpu: scope.navigator?.gpu !== undefined && scope.navigator?.gpu !== null,
  };
}

export function showBootError(text, doc = globalThis.document, reload = null) {
  const el = doc?.getElementById?.("boot-error");
  if (!el) return false;
  el.hidden = false;
  el.textContent = text;
  if (reload !== null) {
    const button = doc.createElement("button");
    button.type = "button";
    button.className = "button button-primary";
    button.textContent = RELOAD_LABEL;
    button.addEventListener("click", reload);
    el.prepend(button, "\n\n");
  }
  return true;
}
