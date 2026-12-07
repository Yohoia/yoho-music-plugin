import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { loadPlugin } from "./helpers.mjs";

const feedXml = readFileSync(new URL("./fixtures/feed-basic.xml", import.meta.url), "utf8");
const plainXml = readFileSync(new URL("./fixtures/feed-no-itunes.xml", import.meta.url), "utf8");
const FEED = "https://example.com/feed";
const PLAIN = "https://plain.example.com/rss";

// A feed with `n` episodes, for paging.
function bigFeed(n) {
  const items = Array.from({ length: n }, (_, i) => `<item><title>E${i}</title><guid>g${i}</guid><enclosure url="https://big.example.com/${i}.mp3" type="audio/mpeg"/></item>`).join("");
  return `<rss><channel><title>Big</title>${items}</channel></rss>`;
}
const BIG = "https://big.example.com/rss";
const routes = { [FEED]: { body: feedXml }, "http://www.example.com/feed/": { body: feedXml }, [PLAIN]: { body: plainXml }, [BIG]: { body: bigFeed(120) } };

test("subscribe adds sub and clears tombstone", async () => {
  const { mod, storage, host } = await loadPlugin({ routes });
  const { feedId, show } = await mod.subscribe("http://www.example.com/feed/", "paste");
  assert.equal(show.name, "The Example Show & Friends");
  assert.equal(storage.subs[feedId].url, "http://www.example.com/feed/", "the address as given is what gets fetched");
  assert.equal(feedId, mod.feedIdOf(FEED, host.crypto.md5));
  assert.equal(storage.subs[feedId].source, "paste");
  assert.equal(storage.subs[feedId].title, show.name);
  mod.unsubscribe(feedId);
  assert.ok(storage.unsubscribed[feedId]);
  assert.equal(storage.subs[feedId], undefined);
  await mod.subscribe(FEED, "search");
  assert.equal(storage.unsubscribed[feedId], undefined);
});

test("shows sorts by name and marks subscribed", async () => {
  const { mod } = await loadPlugin({ routes });
  await mod.subscribe(PLAIN, "paste");
  await mod.subscribe(FEED, "paste");
  const shows = mod.shows();
  assert.deepEqual(shows.map((s) => s.name), ["Plain Feed", "The Example Show & Friends"]);
  assert.ok(shows.every((s) => s.subscribed === true));
  assert.ok(shows.every((s) => s.feedUrl === undefined), "feedUrl stays internal");
});

test("show pages 50 at a time with more flag", async () => {
  const { mod } = await loadPlugin({ routes });
  const { feedId } = await mod.subscribe(BIG, "paste");
  const p1 = await mod.show({ id: feedId, offset: 0 });
  assert.equal(p1.episodes.length, 50);
  assert.equal(p1.more, true);
  assert.equal(p1.show.episodeCount, 120);
  const p3 = await mod.show({ id: feedId, offset: 100 });
  assert.equal(p3.episodes.length, 20);
  assert.equal(p3.more, false);
  assert.equal(p3.episodes[0].name, "E100");
});

test("show throws unavailable for unknown id", async () => {
  const { mod } = await loadPlugin({ routes });
  await assert.rejects(mod.show({ id: "nope", offset: 0 }), (e) => e.code === "unavailable");
});

test("show works for a seen-but-unsubscribed feed", async () => {
  const { mod, host } = await loadPlugin({ routes });
  const feedId = mod.feedIdOf(PLAIN, host.crypto.md5);
  mod.rememberSeen(feedId, PLAIN);
  const page = await mod.show({ id: feedId, offset: 0 });
  assert.equal(page.show.subscribed, false);
  assert.equal(page.episodes.length, 2);
});

test("tracks returned by show carry no enclosure", async () => {
  const { mod } = await loadPlugin({ routes });
  const { feedId } = await mod.subscribe(FEED, "paste");
  const page = await mod.show({ id: feedId, offset: 0 });
  assert.ok(page.episodes.every((t) => t.enclosure === undefined));
  assert.equal(page.episodes[0].showId, feedId);
});

test("subscribeShow toggles and seen table caps at 200", async () => {
  const { mod, storage, host } = await loadPlugin({ routes });
  const feedId = mod.feedIdOf(FEED, host.crypto.md5);
  mod.rememberSeen(feedId, FEED);
  await mod.subscribeShow({ id: feedId, on: true });
  assert.ok(storage.subs[feedId]);
  await mod.subscribeShow({ id: feedId, on: false });
  assert.equal(storage.subs[feedId], undefined);
  for (let i = 0; i < 250; i++) mod.rememberSeen(`id${i}`, `https://s.example.com/${i}`);
  assert.equal(Object.keys(storage.seen).length, 200);
  assert.equal(mod.feedUrlOf("id0"), null);
  assert.equal(mod.feedUrlOf("id249"), "https://s.example.com/249");
});
