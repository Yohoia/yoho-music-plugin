import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { makeHost } from "./helpers.mjs";

globalThis.host = makeHost();
const { decodeEntities, stripHtml, xmlAttr, parseDuration, parseDate, parseFeed, audioType } = await import("../index.js");

const md5 = (s) => createHash("md5").update(s).digest("hex");
const fixture = (name) => readFileSync(new URL(`./fixtures/${name}`, import.meta.url), "utf8");

test("decodeEntities handles named, decimal and hex", () => {
  assert.equal(decodeEntities("a &amp; b &lt;c&gt; &quot;d&quot; &#39;e&#39; &#8217; &#x26;"), "a & b <c> \"d\" 'e' ’ &");
});

test("stripHtml removes tags and collapses whitespace", () => {
  assert.equal(stripHtml("<p>A <b>bold</b>\n\n  line</p>&amp;"), "A bold line &");
  assert.equal(stripHtml("<p>A show about <b>examples</b>.</p>"), "A show about examples.");
});

test("xmlAttr reads single and double quoted attrs on self-closing tags", () => {
  assert.equal(xmlAttr(`<enclosure url='a.mp3' type="audio/mpeg"/>`, "enclosure", "url"), "a.mp3");
  assert.equal(xmlAttr(`<enclosure url='a.mp3' type="audio/mpeg"/>`, "enclosure", "type"), "audio/mpeg");
  assert.equal(xmlAttr(`<itunes:image href="x.jpg" />`, "itunes:image", "href"), "x.jpg");
  assert.equal(xmlAttr(`<nothing/>`, "enclosure", "url"), null);
});

test("parseDuration accepts 3600, 12:34, 1:02:03", () => {
  assert.equal(parseDuration("3600"), 3600000);
  assert.equal(parseDuration("12:34"), 754000);
  assert.equal(parseDuration("1:02:03"), 3723000);
  assert.equal(parseDuration(""), null);
});

test("parseDate yields YYYY-MM-DD or null", () => {
  assert.equal(parseDate("Fri, 06 Nov 2026 10:00:00 +0000"), "2026-11-06");
  assert.equal(parseDate("garbage"), null);
});

test("parseFeed reads channel title, author, image and 3 episodes from feed-basic", () => {
  const { show, episodes } = parseFeed(fixture("feed-basic.xml"), "https://example.com/feed", "fid", md5);
  assert.equal(show.id, "fid");
  assert.equal(show.name, "The Example Show & Friends");
  assert.equal(show.publisher, "Example Host");
  assert.equal(show.imageUrl, "https://example.com/cover.jpg");
  assert.equal(show.description, "A show about examples.");
  assert.equal(show.episodeCount, 3);
  assert.equal(show.feedUrl, "https://example.com/feed");
  assert.equal(episodes.length, 3);
  const [ep3, ep2, ep1] = episodes;
  assert.equal(ep3.name, "Episode 3: The & One");
  assert.equal(ep3.duration, 3723000);
  assert.equal(ep3.published, "2026-11-06");
  assert.equal(ep3.imageUrl, "https://example.com/ep3.jpg");
  assert.equal(ep3.showId, "fid");
  assert.deepEqual(ep3.artists, [{ id: "fid", name: "The Example Show & Friends" }]);
  assert.deepEqual(ep3.album, { id: "fid", name: "The Example Show & Friends", imageUrl: "https://example.com/cover.jpg" });
  assert.deepEqual(ep3.enclosure, { url: "https://cdn.example.com/ep3.mp3", type: "mp3", length: 12345678 });
  assert.equal(ep3.description, "Third ’ episode & more");
  assert.equal(ep2.imageUrl, "https://example.com/cover.jpg");
  assert.equal(ep2.description, "Second episode");
  assert.equal(ep1.description, "First episode");
  assert.equal(ep1.id, "fid:" + md5("https://cdn.example.com/ep1.mp3"));
  assert.equal(ep3.id, "fid:" + md5("ep-3"));
});

test("parseFeed skips items without enclosure", () => {
  const { show, episodes } = parseFeed(fixture("feed-no-itunes.xml"), "https://plain.example.com/rss", "p", md5);
  assert.equal(episodes.length, 2);
  assert.equal(show.imageUrl, "https://plain.example.com/logo.png");
  assert.equal(show.publisher, "Plain Editor");
  assert.equal(episodes[0].enclosure.type, "mp3");
  assert.equal(episodes[1].enclosure.type, "ogg");
  assert.equal(episodes[0].published, undefined);
});

test("parseFeed tolerates BOM and media:content", () => {
  const { show, episodes } = parseFeed(fixture("feed-media.xml"), "https://media.example.com/rss", "m", md5);
  assert.equal(show.name, "Média Show");
  assert.equal(episodes.length, 1);
  assert.deepEqual(episodes[0].enclosure, { url: "https://media.example.com/m1.m4a", type: "m4a", length: 999 });
  assert.equal(episodes[0].description, "Body with spaces");
});

test("audioType falls back to extension then mp3", () => {
  assert.equal(audioType("audio/mpeg", "x"), "mp3");
  assert.equal(audioType("audio/x-m4a", "x"), "m4a");
  assert.equal(audioType("audio/aac", "x"), "aac");
  assert.equal(audioType("audio/wav", "x"), "wav");
  assert.equal(audioType("", "https://a/b.M4A?x=1"), "m4a");
  assert.equal(audioType("application/octet-stream", "https://a/b.ogg"), "ogg");
  assert.equal(audioType("", "https://a/b"), "mp3");
});

test("episode id is stable across parses", () => {
  const a = parseFeed(fixture("feed-basic.xml"), "u", "f", md5).episodes[0].id;
  const b = parseFeed(fixture("feed-basic.xml"), "u", "f", md5).episodes[0].id;
  assert.equal(a, b);
});

test("decodeEntities leaves out-of-range and surrogate code points alone", () => {
  assert.equal(decodeEntities("&#1114112; &#xD800; &#55296; ok"), "&#1114112; &#xD800; &#55296; ok");
});

test("xmlBlocks scans linearly: an unclosed tag ends the scan without hanging", async () => {
  const { xmlBlocks } = await import("../index.js");
  const big = "<item>a</item>" + "<item>".repeat(20000) + "x".repeat(200000);
  const t0 = Date.now();
  assert.deepEqual(xmlBlocks(big, "item"), ["a"]);
  assert.ok(Date.now() - t0 < 500, "took too long");
});

test("parseFeed drops non-http enclosures and resolves relative ones against the feed", () => {
  const xml = `<rss><channel><title>T</title>
    <item><title>bad</title><enclosure url="file:///etc/passwd" type="audio/mpeg"/></item>
    <item><title>js</title><enclosure url="javascript:alert(1)" type="audio/mpeg"/></item>
    <item><title>rel</title><enclosure url="/audio/one.mp3" type="audio/mpeg"/></item>
  </channel></rss>`;
  const { episodes } = parseFeed(xml, "https://host.example.com/feeds/rss.xml", "f", md5);
  assert.deepEqual(episodes.map((e) => [e.name, e.enclosure.url]), [["rel", "https://host.example.com/audio/one.mp3"]]);
});

test("description truncation never splits a surrogate pair", () => {
  const long = "x".repeat(499) + "😀" + "y".repeat(50);
  const xml = `<rss><channel><title>T</title><item><title>e</title><description>${long}</description><enclosure url="https://a/e.mp3" type="audio/mpeg"/></item></channel></rss>`;
  const { episodes } = parseFeed(xml, "https://a/rss", "f", md5);
  const d = episodes[0].description;
  assert.ok(!/[\uD800-\uDBFF]$/.test(d), "must not end on a high surrogate");
  assert.doesNotThrow(() => new TextEncoder().encode(JSON.stringify(d)));
  assert.ok(d.length <= 501);
});
