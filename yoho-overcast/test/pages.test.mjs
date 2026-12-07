import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { loadPlugin } from "./helpers.mjs";

const fx = (n) => readFileSync(new URL(`./fixtures/${n}`, import.meta.url), "utf8");
const A = "https://a.example.com/rss";
const B = "https://b.example.com/rss";
const SLOW = "https://slow.example.com/rss";

function feed(title, items) {
  const body = items.map(([t, d]) => `<item><title>${t}</title><guid>${t}</guid><pubDate>${d}</pubDate><enclosure url="https://x/${t}.mp3" type="audio/mpeg"/></item>`).join("");
  return `<rss><channel><title>${title}</title>${body}</channel></rss>`;
}
const routes = {
  [A]: { body: feed("A", [["a1", "Mon, 02 Nov 2026 00:00:00 GMT"], ["a2", "Wed, 04 Nov 2026 00:00:00 GMT"]]) },
  [B]: { body: feed("B", [["b1", "Tue, 03 Nov 2026 00:00:00 GMT"], ["b2", "Thu, 05 Nov 2026 00:00:00 GMT"]]) },
  [SLOW]: () => new Promise(() => {}),
};

test("home lists latest episodes newest first across feeds", async () => {
  const { mod } = await loadPlugin({ routes });
  await mod.subscribe(A, "paste");
  await mod.subscribe(B, "paste");
  const h = await mod.home();
  assert.equal(h.sections[0].title, "Latest episodes");
  assert.equal(h.sections[0].morePage, "latest");
  assert.deepEqual(h.sections[0].tracks.map((t) => t.name), ["b2", "a2", "b1", "a1"]);
  assert.ok(h.sections[0].tracks.every((t) => t.enclosure === undefined));
  assert.equal(h.sections[1].title, "Subscriptions");
  assert.deepEqual(h.sections[1].shows.map((s) => s.name), ["A", "B"]);
});

test("home uses stale cache when a feed times out", async () => {
  const { mod, storage } = await loadPlugin({ routes });
  let now = 1_000_000;
  mod._setNow(() => now);
  await mod.subscribe(A, "paste");
  // A subscription whose feed will hang, with a cache entry from an earlier day.
  const slowId = mod.feedIdOf(SLOW, globalThis.host.crypto.md5);
  storage.subs[slowId] = { url: SLOW, title: "Slow", addedAt: now, source: "paste" };
  storage[`feed:${slowId}`] = {
    fetchedAt: now - 2 * 24 * 3600 * 1000,
    show: { id: slowId, name: "Slow", imageUrl: "", description: "", publisher: "", episodeCount: 1, feedUrl: SLOW },
    episodes: [{ id: `${slowId}:x`, name: "slow-old", artists: [], album: { id: slowId, name: "Slow" }, showId: slowId, published: "2026-11-06", enclosure: { url: "https://x/s.mp3", type: "mp3" } }],
  };
  now += 31 * 60 * 1000;
  mod._setDeadline(200);
  mod._setFetchTimeout(5000);
  const t0 = Date.now();
  const h = await mod.home();
  assert.ok(Date.now() - t0 < 1000, "home must not wait for the hung feed");
  assert.deepEqual(h.sections[0].tracks.map((t) => t.name), ["slow-old", "a2", "a1"]);
});

test("home has no sources section; the account page is reached from the account menu", async () => {
  const { mod } = await loadPlugin({ routes });
  const h = await mod.home();
  assert.equal(h.sections.length, 2);
  assert.ok(h.sections[0].empty, "empty copy when nothing is subscribed");
});

test("browse latest returns all and unknown page throws unavailable", async () => {
  const { mod } = await loadPlugin({ routes });
  await mod.subscribe(A, "paste");
  const p = await mod.browse({ page: "latest" });
  assert.equal(p.title, "Latest episodes");
  assert.equal(p.sections[0].tracks.length, 2);
  await assert.rejects(mod.browse({ page: "nope" }), (e) => e.code === "unavailable");
});
