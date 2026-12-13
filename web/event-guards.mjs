const GUARDED_EVENTS = Object.freeze(["selectstart", "contextmenu", "dragstart", "gesturestart", "gesturechange", "gestureend"]);
const CLICK_TARGETS = "button, a[href], input, select, textarea, label, summary, [role='button']";
const ACTIVE = Object.freeze({ capture: true, passive: false });
const WATCH = Object.freeze({ capture: true, passive: true });

export const DOUBLE_TAP = Object.freeze({ windowMs: 300, slopPx: 10 });

function clickTarget(node) {
  return typeof node?.closest === "function" ? node.closest(CLICK_TARGETS) : null;
}

export function bindEventGuards(target = window) {
  const prevent = (event) => event.preventDefault();
  let clicked = { node: null, count: 0, at: -Infinity };
  const countClick = (event) => {
    const node = clickTarget(event.target);
    const same = node !== null && node === clicked.node && event.timeStamp - clicked.at <= DOUBLE_TAP.windowMs * 2;
    clicked = { node, count: same ? clicked.count + 1 : 1, at: event.timeStamp };
  };
  const doubleClick = (event) => {
    event.preventDefault();
    const node = clickTarget(event.target);
    if (node === null || node !== clicked.node || clicked.count !== 1) return;
    clicked = { ...clicked, count: 2 };
    setTimeout(() => node.click(), 0);
  };
  let start = null;
  let lastTap = -Infinity;
  const touchStart = (event) => {
    const touch = event.touches?.length === 1 ? event.touches[0] : null;
    start = touch ? { x: touch.clientX, y: touch.clientY } : null;
    if (!touch) lastTap = -Infinity;
  };
  const touchEnd = (event) => {
    const touch = event.changedTouches?.length === 1 ? event.changedTouches[0] : null;
    const tap = touch !== null && start !== null && (event.touches?.length ?? 0) === 0
      && Math.hypot(touch.clientX - start.x, touch.clientY - start.y) <= DOUBLE_TAP.slopPx;
    start = null;
    if (!tap) {
      lastTap = -Infinity;
      return;
    }
    const now = event.timeStamp;
    const quick = now - lastTap <= DOUBLE_TAP.windowMs;
    lastTap = now;
    if (quick && event.cancelable !== false && clickTarget(event.target) === null) event.preventDefault();
  };
  const bindings = [
    ...GUARDED_EVENTS.map((type) => [type, prevent, ACTIVE]),
    ["click", countClick, WATCH],
    ["dblclick", doubleClick, ACTIVE],
    ["touchstart", touchStart, WATCH],
    ["touchend", touchEnd, ACTIVE],
  ];
  for (const [type, fn, options] of bindings) target.addEventListener(type, fn, options);
  return () => {
    for (const [type, fn, options] of bindings) target.removeEventListener(type, fn, options);
  };
}
