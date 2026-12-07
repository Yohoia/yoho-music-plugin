import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { loadPlugin } from "./helpers.mjs";

const fx = (n) => readFileSync(new URL(`./fixtures/${n}`, import.meta.url), "utf8");
const EXPORT = "https://overcast.fm/account/export_opml/extended";
const ACCOUNT = "https://overcast.fm/account";
const COOKIE = "o=SESSIONSECRET";
const feedRoutes = {
  "https://feeds.example.com/alpha": { body: fx("feed-basic.xml") },
  "http://beta.example.com/rss/": { body: fx("feed-no-itunes.xml") },
  "https://www.gamma.example.com/feed": { body: fx("feed-media.xml") },
  "https://delta.example.com/feed.xml": { body: fx("feed-basic.xml") },
};
const accountPage = (url, init) => (init.headers.Cookie === COOKIE ? { body: "<html><body><input name='email' value='ya@example.com'><a href='/logout'>Log out</a></body></html>" } : { status: 302, headers: { Location: "https://overcast.fm/login" } });

function withOvercast(exportResponse, extra = {}) {
  // the export route first: routes match by prefix
  return loadPlugin({ routes: { [EXPORT]: exportResponse, [ACCOUNT]: accountPage, ...feedRoutes, ...extra } });
}

test("signIn stores the cookie, names the account by its email and imports the OPML", async () => {
  const ctx = await withOvercast((url, init) => (init.headers.Cookie === COOKIE ? { body: fx("overcast.opml") } : { status: 302, headers: { Location: "https://overcast.fm/login?then=account" } }));
  let args;
  const prompts = [];
  ctx.host.signInPrompt = (o) => prompts.push(o);
  ctx.host.webSignIn = async (o) => {
    args = o;
    return { cookie: COOKIE };
  };
  const me = await ctx.mod.signIn();
  assert.deepEqual(args, { url: "https://overcast.fm/login", cookiesOf: "https://overcast.fm/", until: ["o"] });
  assert.equal(me.id, "overcast");
  assert.equal(me.name, "ya@example.com");
  assert.equal(me.page, "overcast");
  assert.equal(ctx.storage.overcast.cookie, COOKIE);
  assert.equal(ctx.storage.overcast.email, "ya@example.com");
  assert.ok(ctx.storage.overcast.importedAt);
  assert.equal(Object.keys(ctx.storage.subs).length, 4);
  assert.ok(Object.values(ctx.storage.subs).every((s) => s.source === "overcast"));
  assert.ok(prompts.length >= 2, "the sign-in window says what is going on");
  assert.match(prompts[0].text, /Overcast/);
  assert.match(prompts[1].text, /Signed in/);
  assert.equal(ctx.mod.account().name, "ya@example.com");
});

test("the account is named Overcast when the account page shows no email", async () => {
  const ctx = await withOvercast({ body: "<opml/>" }, { [ACCOUNT]: { status: 500 } });
  ctx.host.webSignIn = async () => ({ cookie: COOKIE });
  const me = await ctx.mod.signIn();
  assert.equal(me.name, "Overcast");
});

test("importFromOvercast records subscriptions without fetching every feed", async () => {
  const ctx = await withOvercast({ body: fx("overcast.opml") });
  ctx.storage.overcast = { cookie: COOKIE, email: "ya@example.com", importedAt: 1 };
  const r = await ctx.mod.importFromOvercast();
  assert.equal(ctx.calls.length, 1, "only the OPML export is fetched during import");
  assert.deepEqual(r.added.map((s) => s.name).sort(), ["Alpha Show", "Beta & Co", "Delta Title Only", "Gamma"]);
  assert.ok(r.added.every((s) => s.subscribed === true));
  const page = await ctx.mod.show({ id: r.added[0].id, offset: 0 });
  assert.equal(page.show.name, "The Example Show & Friends");
  assert.equal(ctx.calls.length, 2, "the feed is fetched when the show is opened");
});

test("importFromOvercast skips tombstoned and already-subscribed feeds", async () => {
  const ctx = await withOvercast({ body: fx("overcast.opml") });
  ctx.storage.overcast = { cookie: COOKIE, importedAt: 1 };
  await ctx.mod.subscribe("https://delta.example.com/feed.xml", "paste");
  const { feedId } = await ctx.mod.subscribe("https://feeds.example.com/alpha?a=1&b=2", "paste");
  ctx.mod.unsubscribe(feedId);
  const r = await ctx.mod.importFromOvercast();
  assert.equal(r.total, 4);
  assert.deepEqual(r.added.map((s) => s.name).sort(), ["Beta & Co", "Gamma"]);
  assert.equal(r.skipped, 0);
  assert.equal(ctx.storage.subs[feedId], undefined, "tombstoned feed stays out");
});

test("importFromOvercast skips an outline whose address is not a feed url and counts it", async () => {
  const broken = fx("overcast.opml").replace('xmlUrl="https://www.gamma.example.com/feed"', 'xmlUrl="not a url"');
  const ctx = await withOvercast({ body: broken });
  ctx.storage.overcast = { cookie: COOKIE, importedAt: 1 };
  const r = await ctx.mod.importFromOvercast();
  assert.equal(r.added.length, 3);
  assert.equal(r.skipped, 1);
});

test("importFromOvercast throws signIn on login redirect and forgets the cookie", async () => {
  const ctx = await withOvercast({ status: 302, headers: { Location: "https://overcast.fm/login?then=account" } });
  ctx.storage.overcast = { cookie: COOKIE, importedAt: 1 };
  await assert.rejects(ctx.mod.importFromOvercast(), (e) => e.code === "signIn" && !String(e.message).includes("SESSIONSECRET"));
  assert.equal(ctx.storage.overcast, undefined);
  assert.equal(ctx.mod.account(), null);
});

test("importFromOvercast throws signIn on html body", async () => {
  const ctx = await withOvercast({ body: "<!doctype html><html><body>Log in</body></html>" });
  ctx.storage.overcast = { cookie: COOKIE, importedAt: 1 };
  await assert.rejects(ctx.mod.importFromOvercast(), (e) => e.code === "signIn" && !String(e.message).includes("SESSIONSECRET"));
});

test("importFromOvercast without a cookie throws signIn, as does the page", async () => {
  const ctx = await withOvercast({ body: fx("overcast.opml") });
  await assert.rejects(ctx.mod.importFromOvercast(), (e) => e.code === "signIn");
  await assert.rejects(ctx.mod.browse({ page: "overcast" }), (e) => e.code === "signIn");
});

test("signOut keeps subscriptions", async () => {
  const ctx = await withOvercast({ body: fx("overcast.opml") });
  ctx.storage.overcast = { cookie: COOKIE, importedAt: 1 };
  await ctx.mod.importFromOvercast();
  ctx.mod.signOut();
  assert.equal(ctx.mod.account(), null);
  assert.equal(Object.keys(ctx.storage.subs).length, 4);
});

test("signIn survives an import failure and keeps the session", async () => {
  const ctx = await withOvercast(() => Promise.reject(new Error("net")));
  ctx.host.webSignIn = async () => ({ cookie: COOKIE });
  const me = await ctx.mod.signIn();
  assert.ok(me);
  assert.equal(ctx.storage.overcast.cookie, COOKIE);
});

test("the Overcast page shows the account, the subscription count and syncs on Sync now", async () => {
  const ctx = await withOvercast({ body: fx("overcast.opml") });
  ctx.storage.overcast = { cookie: COOKIE, email: "ya@example.com", importedAt: 5000 };
  const page = await ctx.mod.browse({ page: "overcast" });
  assert.equal(page.title, "ya@example.com");
  assert.match(page.description, /0 /);
  const sync = page.sections.at(-1);
  assert.equal(sync.links[0].title, "Sync now");
  assert.equal(sync.links[0].page, "overcast:sync");
  const synced = await ctx.mod.browse({ page: "overcast:sync" });
  assert.equal(synced.title, "Sync now");
  assert.equal(synced.sections[0].shows.length, 4);
  assert.match(synced.subtitle, /4/);
  const again = await ctx.mod.browse({ page: "overcast:sync" });
  assert.equal(again.sections[0].shows.length, 0);
  assert.ok(again.sections[0].empty);
});

test("a session without an email picks it up on the next sync", async () => {
  const ctx = await withOvercast({ body: "<opml/>" });
  ctx.storage.overcast = { cookie: COOKIE, importedAt: 1 };
  assert.equal(ctx.mod.account().name, "Overcast");
  await ctx.mod.importFromOvercast();
  assert.equal(ctx.mod.account().name, "ya@example.com");
});
