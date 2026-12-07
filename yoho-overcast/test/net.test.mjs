import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { loadPlugin } from "./helpers.mjs";

const feedXml = readFileSync(new URL("./fixtures/feed-basic.xml", import.meta.url), "utf8");
const FEED = "https://example.com/feed";

test("fetchText sets User-Agent", async () => {
  const { mod, calls } = await loadPlugin({ routes: { [FEED]: { body: "hi" } } });
  const r = await mod.fetchText(FEED);
  assert.equal(r.status, 200);
  assert.equal(r.text, "hi");
  assert.match(calls[0].init.headers["User-Agent"], /^MyGoMusicPodcast\/\d/);
});

test("fetchText rejects after timeout", async () => {
  const { mod } = await loadPlugin({ routes: { [FEED]: () => new Promise(() => {}) } });
  await assert.rejects(mod.fetchText(FEED, { timeoutMs: 50 }), /timeout/);
});

test("loadFeed caches and respects TTL", async () => {
  const { mod, calls } = await loadPlugin({ routes: { [FEED]: { body: feedXml } } });
  let now = 1_000_000;
  mod._setNow(() => now);
  const a = await mod.loadFeed(FEED);
  assert.equal(a.fromCache, false);
  assert.equal(a.episodes.length, 3);
  const b = await mod.loadFeed(FEED);
  assert.equal(b.fromCache, true);
  assert.equal(calls.length, 1);
  now += 31 * 60 * 1000;
  const c = await mod.loadFeed(FEED);
  assert.equal(c.fromCache, false);
  assert.equal(calls.length, 2);
});

test("loadFeed sends If-None-Match and keeps cache on 304", async () => {
  let hits = 0;
  const { mod, calls } = await loadPlugin({
    routes: {
      [FEED]: () => (++hits === 1 ? { body: feedXml, headers: { ETag: '"v1"', "Last-Modified": "Mon, 01 Jan 2026 00:00:00 GMT" } } : { status: 304 }),
    },
  });
  let now = 1_000_000;
  mod._setNow(() => now);
  await mod.loadFeed(FEED);
  now += 31 * 60 * 1000;
  const r = await mod.loadFeed(FEED);
  assert.equal(calls[1].init.headers["If-None-Match"], '"v1"');
  assert.equal(calls[1].init.headers["If-Modified-Since"], "Mon, 01 Jan 2026 00:00:00 GMT");
  assert.equal(r.episodes.length, 3);
  assert.equal(r.fromCache, true);
  const third = await mod.loadFeed(FEED);
  assert.equal(calls.length, 2, "304 refreshed fetchedAt so no new fetch within TTL");
  assert.equal(third.fromCache, true);
});

test("loadFeed returns stale cache on network error", async () => {
  let hits = 0;
  const { mod } = await loadPlugin({ routes: { [FEED]: () => (++hits === 1 ? { body: feedXml } : { status: 500, body: "boom" }) } });
  let now = 1_000_000;
  mod._setNow(() => now);
  await mod.loadFeed(FEED);
  now += 31 * 60 * 1000;
  const r = await mod.loadFeed(FEED);
  assert.equal(r.fromCache, true);
  assert.equal(r.episodes.length, 3);
});

test("loadFeed throws unavailable with no cache", async () => {
  const { mod } = await loadPlugin({ routes: { [FEED]: { status: 500, body: "boom" } } });
  await assert.rejects(mod.loadFeed(FEED), (e) => e.code === "unavailable");
});

test("loadFeed force bypasses TTL", async () => {
  const { mod, calls } = await loadPlugin({ routes: { [FEED]: { body: feedXml } } });
  await mod.loadFeed(FEED);
  await mod.loadFeed(FEED, { force: true });
  assert.equal(calls.length, 2);
});

test("mapLimit runs at most N at once and honours deadline", async () => {
  const { mod } = await loadPlugin();
  let running = 0, peak = 0;
  const job = (ms) => async () => {
    running++; peak = Math.max(peak, running);
    await new Promise((r) => setTimeout(r, ms));
    running--;
    return ms;
  };
  const results = await mod.mapLimit([job(10), job(10), job(10), job(10), job(500)], 2, (fn) => fn(), { deadlineMs: 100 });
  assert.equal(peak, 2);
  assert.deepEqual(results.slice(0, 4), [10, 10, 10, 10]);
  assert.equal(results[4], undefined);
});

test("loadFeed fetches the address as given, not the https-normalized one", async () => {
  const { mod, calls } = await loadPlugin({ routes: { "http://only.example.com/rss": { body: feedXml } } });
  await mod.loadFeed("http://only.example.com/rss");
  assert.equal(calls[0].url, "http://only.example.com/rss");
});

test("loadFeed logs the feed without its query string", async () => {
  let hits = 0;
  const PRIVATE = "https://p.example.com/feed?token=SECRET";
  const { mod } = await loadPlugin({ routes: { [PRIVATE]: () => (++hits === 1 ? { body: feedXml } : { status: 500 }) } });
  let now = 1_000_000;
  mod._setNow(() => now);
  await mod.loadFeed(PRIVATE);
  now += 31 * 60 * 1000;
  const warned = [];
  const orig = console.warn;
  console.warn = (m) => warned.push(String(m));
  try {
    const r = await mod.loadFeed(PRIVATE);
    assert.equal(r.fromCache, true);
  } finally {
    console.warn = orig;
  }
  assert.equal(warned.length, 1);
  assert.ok(!warned[0].includes("SECRET"), warned[0]);
  assert.ok(warned[0].includes("p.example.com/feed"), warned[0]);
});

test("fetchText refuses bodies over the size cap", async () => {
  const { mod } = await loadPlugin({ routes: { [FEED]: { headers: { "Content-Length": String(50 * 1024 * 1024) }, body: "x" } } });
  await assert.rejects(mod.fetchText(FEED), /too large/);
  const { mod: mod2 } = await loadPlugin({ routes: { [FEED]: { body: "y".repeat(11 * 1024 * 1024) } } });
  await assert.rejects(mod2.fetchText(FEED), /too large/);
});

test("loadFeed scrubs the raw address out of underlying fetch errors", async () => {
  let hits = 0;
  const PRIVATE = "https://p.example.com/feed?token=SECRET";
  const { mod } = await loadPlugin({ routes: { [PRIVATE]: () => (++hits === 1 ? { body: feedXml } : Promise.reject(new Error(`fetch failed for ${PRIVATE}`))) } });
  let now = 1_000_000;
  mod._setNow(() => now);
  await mod.loadFeed(PRIVATE);
  now += 31 * 60 * 1000;
  const warned = [];
  const orig = console.warn;
  console.warn = (m) => warned.push(String(m));
  try {
    await mod.loadFeed(PRIVATE);
  } finally {
    console.warn = orig;
  }
  assert.equal(warned.length, 1);
  assert.ok(!warned[0].includes("SECRET"), warned[0]);
});
