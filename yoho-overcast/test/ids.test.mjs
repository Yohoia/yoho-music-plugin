import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { makeHost } from "./helpers.mjs";

globalThis.host = makeHost();
const { parseOpml, normalizeFeedUrl, feedIdOf } = await import("../index.js");
const md5 = (s) => createHash("md5").update(s).digest("hex");
const opml = readFileSync(new URL("./fixtures/overcast.opml", import.meta.url), "utf8");

test("parseOpml returns 4 feeds with decoded urls", () => {
  const feeds = parseOpml(opml);
  assert.deepEqual(feeds, [
    { url: "https://feeds.example.com/alpha?a=1&b=2", title: "Alpha Show" },
    { url: "http://beta.example.com/rss/", title: "Beta & Co" },
    { url: "https://www.gamma.example.com/feed", title: "Gamma" },
    { url: "https://delta.example.com/feed.xml", title: "Delta Title Only" },
  ]);
});

test("normalizeFeedUrl treats http/https/www/trailing slash/utm as one", () => {
  const variants = [
    "https://example.com/feed",
    "http://example.com/feed",
    "https://www.example.com/feed/",
    "HTTPS://EXAMPLE.com/feed?utm_source=x&utm_medium=y",
    "https://example.com/feed/?utm_campaign=z",
  ];
  const set = new Set(variants.map(normalizeFeedUrl));
  assert.equal(set.size, 1);
  assert.equal([...set][0], "https://example.com/feed");
});

test("normalizeFeedUrl keeps path case and sorts non-utm query", () => {
  assert.equal(normalizeFeedUrl("https://a.com/Feed/X?z=1&a=2&utm_term=t"), "https://a.com/Feed/X?a=2&z=1");
  assert.throws(() => normalizeFeedUrl("ftp://a.com/x"), TypeError);
  assert.throws(() => normalizeFeedUrl("not a url"), TypeError);
});

test("feedIdOf is 32 hex chars and stable", () => {
  const a = feedIdOf("https://www.example.com/feed/", md5);
  const b = feedIdOf("http://example.com/feed", md5);
  assert.match(a, /^[0-9a-f]{32}$/);
  assert.equal(a, b);
});
