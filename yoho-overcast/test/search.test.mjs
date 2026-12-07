import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { loadPlugin } from "./helpers.mjs";

const fx = (n) => readFileSync(new URL(`./fixtures/${n}`, import.meta.url), "utf8");
const FEED = "https://example.com/feed";
const routes = {
  "https://itunes.apple.com/search": { body: fx("itunes-search.json") },
  "https://itunes.apple.com/lookup": { body: fx("itunes-lookup.json") },
  [FEED]: { body: fx("feed-basic.xml") },
  "https://beta.example.com/rss": { body: fx("feed-no-itunes.xml") },
  "https://down.example.com/": () => new Promise(() => {}),
};

test("classifyQuery recognises apple, overcast and raw feed urls", async () => {
  const { mod } = await loadPlugin();
  assert.deepEqual(mod.classifyQuery("https://podcasts.apple.com/us/podcast/some-show/id1234567?i=99"), { kind: "apple", id: "1234567" });
  assert.deepEqual(mod.classifyQuery("https://overcast.fm/itunes1234567/some-show"), { kind: "apple", id: "1234567" });
  assert.deepEqual(mod.classifyQuery("  https://x.example.com/rss.xml "), { kind: "feed", url: "https://x.example.com/rss.xml" });
  assert.deepEqual(mod.classifyQuery("lex fridman"), { kind: "text" });
  assert.deepEqual(mod.classifyQuery("ftp://x"), { kind: "text" });
});

test("itunesCountry follows the app language", async () => {
  const { mod } = await loadPlugin();
  assert.equal(mod.itunesCountry("zh-CN"), "cn");
  assert.equal(mod.itunesCountry("en"), "us");
});

test("search shows calls iTunes with country from language and maps results", async () => {
  const { mod, calls } = await loadPlugin({ routes, language: "zh-CN" });
  const r = await mod.search({ query: "alpha", kind: "shows", offset: 0 });
  const u = new URL(calls[0].url);
  assert.equal(u.searchParams.get("media"), "podcast");
  assert.equal(u.searchParams.get("country"), "cn");
  assert.equal(u.searchParams.get("term"), "alpha");
  assert.equal(u.searchParams.get("limit"), "25");
  assert.equal(r.shows.length, 2, "results without feedUrl are dropped");
  assert.equal(r.shows[0].name, "Alpha Show");
  assert.equal(r.shows[0].publisher, "Alpha Host");
  assert.equal(r.shows[0].imageUrl, "https://img.example.com/alpha600.jpg");
  assert.equal(r.shows[0].episodeCount, 120);
  assert.equal(r.shows[0].subscribed, false);
  assert.equal(r.shows[0].id, mod.feedIdOf("https://feeds.example.com/alpha", globalThis.host.crypto.md5));
  assert.equal(mod.feedUrlOf(r.shows[0].id), "https://feeds.example.com/alpha", "remembered as seen");
  assert.equal(r.more, false);
});

test("search shows marks subscribed ones and pages with offset", async () => {
  const { mod, calls } = await loadPlugin({ routes });
  await mod.subscribe("https://beta.example.com/rss", "paste").catch(() => {});
  const r = await mod.search({ query: "x", kind: "shows", offset: 25 });
  assert.equal(new URL(calls.at(-1).url).searchParams.get("offset"), "25");
  assert.equal(r.shows.find((s) => s.name === "Beta & Co").subscribed, true);
});

test("search with apple url looks up by id", async () => {
  const { mod, calls } = await loadPlugin({ routes });
  const r = await mod.search({ query: "https://podcasts.apple.com/us/podcast/x/id555", kind: "shows", offset: 0 });
  assert.equal(new URL(calls[0].url).searchParams.get("id"), "555");
  assert.equal(r.shows.length, 1);
  assert.equal(r.shows[0].name, "Looked Up");
  assert.equal(mod.feedUrlOf(r.shows[0].id), FEED);
});

test("search with feed url loads the feed and remembers it as seen", async () => {
  const { mod } = await loadPlugin({ routes });
  const r = await mod.search({ query: FEED, kind: "shows", offset: 0 });
  assert.equal(r.shows.length, 1);
  assert.equal(r.shows[0].name, "The Example Show & Friends");
  assert.equal(mod.feedUrlOf(r.shows[0].id), FEED);
  const t = await mod.search({ query: FEED, kind: "tracks", offset: 0 });
  assert.equal(t.tracks.length, 3, "a feed url under tracks lists its episodes");
});

test("search with unreachable url returns empty, no throw", async () => {
  const { mod } = await loadPlugin({ routes });
  mod._setFetchTimeout(50);
  const r = await mod.search({ query: "https://down.example.com/rss", kind: "shows", offset: 0 });
  assert.deepEqual(r, { shows: [], more: false });
});

test("search tracks matches cached episodes by title", async () => {
  const { mod } = await loadPlugin({ routes });
  await mod.subscribe(FEED, "paste");
  const r = await mod.search({ query: "episode 2", kind: "tracks", offset: 0 });
  assert.equal(r.tracks.length, 1);
  assert.equal(r.tracks[0].name, "Episode 2");
  assert.equal(r.tracks[0].enclosure, undefined);
  const none = await mod.search({ query: "zzz", kind: "albums", offset: 0 });
  assert.deepEqual(none, { albums: [], more: false });
});

test("suggest matches subscription titles", async () => {
  const { mod } = await loadPlugin({ routes });
  await mod.subscribe(FEED, "paste");
  assert.deepEqual(await mod.suggest({ query: "the ex" }), ["The Example Show & Friends"]);
  assert.deepEqual(await mod.suggest({ query: "nope" }), []);
});
