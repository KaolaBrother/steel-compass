import { CAST } from "./cast.mjs";
import { LINES_EN } from "./lines-en.mjs";

export function spokenIn(language, line) {
  const english = language === "en";
  const { name, call } = english ? CAST[line.who].en : CAST[line.who];
  return { ...line, lang: language, name, call, text: english ? LINES_EN[line.id] : line.text };
}
