import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const manifest = JSON.parse(readFileSync(new URL("../plugin.json", import.meta.url), "utf8"));
const zh = JSON.parse(readFileSync(new URL("../locales/zh-CN.json", import.meta.url), "utf8"));

test("manifest identifies the podcast plugin", () => {
  assert.equal(manifest.id, "yoho-overcast");
  assert.equal(manifest.name, "Overcast");
  assert.equal(manifest.main, "index.js");
  assert.equal(manifest.playback, "stream");
  assert.deepEqual(manifest.permissions.network, ["*"]);
  assert.equal(manifest.settings, undefined, "nothing to fill in: sign in from the account menu");
});
