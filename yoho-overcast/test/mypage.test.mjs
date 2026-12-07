import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { loadPlugin } from "./helpers.mjs";

const fx = (n) => readFileSync(new URL(`./fixtures/${n}`, import.meta.url), "utf8");
const A = "https://a.example.com/rss";
const B = "https://b.example.com/rss";
function feed(title, n) {
  const items = Array.from({ length: n }, (_, i) => `<item><title>${title} ${i}</title><guid>${title}-${i}</guid><enclosure url="https://x/${title}${i}.mp3" type="audio/mpeg"/></item>`).join("");
  return `<rss><channel><title>${title}</title>${items}</channel></rss>`;
}
const routes = { [A]: { body: feed("A", 12) }, [B]: { body: feed("B", 3) }, "https://example.com/feed": { body: fx("feed-basic.xml") } };

async function signedIn() {
  const ctx = await loadPlugin({ routes });
  ctx.storage.overcast = { cookie: "o=x", email: "ya@example.com", importedAt: 5000 };
  return ctx;
}

test("my page header shows the email, the subscription count and the last sync", async () => {
  const ctx = await signedIn();
  await ctx.mod.subscribe(A, "overcast");
  const page = await ctx.mod.browse({ page: "overcast" });
  assert.equal(page.title, "ya@example.com");
  assert.match(page.description, /1 /);
  assert.match(page.description, /Last synced/);
});

test("my page has five sections in order, each with empty copy when there is nothing", async () => {
  const ctx = await signedIn();
  const page = await ctx.mod.browse({ page: "overcast" });
  assert.deepEqual(page.sections.map((s) => s.title), ["Continue listening", "Liked episodes", "Shows you listen to most", "Recently added", "Overcast"]);
  for (const s of page.sections.slice(0, 4)) assert.ok(s.empty, `${s.title} needs empty copy`);
  assert.equal(page.sections[4].links[0].title, "Sync now");
  assert.equal(page.sections[4].links[0].page, "overcast:sync");
  assert.match(page.sections[4].links[0].subtitle, /Last synced/);
});

test("continue listening and liked episodes show the newest ten with a page for all", async () => {
  const ctx = await signedIn();
  const { feedId } = await ctx.mod.subscribe(A, "overcast");
  const { episodes } = await ctx.mod.show({ id: feedId, offset: 0 });
  let now = 1000;
  ctx.mod._setNow(() => now++);
  for (const e of episodes) await ctx.mod.played({ id: e.id });
  for (const e of episodes.slice(0, 11)) await ctx.mod.likeEpisode({ id: e.id, on: true });
  const page = await ctx.mod.browse({ page: "overcast" });
  const [cont, liked] = page.sections;
  assert.equal(cont.tracks.length, 10);
  assert.equal(cont.tracks[0].name, "A 11", "newest play first");
  assert.equal(cont.morePage, "history");
  assert.equal(liked.tracks.length, 10);
  assert.equal(liked.tracks[0].name, "A 10", "newest like first");
  assert.equal(liked.morePage, "liked");
  const all = await ctx.mod.browse({ page: "liked" });
  assert.equal(all.sections[0].tracks.length, 11);
});

test("shows you listen to most ranks shows by plays in the recent list", async () => {
  const ctx = await signedIn();
  const a = await ctx.mod.subscribe(A, "overcast");
  const b = await ctx.mod.subscribe(B, "overcast");
  const ea = (await ctx.mod.show({ id: a.feedId, offset: 0 })).episodes;
  const eb = (await ctx.mod.show({ id: b.feedId, offset: 0 })).episodes;
  await ctx.mod.played({ id: ea[0].id });
  await ctx.mod.played({ id: eb[0].id });
  await ctx.mod.played({ id: eb[1].id });
  await ctx.mod.played({ id: eb[2].id });
  const page = await ctx.mod.browse({ page: "overcast" });
  assert.deepEqual(page.sections[2].shows.map((s) => s.name), ["B", "A"]);
  assert.ok(page.sections[2].shows.every((s) => s.subscribed));
});

test("recently added lists subscriptions newest first, ten at most", async () => {
  const ctx = await signedIn();
  let now = 1000;
  ctx.mod._setNow(() => now++);
  await ctx.mod.subscribe(A, "overcast");
  await ctx.mod.subscribe(B, "overcast");
  await ctx.mod.subscribe("https://example.com/feed", "paste");
  const page = await ctx.mod.browse({ page: "overcast" });
  assert.deepEqual(page.sections[3].shows.map((s) => s.name), ["The Example Show & Friends", "B", "A"]);
});
