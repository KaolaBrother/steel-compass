import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import { Group } from "@vrpai/sdk";

const webDir = new URL("./", import.meta.url);

const groupViewModules = fs
  .readdirSync(webDir)
  .filter((file) => file.endsWith(".mjs") && !file.endsWith(".test.mjs"))
  .filter((file) => /import\s*\{[^}]*\bGroup\b[^}]*\}\s*from\s*"@vrpai\/sdk"/.test(fs.readFileSync(new URL(file, webDir), "utf8")))
  .sort();

Group.prototype._setPendingGroupOp = function rejectGroupOp(key) {
  throw new Error(`view set ${key} on SDK Group "${this.name}"; the pinned web engine rejects every Group op`);
};

test("every view module that builds an SDK Group has a scenario test run under the Group-op guard", () => {
  assert.ok(groupViewModules.includes("pickup-fx.mjs"));
  assert.ok(groupViewModules.includes("duel-fx.mjs"));
  for (const file of groupViewModules) {
    assert.ok(fs.existsSync(new URL(file.replace(/\.mjs$/, ".test.mjs"), webDir)), `${file} has no test file`);
  }
});

for (const file of groupViewModules) {
  await import(new URL(file.replace(/\.mjs$/, ".test.mjs"), webDir));
}
