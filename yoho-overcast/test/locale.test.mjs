import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const src = readFileSync(new URL("../index.js", import.meta.url), "utf8");
const zh = JSON.parse(readFileSync(new URL("../locales/zh-CN.json", import.meta.url), "utf8"));

test("every host.t string literal has a zh-CN entry", () => {
  const keys = new Set();
  for (const m of src.matchAll(/\bt\("([^"\\]*(?:\\.[^"\\]*)*)"\)/g)) keys.add(m[1]);
  for (const m of src.matchAll(/\bt\(([A-Z_]+)\)/g)) {
    const c = new RegExp(`const ${m[1]} = "([^"]+)"`).exec(src);
    if (c) keys.add(c[1]);
  }
  assert.ok(keys.size >= 10, `found only ${keys.size} strings`);
  const missing = [...keys].filter((k) => !(k in zh));
  assert.deepEqual(missing, []);
});

test("zh-CN copy uses full-width punctuation only", () => {
  for (const [k, v] of Object.entries(zh)) {
    const stripped = v.replace(/https?:\/\/\S+/g, "").replace(/\{[a-z]+\}/g, "").replace(/\b(RSS|Overcast|gpodder\.net)\b/g, "");
    assert.ok(!/[,:;!?()]/.test(stripped), `half-width punctuation in "${k}": ${v}`);
  }
});
