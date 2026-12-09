import { iconSvg } from "./icons.mjs";

const ABILITY_BY_ACTION = { "missile-strike": "missileStrike", "air-support": "airSupport" };
const TOUCH_POINTERS = new Set(["touch", "pen"]);

export function reloadRemaining(slice) {
  if (!slice || !(slice.fireCooldown > 0) || !(slice.fireRate > 0)) return 0;
  return Math.min(1, slice.fireCooldown / slice.fireRate);
}

function accessibleName(name, status) {
  const reason = status.usable || status.reason === "empty" ? null : status.reason.replaceAll("-", " ");
  return `${name}, ${status.count} charge${status.count === 1 ? "" : "s"}${reason ? `, ${reason}` : ""}`;
}

function revealOnTouch(root, target) {
  const reveal = (event) => {
    if (!TOUCH_POINTERS.has(event.pointerType)) return;
    target.removeEventListener("pointerdown", reveal, true);
    root.dataset.touch = "true";
    target.dispatchEvent(new Event("resize"));
  };
  target.addEventListener("pointerdown", reveal, true);
}

export function createTouchControls({ fire, special, root = document.body, target = window }) {
  for (const node of [...fire.querySelectorAll("[data-icon]"), ...special.querySelectorAll("[data-icon]")]) {
    node.innerHTML = iconSvg(node.dataset.icon);
  }
  const abilities = [...special.querySelectorAll("[data-action]")].map((element) => ({
    element,
    ability: ABILITY_BY_ACTION[element.dataset.action],
    name: element.getAttribute("aria-label"),
  }));
  for (const entry of abilities) {
    const stop = () => entry.element.classList.remove("is-gained");
    entry.element.addEventListener("animationend", stop);
    entry.element.addEventListener("animationcancel", stop);
  }
  revealOnTouch(root, target);

  let boundSlice = null;
  let reload = null;
  const counts = new Map();

  function syncReload(slice) {
    const next = reloadRemaining(slice);
    if (next === reload) return;
    reload = next;
    fire.style.setProperty("--reload", String(next));
    fire.dataset.reloading = String(next > 0);
  }

  function pulse(element) {
    element.classList.remove("is-gained");
    void element.offsetWidth;
    element.classList.add("is-gained");
  }

  function syncAbility({ element, ability, name }, status, fresh) {
    const before = counts.get(ability);
    counts.set(ability, status.count);
    if (element.dataset.charges !== String(status.count)) element.dataset.charges = String(status.count);
    const label = accessibleName(name, status);
    if (element.getAttribute("aria-label") !== label) element.setAttribute("aria-label", label);
    if (element.disabled !== !status.usable) {
      element.disabled = !status.usable;
      if (element.disabled) element.classList.remove("pressed");
    }
    if (!fresh && status.count > before) pulse(element);
  }

  return {
    update(slice, statuses) {
      const fresh = slice !== boundSlice;
      boundSlice = slice;
      syncReload(slice);
      if (fresh) {
        counts.clear();
        for (const { element } of abilities) element.classList.remove("is-gained");
      }
      for (const entry of abilities) {
        const status = statuses?.[entry.ability];
        if (status) syncAbility(entry, status, !counts.has(entry.ability));
      }
    },
  };
}
