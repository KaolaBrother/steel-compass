const GUARDED_EVENTS = Object.freeze(["selectstart", "contextmenu", "dragstart", "gesturestart"]);

export function bindEventGuards(target = window) {
  const prevent = (event) => event.preventDefault();
  for (const type of GUARDED_EVENTS) {
    target.addEventListener(type, prevent, { capture: true });
  }
  return () => {
    for (const type of GUARDED_EVENTS) {
      target.removeEventListener(type, prevent, { capture: true });
    }
  };
}
