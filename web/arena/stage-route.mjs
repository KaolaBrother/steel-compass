import { ARENA_REGISTRY, nextRegisteredStage, registeredStage } from "../../slice/arenas/registry.mjs";

export const STAGE_PARAM = "stage";
export const RUN_PARAM = "run";
export const DAY_PARAM = "day";

export function routeStage(search, registry = ARENA_REGISTRY) {
  const raw = new URLSearchParams(search).get(STAGE_PARAM);
  const asked = raw === null ? "1" : raw.trim();
  const entry = registeredStage(asked, registry);
  if (entry === null) return { entry: null, asked: raw, choices: registry.map(({ number, title }) => ({ number, title, href: stageHref(search, number) })) };
  const next = nextRegisteredStage(entry.number, registry);
  return { entry, next, last: next === null };
}

export function stageHref(search, number) {
  const params = new URLSearchParams(search);
  params.delete(RUN_PARAM);
  params.delete("kit");
  params.delete("theme");
  params.set(STAGE_PARAM, String(number));
  return `?${params}`;
}

export function storyHref(search) {
  const params = new URLSearchParams(search);
  params.delete(STAGE_PARAM);
  params.delete("kit");
  params.delete("theme");
  params.delete("phase");
  params.set(RUN_PARAM, "story");
  return `?${params}`;
}

export function runHref(search, run = "gauntlet") {
  const params = new URLSearchParams(search);
  params.delete(STAGE_PARAM);
  params.delete("kit");
  params.delete("theme");
  params.delete("mut");
  params.delete("phase");
  params.delete("seed");
  params.set(RUN_PARAM, run);
  return `?${params}`;
}

export function mapHref(search) {
  const params = new URLSearchParams(search);
  params.delete(STAGE_PARAM);
  params.delete(RUN_PARAM);
  params.delete(DAY_PARAM);
  params.delete("kit");
  params.delete("theme");
  params.delete("mut");
  params.delete("phase");
  const query = params.toString();
  return query.length > 0 ? `?${query}` : "?";
}

export function stagePageTitle(title) {
  return `钢铁罗盘 · ${title}`;
}
