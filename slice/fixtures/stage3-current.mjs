import { readFileSync } from "node:fs";

import { ENCOUNTERS } from "../encounters.mjs";

const CURRENT_WALL_CHANGES = Object.freeze({
  "1,5": Object.freeze({ alive: true, health: 999, missileHits: 1 }),
  "5,3": Object.freeze({ alive: false, health: 0, missileHits: 0 }),
  "8,3": Object.freeze({ alive: false, health: 0, missileHits: 0 }),
  "1,7": Object.freeze({ alive: true, health: 1, missileHits: 0 }),
  "2,11": Object.freeze({ alive: true, health: 1, missileHits: 0 }),
});

export function stage3MidFightOnCurrentContent() {
  const fixture = JSON.parse(readFileSync(new URL("./v1/v1-stage3-mid-fight.json", import.meta.url), "utf8"));
  fixture.slice.wave.encounter.revision = ENCOUNTERS[2].revision;
  fixture.slice.stage.wallChanges = JSON.parse(JSON.stringify(CURRENT_WALL_CHANGES));
  return fixture;
}
