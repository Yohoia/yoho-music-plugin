import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { loadPlugin } from "./helpers.mjs";

const fx = (n) => readFileSync(new URL(`./fixtures/${n}`, import.meta.url), "utf8");
const feedXml = fx("feed-basic.xml");

function feedOf(title, items) {
  const body = items.map(([t, d]) => `<item><title>${t}</title><guid>${t}</guid><pubDate>${d}</pubDate><enclosure url="https://x/${t}.mp3" type="audio/mpeg"/></item>`).join("");
  return `<rss><channel><title>${title}</title><itunes:image href="https://img/${title}.jpg"/>${body}</channel></rss>`;
}

test("six stale feeds refreshed concurrently all keep their new cache", async () => {
  const urls = Array.from({ length: 6 }, (_, i) => `https://f${i}.example.com/rss`);
  const routes = Object.fromEntries(urls.map((u, i) => [u, () => new Promise((r) => setTimeout(() => r({ body: feedOf(`F${i}`, [[`e${i}`, "Mon, 02 Nov 2026 00:00:00 GMT"]]) }), 5 + i))]));
  const { mod } = await loadPlugin({ routes });
  let now = 1_000_000;
  mod._setNow(() => now);
  for (const u of urls) await mod.subscribe(u, "paste");
  now += 31 * 60 * 1000;
  await mod.latestEpisodes();
  for (const u of urls) {
    const r = await mod.loadFeed(u);
    assert.equal(r.fromCache, true, `${u} should be fresh after the concurrent refresh`);
  }
});

test("feed cache lives under one storage key per feed and unsubscribe removes it", async () => {
  const { mod, storage, host } = await loadPlugin({ routes: { "https://example.com/feed": { body: feedXml } } });
  const { feedId } = await mod.subscribe("https://example.com/feed", "paste");
  assert.ok(storage[`feed:${feedId}`], "per-feed key");
  assert.equal(storage.feedCache, undefined, "no monolithic cache");
  mod.unsubscribe(feedId);
  assert.equal(storage[`feed:${feedId}`], undefined);
});

test("shows() reads subscription metadata without touching the feed cache", async () => {
  const { mod, host } = await loadPlugin({ routes: { "https://example.com/feed": { body: feedXml } } });
  await mod.subscribe("https://example.com/feed", "paste");
  let gets = 0;
  const orig = host.storage.get;
  host.storage.get = (k) => { gets++; return orig(k); };
  const shows = mod.shows();
  assert.equal(shows[0].imageUrl, "https://example.com/cover.jpg");
  assert.equal(shows[0].publisher, "Example Host");
  assert.equal(gets, 1, "one read for subs, none per feed");
});

test("a lazily imported subscription picks up title and cover once its feed loads", async () => {
  const { mod, storage } = await loadPlugin({ routes: { "https://example.com/feed": { body: feedXml } } });
  const { feedId } = await mod.subscribe("https://example.com/feed", "overcast", { title: "From OPML" });
  assert.equal(mod.shows()[0].name, "From OPML");
  await mod.loadFeed("https://example.com/feed");
  assert.equal(storage.subs[feedId].title, "The Example Show & Friends");
  assert.equal(storage.subs[feedId].imageUrl, "https://example.com/cover.jpg");
});

test("feeds follow redirects; only the Overcast export is fetched manually", async () => {
  const { mod, calls, storage } = await loadPlugin({ routes: { "https://example.com/feed": { body: feedXml }, "https://overcast.fm/account/export_opml/extended": { body: "<opml/>" } } });
  await mod.loadFeed("https://example.com/feed");
  assert.equal(calls[0].init.redirect, "follow");
  storage.overcast = { cookie: "o=x", importedAt: 1 };
  await mod.importFromOvercast();
  assert.equal(calls[1].init.redirect, "manual");
});

test("fetchText aborts the request when it times out", async () => {
  const { mod, calls } = await loadPlugin({ routes: { "https://slow.example.com/": () => new Promise(() => {}) } });
  await assert.rejects(mod.fetchText("https://slow.example.com/", { timeoutMs: 30 }), /timeout/);
  assert.ok(calls[0].init.signal, "an AbortSignal is passed");
  assert.equal(calls[0].init.signal.aborted, true);
});

test("latest episodes takes the newest 20 even when a feed lists oldest first", async () => {
  const items = Array.from({ length: 30 }, (_, i) => [`e${i}`, new Date(Date.UTC(2026, 0, 1 + i)).toUTCString()]); // oldest first
  const { mod } = await loadPlugin({ routes: { "https://asc.example.com/rss": { body: feedOf("Asc", items) } } });
  await mod.subscribe("https://asc.example.com/rss", "paste");
  const latest = await mod.latestEpisodes();
  assert.equal(latest.length, 20);
  assert.equal(latest[0].name, "e29");
  assert.equal(latest[19].name, "e10");
});

test("iTunes failures surface a translated message", async () => {
  const { mod, host } = await loadPlugin({ routes: { "https://itunes.apple.com/search": { status: 500 } } });
  host.t = (s) => `zh:${s}`;
  await assert.rejects(mod.search({ query: "x", kind: "shows", offset: 0 }), /^Error: zh:/);
});

test("a 304 does not rewrite storage; the check time is kept in memory", async () => {
  let hits = 0;
  const { mod, host } = await loadPlugin({ routes: { "https://example.com/feed": () => (++hits === 1 ? { body: feedXml, headers: { ETag: '"v1"' } } : { status: 304 }) } });
  let now = 1_000_000;
  mod._setNow(() => now);
  await mod.loadFeed("https://example.com/feed");
  now += 31 * 60 * 1000;
  let sets = 0;
  const orig = host.storage.set;
  host.storage.set = (k, v) => { sets++; return orig(k, v); };
  const r = await mod.loadFeed("https://example.com/feed");
  assert.equal(r.fromCache, true);
  assert.equal(sets, 0);
  const again = await mod.loadFeed("https://example.com/feed");
  assert.equal(hits, 2, "still fresh in memory, no third request");
  assert.equal(again.fromCache, true);
});

test("the cache keeps at most 60 episodes with short descriptions, and show() reaches older ones from the full feed", async () => {
  const items = Array.from({ length: 130 }, (_, i) => `<item><title>E${i}</title><guid>g${i}</guid><description>${"d".repeat(900)}</description><enclosure url="https://big/${i}.mp3" type="audio/mpeg"/></item>`).join("");
  const xml = `<rss><channel><title>Big</title>${items}</channel></rss>`;
  const { mod, storage, calls } = await loadPlugin({ routes: { "https://big.example.com/rss": { body: xml } } });
  const { feedId } = await mod.subscribe("https://big.example.com/rss", "paste");
  const entry = storage[`feed:${feedId}`];
  assert.equal(entry.episodes.length, 60);
  assert.ok(entry.episodes[0].description.length <= 500);
  assert.equal(entry.show.episodeCount, 130);
  const p1 = await mod.show({ id: feedId, offset: 0 });
  assert.equal(p1.more, true);
  const p2 = await mod.show({ id: feedId, offset: 50 });
  assert.equal(p2.episodes.length, 50);
  assert.equal(p2.episodes[0].name, "E50");
  assert.equal(p2.more, true);
  const p3 = await mod.show({ id: feedId, offset: 100 });
  assert.equal(p3.episodes.length, 30);
  assert.equal(p3.more, false);
  assert.ok(calls.length >= 2, "older pages come from a full fetch");
  assert.equal(storage[`feed:${feedId}`].episodes.length, 60, "the cache stays capped");
});
