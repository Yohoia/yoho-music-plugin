import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { loadPlugin } from "./helpers.mjs";

const feedXml = readFileSync(new URL("./fixtures/feed-basic.xml", import.meta.url), "utf8");
const FEED = "https://example.com/feed";
const routes = { [FEED]: { body: feedXml } };

async function subscribed() {
  const ctx = await loadPlugin({ routes });
  const { feedId } = await ctx.mod.subscribe(FEED, "paste");
  const page = await ctx.mod.show({ id: feedId, offset: 0 });
  return { ...ctx, feedId, tracks: page.episodes };
}

test("stream returns enclosure url, type and size", async () => {
  const { mod, tracks } = await subscribed();
  const s = await mod.stream({ id: tracks[0].id, quality: "high" });
  assert.deepEqual(s, { url: "https://cdn.example.com/ep3.mp3", type: "mp3", size: 12345678 });
});

test("stream refetches feed by feedUrl when cache is empty", async () => {
  const { mod, tracks, storage, calls } = await subscribed();
  for (const k of Object.keys(storage)) if (k.startsWith("feed:")) delete storage[k];
  const before = calls.length;
  const s = await mod.stream({ id: tracks[1].id });
  assert.equal(s.url, "https://cdn.example.com/ep2.mp3");
  assert.equal(calls.length, before + 1);
});

test("stream plays a liked episode of a feed no longer subscribed or cached", async () => {
  const { mod, tracks, storage, feedId } = await subscribed();
  await mod.likeEpisode({ id: tracks[2].id, on: true });
  mod.unsubscribe(feedId);
  for (const k of Object.keys(storage)) if (k.startsWith("feed:")) delete storage[k];
  delete storage.seen;
  const s = await mod.stream({ id: tracks[2].id });
  assert.equal(s.url, "https://cdn.example.com/ep1.mp3");
});

test("stream throws unavailable for an unknown episode", async () => {
  const { mod } = await loadPlugin({ routes });
  await assert.rejects(mod.stream({ id: "nope:nope" }), (e) => e.code === "unavailable");
});

test("likeEpisode and isLiked round-trip", async () => {
  const { mod, tracks } = await subscribed();
  await mod.likeEpisode({ id: tracks[0].id, on: true });
  assert.deepEqual(await mod.isLiked({ ids: [tracks[0].id, tracks[1].id] }), { [tracks[0].id]: true, [tracks[1].id]: false });
  await mod.likeEpisode({ id: tracks[0].id, on: false });
  assert.deepEqual(await mod.isLiked({ ids: [tracks[0].id] }), { [tracks[0].id]: false });
});

test("liked pages newest first without enclosures", async () => {
  const { mod, tracks } = await subscribed();
  let now = 1000;
  mod._setNow(() => now++);
  await mod.likeEpisode({ id: tracks[0].id, on: true });
  await mod.likeEpisode({ id: tracks[1].id, on: true });
  const page = await mod.liked({ offset: 0 });
  assert.deepEqual(page.tracks.map((t) => t.id), [tracks[1].id, tracks[0].id]);
  assert.equal(page.more, false);
  assert.ok(page.tracks.every((t) => t.enclosure === undefined));
});

test("played dedupes, caps at 50 and recent returns newest first", async () => {
  const { mod, tracks } = await subscribed();
  await mod.played({ id: tracks[0].id });
  await mod.played({ id: tracks[1].id });
  await mod.played({ id: tracks[0].id });
  const r = await mod.recent();
  assert.deepEqual(r.map((t) => t.id), [tracks[0].id, tracks[1].id]);
  for (let i = 0; i < 60; i++) {
    await mod.played({ id: tracks[i % 3].id });
  }
  assert.ok((await mod.recent()).length <= 50);
});
