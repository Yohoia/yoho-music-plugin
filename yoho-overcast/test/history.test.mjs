import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { loadPlugin } from "./helpers.mjs";

const fx = (n) => readFileSync(new URL(`./fixtures/${n}`, import.meta.url), "utf8");
const FEED = "https://example.com/feed";
/* discover charts: not built (user decision 2026-11-07) */
const chartShows = { feed: { title: "热门节目", results: [
  { id: "111", name: "The Example Show & Friends", artistName: "Example Host", kind: "podcasts", artworkUrl100: "https://img/111/100x100bb.png", url: "https://podcasts.apple.com/cn/podcast/x/id111" },
  { id: "222", name: "No Feed Show", artistName: "Nobody", kind: "podcasts", artworkUrl100: "https://img/222/100x100bb.png", url: "https://podcasts.apple.com/cn/podcast/y/id222" },
] } };
const chartEpisodes = { feed: { title: "热门单集", results: [
  { id: "9001", name: "Episode 2", artistName: "The Example Show & Friends", kind: "podcast-episodes", artworkUrl100: "https://img/e/100x100bb.png", url: "https://podcasts.apple.com/cn/podcast/ep/id111?i=9001" },
  { id: "9002", name: "Missing Episode", artistName: "The Example Show & Friends", kind: "podcast-episodes", artworkUrl100: "https://img/e/100x100bb.png", url: "https://podcasts.apple.com/cn/podcast/ep/id111?i=9002" },
] } };
const lookup = { resultCount: 1, results: [{ collectionId: 111, collectionName: "The Example Show & Friends", artistName: "Example Host", feedUrl: FEED, artworkUrl600: "https://img/111/600x600bb.png", trackCount: 3 }] };
const routes = {
  "https://rss.marketingtools.apple.com/api/v2/cn/podcasts/top/50/podcasts.json": { body: JSON.stringify(chartShows) },
  "https://rss.marketingtools.apple.com/api/v2/cn/podcasts/top/50/podcast-episodes.json": { body: JSON.stringify(chartEpisodes) },
  "https://itunes.apple.com/lookup": { body: JSON.stringify(lookup) },
  [FEED]: { body: fx("feed-basic.xml") },
};

test("history page lists recent plays newest first", async () => {
  const { mod } = await loadPlugin({ routes });
  const { feedId } = await mod.subscribe(FEED, "paste");
  const { episodes } = await mod.show({ id: feedId, offset: 0 });
  await mod.played({ id: episodes[2].id });
  await mod.played({ id: episodes[0].id });
  const page = await mod.browse({ page: "history" });
  assert.equal(page.title, "History");
  assert.deepEqual(page.sections[0].tracks.map((t) => t.name), ["Episode 3: The & One", "Episode 1"]);
  const empty = await loadPlugin({ routes });
  assert.ok((await empty.mod.browse({ page: "history" })).sections[0].empty);
});

