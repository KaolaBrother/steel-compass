import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const DOCUMENTS = ["AGENTS.md", "docs/design.md"];
const REPOSITORY_PATH = /^(?:slice|web|docs|kaola-workflow)\/[A-Za-z0-9_.\/-]+$/;

function namedPaths(source) {
  const paths = new Set();
  for (const match of source.matchAll(/`([^`\n]+)`/g)) {
    const token = match[1].trim();
    if (REPOSITORY_PATH.test(token)) paths.add(token.replace(/\/$/, ""));
  }
  return [...paths];
}

test("every repository path named by AGENTS.md and the design record exists", () => {
  for (const document of DOCUMENTS) {
    const source = readFileSync(join(root, document), "utf8");
    const paths = namedPaths(source);
    assert.ok(paths.length >= 20, `${document} names too few paths to be a layout record`);
    for (const path of paths) {
      assert.ok(existsSync(join(root, path)), `${document} names a missing path: ${path}`);
    }
  }
});
