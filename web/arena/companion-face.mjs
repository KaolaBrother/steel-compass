import { iconSvg } from "../icons.mjs";

export const COMPANION_PORTRAITS = Object.freeze({
  sparrow: "./story/portraits/man-grin.webp",
  wrench: "./story/portraits/wei-easy.webp",
  anvil: "./story/portraits/batu-calm.webp",
  swift: "./story/portraits/yan-calm.webp",
});

export function createFace(doc, className, { size = 22 } = {}) {
  const element = doc.createElement("span");
  element.className = className;
  element.setAttribute("aria-hidden", "true");
  let shown = null;
  return {
    element,
    show(who, icon) {
      if (who === shown) return;
      shown = who;
      element.innerHTML = iconSvg(icon, size);
      element.setAttribute("data-portrait", "false");
      const src = COMPANION_PORTRAITS[who];
      if (src === undefined) return;
      const image = doc.createElement("img");
      image.alt = "";
      image.onload = () => {
        if (shown !== who) return;
        element.innerHTML = "";
        element.append(image);
        element.setAttribute("data-portrait", "true");
      };
      image.src = src;
    },
  };
}
