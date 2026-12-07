// Overcast plugin for MyGo Music: the listener's Overcast subscriptions,
// played straight from RSS, plus the Apple Podcasts directory for new shows.
//
// Sections: xml → rss → opml/ids → net/cache → subs → play → search → pages → overcast.
// Only the exported plugin functions touch `host` and `fetch`; everything else
// takes its inputs explicitly so tests can drive it.

const VERSION = "0.1.0";

const store = {
  get(key, fallback) {
    const v = host.storage.get(key);
    return v === undefined || v === null ? fallback : v;
  },
  set(key, value) {
    host.storage.set(key, value);
  },
  remove(key) {
    host.storage.remove(key);
  },
};

// An error with a code the app knows: signIn, setup, unavailable, unsupported.
function fail(code, message) {
  const e = new Error(message);
  e.code = code;
  return e;
}

// ---------------------------------------------------------------- xml
// String scanning, since the sandbox has no DOMParser. Tag names are matched
// as written in the feed, namespace prefix included.

const NAMED_ENTITIES = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };

export function decodeEntities(s) {
  if (!s) return "";
  return String(s).replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, body) => {
    if (body[0] === "#") {
      const code = body[1] === "x" || body[1] === "X" ? parseInt(body.slice(2), 16) : parseInt(body.slice(1), 10);
      const valid = Number.isInteger(code) && code >= 0 && code <= 0x10ffff && !(code >= 0xd800 && code <= 0xdfff);
      return valid ? String.fromCodePoint(code) : m;
    }
    const named = NAMED_ENTITIES[body.toLowerCase()];
    return named === undefined ? m : named;
  });
}

function unwrapCdata(s) {
  return s.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, (_, inner) => inner);
}

export function stripHtml(s) {
  if (!s) return "";
  // Block-level tags become a space so lines don't run together; inline ones vanish.
  const withBreaks = unwrapCdata(String(s))
    .replace(/<\/?(?:p|div|br|li|ul|ol|h[1-6]|blockquote|tr|table)\b[^>]*>/gi, " ")
    .replace(/<[^>]*>/g, "");
  return decodeEntities(withBreaks)
    .replace(/\s+/g, " ")
    .trim();
}

// The first n UTF-16 units of s, never ending on half of a surrogate pair,
// which JSON would carry as a lone surrogate and some readers reject.
function truncate(s, n) {
  if (s.length <= n) return s;
  let cut = n;
  const code = s.charCodeAt(cut - 1);
  if (code >= 0xd800 && code <= 0xdbff) cut--;
  return s.slice(0, cut);
}

function escapeRe(name) {
  return name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

// Inner text of every <tag …>…</tag>, found with indexOf so a feed with an
// unclosed tag costs one pass, not one per opening tag.
export function xmlBlocks(xml, tag) {
  const out = [];
  const open = `<${tag}`;
  const close = `</${tag}`;
  let pos = 0;
  for (;;) {
    const start = xml.indexOf(open, pos);
    if (start < 0) break;
    const after = xml[start + open.length];
    if (after !== ">" && after !== " " && after !== "\n" && after !== "\t" && after !== "/" && after !== "\r") {
      pos = start + open.length;
      continue;
    }
    const gt = xml.indexOf(">", start);
    if (gt < 0) break;
    if (xml[gt - 1] === "/") {
      pos = gt + 1;
      continue;
    }
    const end = xml.indexOf(close, gt + 1);
    if (end < 0) break;
    const endGt = xml.indexOf(">", end);
    if (endGt < 0) break;
    out.push(xml.slice(gt + 1, end));
    pos = endGt + 1;
  }
  return out;
}

// Text of the first <tag>, CDATA unwrapped and entities decoded. null if absent.
export function xmlText(xml, tag) {
  const re = new RegExp(`<${escapeRe(tag)}(?:\\s[^>]*)?>([\\s\\S]*?)</${escapeRe(tag)}\\s*>`);
  const m = re.exec(xml);
  if (!m) return null;
  const inner = m[1];
  const hasCdata = /<!\[CDATA\[/.test(inner);
  const raw = hasCdata ? unwrapCdata(inner) : decodeEntities(inner);
  return raw.trim();
}

// An attribute of the first <tag …>, self-closing or not. null if absent.
export function xmlAttr(xml, tag, attr) {
  const open = new RegExp(`<${escapeRe(tag)}(\\s[^>]*)?/?>`).exec(xml);
  if (!open || !open[1]) return null;
  const m = new RegExp(`(?:^|\\s)${escapeRe(attr)}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`).exec(open[1]);
  if (!m) return null;
  return decodeEntities(m[1] !== undefined ? m[1] : m[2]);
}

// ---------------------------------------------------------------- rss

export function parseDuration(s) {
  if (!s) return null;
  const parts = String(s).trim().split(":").map((p) => Number(p));
  if (parts.some((n) => !Number.isFinite(n))) return null;
  let seconds = 0;
  for (const n of parts) seconds = seconds * 60 + n;
  return Math.round(seconds * 1000);
}

export function parseDate(s) {
  if (!s) return null;
  const d = new Date(String(s).trim());
  if (isNaN(d.getTime())) return null;
  return d.toISOString().slice(0, 10);
}

const MIME_TYPES = {
  "audio/mpeg": "mp3",
  "audio/mp3": "mp3",
  "audio/mp4": "m4a",
  "audio/x-m4a": "m4a",
  "audio/m4a": "m4a",
  "audio/aac": "aac",
  "audio/aacp": "aac",
  "audio/ogg": "ogg",
  "application/ogg": "ogg",
  "audio/wav": "wav",
  "audio/x-wav": "wav",
  "audio/wave": "wav",
};
const EXTENSIONS = { mp3: "mp3", m4a: "m4a", aac: "aac", ogg: "ogg", oga: "ogg", wav: "wav" };

export function audioType(mime, url) {
  const byMime = MIME_TYPES[String(mime || "").toLowerCase().split(";")[0].trim()];
  if (byMime) return byMime;
  const path = String(url || "").split(/[?#]/)[0];
  const ext = path.includes(".") ? path.slice(path.lastIndexOf(".") + 1).toLowerCase() : "";
  return EXTENSIONS[ext] || "mp3";
}

function firstText(xml, tags) {
  for (const t of tags) {
    const v = xmlText(xml, t);
    if (v) return v;
  }
  return null;
}

function episodeDescription(item) {
  const raw = firstText(item, ["content:encoded", "itunes:summary", "description"]);
  return raw ? truncate(stripHtml(raw), EPISODE_DESCRIPTION_MAX) : "";
}

// An http(s) address, resolved against the feed; null for anything else.
function webUrl(url, base) {
  let u;
  try {
    u = new URL(url);
  } catch {
    try {
      u = new URL(url, base);
    } catch {
      return null;
    }
  }
  return u.protocol === "http:" || u.protocol === "https:" ? u.toString() : null;
}

function itemEnclosure(item, feedUrl) {
  let url = xmlAttr(item, "enclosure", "url");
  let type = xmlAttr(item, "enclosure", "type");
  let length = xmlAttr(item, "enclosure", "length");
  if (!url) {
    url = xmlAttr(item, "media:content", "url");
    type = xmlAttr(item, "media:content", "type");
    length = xmlAttr(item, "media:content", "fileSize");
  }
  url = url && webUrl(url, feedUrl);
  if (!url) return null;
  const n = Number(length);
  return { url, type: audioType(type, url), length: Number.isFinite(n) && n > 0 ? n : undefined };
}

function channelPublisher(channel) {
  const author = firstText(channel, ["itunes:author", "dc:creator"]);
  if (author) return author;
  const editor = xmlText(channel, "managingEditor");
  if (!editor) return "";
  const m = /\(([^)]+)\)/.exec(editor);
  return m ? m[1].trim() : editor;
}

// A feed as {show, episodes}. Episodes carry their enclosure, which the app
// never sees (toPublicTrack strips it); md5 is passed in to keep this pure.
export function parseFeed(xml, feedUrl, feedId, md5) {
  const text = String(xml).replace(/^﻿/, "");
  const channelInner = xmlBlocks(text, "channel")[0] ?? text;
  const items = xmlBlocks(channelInner, "item");
  const channel = items.length ? channelInner.slice(0, channelInner.indexOf("<item")) : channelInner;

  const name = stripHtml(xmlText(channel, "title") || "") || feedUrl;
  const imageUrl = xmlAttr(channel, "itunes:image", "href") || firstText(channel, ["url"]) || "";
  const show = {
    id: feedId,
    name,
    imageUrl,
    description: stripHtml(firstText(channel, ["description", "itunes:summary"]) || ""),
    publisher: channelPublisher(channel),
    episodeCount: 0,
    feedUrl,
  };

  const episodes = [];
  for (const item of items) {
    const enclosure = itemEnclosure(item, feedUrl);
    if (!enclosure) continue;
    const guid = xmlText(item, "guid") || enclosure.url;
    const track = {
      id: `${feedId}:${md5(guid)}`,
      name: stripHtml(xmlText(item, "title") || "") || show.name,
      artists: [{ id: feedId, name: show.name }],
      album: { id: feedId, name: show.name, imageUrl: show.imageUrl },
      duration: parseDuration(xmlText(item, "itunes:duration")) ?? undefined,
      imageUrl: xmlAttr(item, "itunes:image", "href") || show.imageUrl || undefined,
      showId: feedId,
      description: episodeDescription(item),
      published: parseDate(xmlText(item, "pubDate")) ?? undefined,
      enclosure,
    };
    episodes.push(track);
  }
  show.episodeCount = episodes.length;
  return { show, episodes };
}

// ---------------------------------------------------------------- opml / ids

// Every <outline> with an xmlUrl, in document order.
export function parseOpml(xml) {
  const out = [];
  const re = /<outline\b([^>]*?)\/?>/gi;
  let m;
  while ((m = re.exec(xml))) {
    const attrs = m[1];
    const get = (name) => {
      const a = new RegExp(`(?:^|\\s)${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`, "i").exec(attrs);
      return a ? decodeEntities(a[1] !== undefined ? a[1] : a[2]) : null;
    };
    const url = get("xmlUrl");
    if (!url) continue;
    out.push({ url, title: get("text") || get("title") || url });
  }
  return out;
}

// The canonical form of a feed URL, the key everything is stored under.
// Final: changing it would orphan every subscription and liked episode.
export function normalizeFeedUrl(url) {
  let u;
  try {
    u = new URL(String(url).trim());
  } catch {
    throw new TypeError(`not a feed url: ${url}`);
  }
  if (u.protocol !== "http:" && u.protocol !== "https:") throw new TypeError(`not a feed url: ${url}`);
  const host = u.hostname.toLowerCase().replace(/^www\./, "");
  const port = u.port && u.port !== "80" && u.port !== "443" ? `:${u.port}` : "";
  const path = u.pathname.replace(/\/+$/, "");
  const params = [...u.searchParams.entries()].filter(([k]) => !k.toLowerCase().startsWith("utm_"));
  params.sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  const query = params.length ? "?" + params.map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`).join("&") : "";
  return `https://${host}${port}${path}${query}`;
}

export function feedIdOf(url, md5) {
  return md5(normalizeFeedUrl(url));
}

// ---------------------------------------------------------------- net / cache

let nowFn = () => Date.now();
export function _now() {
  return nowFn();
}
export function _setNow(fn) {
  nowFn = fn;
}

const FEED_TTL_MS = 30 * 60 * 1000;
const FEED_CACHE_MAX_EPISODES = 60;
const EPISODE_DESCRIPTION_MAX = 500;

// When each feed was last confirmed unchanged (a 304), kept in memory so a
// check that changes nothing doesn't rewrite the whole storage file.
const checkedAt = new Map();
const USER_AGENT = `MyGoMusicPodcast/${VERSION}`;
const MAX_BODY_BYTES = 10 * 1024 * 1024;
let fetchTimeoutMs = 15000;
export function _setFetchTimeout(ms) {
  fetchTimeoutMs = ms;
}

// A message with every occurrence of the given secrets replaced.
function scrub(message, secrets) {
  let out = String(message);
  for (const sec of secrets) if (sec) out = out.split(sec).join("[url]");
  return out;
}

// A URL safe to put in a log or an error: origin and path only, since private
// feeds carry their token in the query or the userinfo.
function redactUrl(url) {
  try {
    const u = new URL(String(url));
    return `${u.protocol}//${u.hostname}${u.pathname}`;
  } catch {
    return "(invalid url)";
  }
}

// fetch with a User-Agent and a timeout. Answers {status, text, headers}.
export async function fetchText(url, { headers = {}, timeoutMs = fetchTimeoutMs, cookie, redirect = "follow", method = "GET", body } = {}) {
  const h = { "User-Agent": USER_AGENT, ...headers };
  if (cookie) h.Cookie = cookie;
  const controller = typeof AbortController === "function" ? new AbortController() : null;
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => {
      if (controller) controller.abort();
      reject(new Error(`timeout after ${timeoutMs}ms: ${redactUrl(url)}`));
    }, timeoutMs);
  });
  try {
    const res = await Promise.race([fetch(url, { method, body, headers: h, redirect, signal: controller?.signal }), timeout]);
    const declared = Number(res.headers.get("content-length"));
    if (Number.isFinite(declared) && declared > MAX_BODY_BYTES) throw new Error(`response too large: ${redactUrl(url)}`);
    const text = res.status === 304 ? "" : await Promise.race([res.text(), timeout]);
    if (text.length > MAX_BODY_BYTES) throw new Error(`response too large: ${redactUrl(url)}`);
    return {
      status: res.status,
      text,
      headers: {
        etag: res.headers.get("etag"),
        lastModified: res.headers.get("last-modified"),
        location: res.headers.get("location"),
        contentType: res.headers.get("content-type"),
      },
    };
  } finally {
    clearTimeout(timer);
  }
}

// One storage key per feed, so refreshing one never rewrites another's.
function cachedFeed(feedId) {
  return store.get(`feed:${feedId}`, null);
}
function saveCachedFeed(feedId, entry) {
  store.set(`feed:${feedId}`, entry);
}
function dropCachedFeed(feedId) {
  store.remove(`feed:${feedId}`);
}

// The feed at feedUrl, from cache while it's fresh, else fetched. On a fetch
// error the stale cache stands; with no cache at all the error reaches the app.
// With `full`, answers every episode the feed holds (fetched now, the cache
// still capped); otherwise the cached, capped list.
export async function loadFeed(feedUrl, { force = false, full = false } = {}) {
  const url = normalizeFeedUrl(feedUrl);
  const feedId = host.crypto.md5(url);
  const entry = cachedFeed(feedId);
  const lastSeen = Math.max(entry?.fetchedAt ?? 0, checkedAt.get(feedId) ?? 0);
  const fresh = entry && _now() - lastSeen < FEED_TTL_MS;
  if (entry && fresh && !force && !full) return { show: entry.show, episodes: entry.episodes, fromCache: true };

  const headers = {};
  if (entry?.etag && !full) headers["If-None-Match"] = entry.etag;
  if (entry?.lastModified && !full) headers["If-Modified-Since"] = entry.lastModified;
  try {
    const res = await fetchText(feedUrl, { headers });
    if (res.status === 304 && entry && !full) {
      checkedAt.set(feedId, _now());
      return { show: entry.show, episodes: entry.episodes, fromCache: true };
    }
    if (res.status < 200 || res.status >= 300) throw new Error(`HTTP ${res.status} for ${redactUrl(feedUrl)}`);
    const parsed = parseFeed(res.text, url, feedId, host.crypto.md5);
    if (!parsed.episodes.length && !/<(rss|feed|channel)\b/i.test(res.text)) throw new Error(`not a feed: ${redactUrl(feedUrl)}`);
    const fresh = {
      fetchedAt: _now(),
      etag: res.headers.etag || undefined,
      lastModified: res.headers.lastModified || undefined,
      show: parsed.show,
      episodes: parsed.episodes.slice(0, FEED_CACHE_MAX_EPISODES),
    };
    saveCachedFeed(feedId, fresh);
    checkedAt.delete(feedId);
    noteSubscriptionMetadata(feedId, parsed.show);
    return { show: parsed.show, episodes: full ? parsed.episodes : fresh.episodes, fromCache: false };
  } catch (e) {
    if (entry) {
      console.warn(`podcast: using cached feed ${redactUrl(url)}: ${scrub(e.message, [feedUrl, url])}`);
      return { show: entry.show, episodes: entry.episodes, fromCache: true };
    }
    throw fail("unavailable", host.t("Could not load this feed"));
  }
}

// fn over items, at most `limit` at a time. Past the deadline, unfinished
// jobs answer undefined and the rest are not started.
export async function mapLimit(items, limit, fn, { deadlineMs } = {}) {
  const results = new Array(items.length);
  let next = 0;
  let expired = false;
  let timer;
  const deadline = deadlineMs ? new Promise((resolve) => (timer = setTimeout(() => { expired = true; resolve(); }, deadlineMs))) : null;
  const worker = async () => {
    while (next < items.length && !expired) {
      const i = next++;
      try {
        results[i] = await fn(items[i], i);
      } catch {
        results[i] = undefined;
      }
    }
  };
  const all = Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  await (deadline ? Promise.race([all, deadline]) : all);
  clearTimeout(timer);
  return results;
}

// ---------------------------------------------------------------- subs

const SHOW_PAGE_SIZE = 50;
const SEEN_MAX = 200;

export function subscriptions() {
  return store.get("subs", {});
}

function tombstones() {
  return store.get("unsubscribed", {});
}

// The feed URLs of shows the listener has looked at but not subscribed to,
// so a show page or a stream from a search result can find its feed.
export function rememberSeen(feedId, feedUrl) {
  const seen = store.get("seen", {});
  delete seen[feedId];
  seen[feedId] = { url: feedUrl, at: _now() };
  const keys = Object.keys(seen);
  const subs = subscriptions();
  for (const k of keys.slice(0, Math.max(0, keys.length - SEEN_MAX))) {
    delete seen[k];
    if (!subs[k]) dropCachedFeed(k);
  }
  store.set("seen", seen);
}

// A loaded feed's title and cover, kept on the subscription so lists don't
// have to open the cache.
function noteSubscriptionMetadata(feedId, show) {
  const subs = subscriptions();
  const sub = subs[feedId];
  if (!sub) return;
  if (sub.title === show.name && sub.imageUrl === show.imageUrl && sub.author === show.publisher && sub.description === show.description) return;
  subs[feedId] = { ...sub, title: show.name, imageUrl: show.imageUrl, author: show.publisher, description: show.description };
  store.set("subs", subs);
}

export function feedUrlOf(feedId) {
  return subscriptions()[feedId]?.url ?? store.get("seen", {})[feedId]?.url ?? null;
}

// The show as the app sees it: subscribed flag on, feed URL off.
function publicShow(show, subscribed) {
  const { feedUrl, ...rest } = show;
  return { ...rest, subscribed };
}

export function toPublicTrack(t) {
  const { enclosure, ...rest } = t;
  return rest;
}

// Subscribes to a feed. With `title`, the feed isn't fetched now: the
// subscription is recorded from what's known and loads when first opened.
export async function subscribe(feedUrl, source, { title } = {}) {
  const url = String(feedUrl).trim();
  const feedId = host.crypto.md5(normalizeFeedUrl(url));
  const subs = subscriptions();
  let show;
  if (title && !cachedFeed(feedId)) {
    show = { id: feedId, name: title, imageUrl: "", description: "", publisher: "", episodeCount: 0 };
  } else {
    show = (await loadFeed(url)).show;
  }
  subs[feedId] = {
    url,
    title: show.name,
    imageUrl: show.imageUrl,
    author: show.publisher,
    description: show.description,
    addedAt: subs[feedId]?.addedAt ?? _now(),
    source,
  };
  store.set("subs", subs);
  const dead = tombstones();
  if (dead[feedId]) {
    delete dead[feedId];
    store.set("unsubscribed", dead);
  }
  return { feedId, show: publicShow(show, true) };
}

export function unsubscribe(feedId) {
  const subs = subscriptions();
  if (!subs[feedId]) return;
  delete subs[feedId];
  store.set("subs", subs);
  dropCachedFeed(feedId);
  const dead = tombstones();
  dead[feedId] = _now();
  store.set("unsubscribed", dead);
}

function showFromSub(feedId, sub) {
  return publicShow({ id: feedId, name: sub.title, imageUrl: sub.imageUrl, description: sub.description, publisher: sub.author }, true);
}

export function shows() {
  const subs = subscriptions();
  return Object.entries(subs)
    .map(([feedId, sub]) => showFromSub(feedId, sub))
    .sort((a, b) => a.name.localeCompare(b.name));
}

export async function show({ id, offset = 0 }) {
  const url = feedUrlOf(id);
  if (!url) throw fail("unavailable", host.t("This show is no longer available"));
  let { show: s, episodes } = await loadFeed(url);
  // Pages past what the cache keeps come from the whole feed, fetched now.
  if (offset + SHOW_PAGE_SIZE > episodes.length && s.episodeCount > episodes.length) {
    ({ show: s, episodes } = await loadFeed(url, { full: true }));
  }
  const page = episodes.slice(offset, offset + SHOW_PAGE_SIZE).map(toPublicTrack);
  return {
    show: publicShow(s, Boolean(subscriptions()[id])),
    episodes: page,
    more: offset + SHOW_PAGE_SIZE < episodes.length,
  };
}

export async function subscribeShow({ id, on }) {
  if (on) {
    const url = feedUrlOf(id);
    if (!url) throw fail("unavailable", host.t("This show is no longer available"));
    await subscribe(url, "search");
  } else {
    unsubscribe(id);
  }
}

// ---------------------------------------------------------------- play

const RECENT_MAX = 50;
const LIKED_PAGE_SIZE = 50;

function feedIdOfEpisode(id) {
  const i = String(id).indexOf(":");
  return i < 0 ? null : id.slice(0, i);
}

// The cached episode with its enclosure, or null.
export function findEpisode(id) {
  const feedId = feedIdOfEpisode(id);
  if (!feedId) return null;
  const entry = cachedFeed(feedId);
  return entry?.episodes.find((t) => t.id === id) ?? null;
}

// Where the episode's feed can be fetched from, when the cache has forgotten it.
function feedUrlForEpisode(id) {
  const feedId = feedIdOfEpisode(id);
  return feedUrlOf(feedId) ?? store.get("liked", {})[id]?.feedUrl ?? store.get("recent", []).find((r) => r.track.id === id)?.feedUrl ?? null;
}

async function episodeOrFetch(id) {
  const cached = findEpisode(id);
  if (cached) return cached;
  const url = feedUrlForEpisode(id);
  if (!url) return null;
  const { episodes } = await loadFeed(url, { force: true });
  return episodes.find((t) => t.id === id) ?? null;
}

export async function stream({ id }) {
  const ep = await episodeOrFetch(id);
  if (!ep) throw fail("unavailable", host.t("This episode is no longer available"));
  return { url: ep.enclosure.url, type: ep.enclosure.type, size: ep.enclosure.length };
}

export async function likeEpisode({ id, on }) {
  const liked = store.get("liked", {});
  if (on) {
    const ep = await episodeOrFetch(id);
    if (!ep) throw fail("unavailable", host.t("This episode is no longer available"));
    liked[id] = { track: toPublicTrack(ep), feedUrl: feedUrlForEpisode(id), likedAt: _now() };
  } else {
    delete liked[id];
  }
  store.set("liked", liked);
}

export function isLiked({ ids }) {
  const liked = store.get("liked", {});
  return Object.fromEntries(ids.map((id) => [id, Boolean(liked[id])]));
}

export function liked({ offset = 0 } = {}) {
  const all = Object.values(store.get("liked", {})).sort((a, b) => b.likedAt - a.likedAt);
  return { tracks: all.slice(offset, offset + LIKED_PAGE_SIZE).map((l) => l.track), more: offset + LIKED_PAGE_SIZE < all.length };
}

export async function played({ id }) {
  const ep = await episodeOrFetch(id);
  if (!ep) return;
  const recent = store.get("recent", []).filter((r) => r.track.id !== id);
  recent.unshift({ track: toPublicTrack(ep), feedUrl: feedUrlForEpisode(id), playedAt: _now() });
  store.set("recent", recent.slice(0, RECENT_MAX));
}

export function recent() {
  return store.get("recent", []).map((r) => r.track);
}

// ---------------------------------------------------------------- search

const SEARCH_PAGE_SIZE = 25;
const ITUNES_SEARCH = "https://itunes.apple.com/search";
const ITUNES_LOOKUP = "https://itunes.apple.com/lookup";

// What a search box holds: an Apple Podcasts or Overcast link, a feed address, or words.
export function classifyQuery(q) {
  const text = String(q || "").trim();
  let m = /podcasts\.apple\.com\/.*?\/id(\d+)/i.exec(text) || /overcast\.fm\/itunes(\d+)/i.exec(text);
  if (m) return { kind: "apple", id: m[1] };
  if (/^https?:\/\/\S+$/i.test(text)) return { kind: "feed", url: text };
  return { kind: "text" };
}

export function itunesCountry(language) {
  return language === "zh-CN" ? "cn" : "us";
}

// An iTunes result as a Show; null for one without a feed.
export function showFromItunes(r) {
  if (!r?.feedUrl) return null;
  let id;
  try {
    id = feedIdOf(r.feedUrl, host.crypto.md5);
  } catch {
    return null;
  }
  return {
    id,
    name: r.collectionName || r.trackName || r.feedUrl,
    imageUrl: r.artworkUrl600 || r.artworkUrl100 || undefined,
    publisher: r.artistName || "",
    episodeCount: r.trackCount || undefined,
    subscribed: Boolean(subscriptions()[id]),
    feedUrl: r.feedUrl,
  };
}

async function itunes(url, params) {
  const u = new URL(url);
  for (const [k, v] of Object.entries(params)) u.searchParams.set(k, String(v));
  const res = await fetchText(u.toString());
  if (res.status < 200 || res.status >= 300) throw fail("unavailable", host.t("Could not reach the podcast directory"));
  const shows = [];
  for (const r of JSON.parse(res.text).results || []) {
    const s = showFromItunes(r);
    if (s) shows.push(s);
  }
  return shows;
}

function remember(show) {
  rememberSeen(show.id, show.feedUrl);
  return publicShow(show, show.subscribed);
}

// A pasted link or feed address as the show it names, or null.
async function showFromLink(classified) {
  if (classified.kind === "apple") {
    const [s] = await itunes(ITUNES_LOOKUP, { id: classified.id });
    return s ?? null;
  }
  const url = classified.url;
  const feedId = feedIdOf(url, host.crypto.md5);
  rememberSeen(feedId, url);
  const { show: s } = await loadFeed(url);
  return { ...s, subscribed: Boolean(subscriptions()[feedId]) };
}

function searchCachedTracks(query) {
  const q = query.toLowerCase();
  const subs = subscriptions();
  const out = [];
  for (const feedId of Object.keys(subs)) {
    for (const t of cachedFeed(feedId)?.episodes ?? []) {
      if (t.name.toLowerCase().includes(q) || (t.description || "").toLowerCase().includes(q)) out.push(toPublicTrack(t));
    }
  }
  return out;
}

export async function search({ query, kind, offset = 0 }) {
  const empty = { [kind]: [], more: false };
  const classified = classifyQuery(query);
  if (classified.kind !== "text") {
    if (offset > 0) return empty;
    let s;
    try {
      s = await showFromLink(classified);
    } catch (e) {
      console.warn(`podcast: link search failed: ${scrub(e.message, [classified.url])}`);
      return empty;
    }
    if (!s) return empty;
    if (kind === "shows") return { shows: [remember(s)], more: false };
    if (kind === "tracks") {
      const { episodes } = await loadFeed(s.feedUrl);
      remember(s);
      return { tracks: episodes.slice(0, SEARCH_PAGE_SIZE).map(toPublicTrack), more: episodes.length > SEARCH_PAGE_SIZE };
    }
    return empty;
  }
  if (kind === "shows") {
    const shows = await itunes(ITUNES_SEARCH, {
      media: "podcast",
      term: query,
      limit: SEARCH_PAGE_SIZE,
      offset,
      country: itunesCountry(host.language()),
    });
    return { shows: shows.map(remember), more: shows.length === SEARCH_PAGE_SIZE };
  }
  if (kind === "tracks") {
    const all = searchCachedTracks(query);
    return { tracks: all.slice(offset, offset + SEARCH_PAGE_SIZE), more: offset + SEARCH_PAGE_SIZE < all.length };
  }
  return empty;
}

export function suggest({ query }) {
  const q = String(query || "").toLowerCase();
  if (!q) return [];
  return Object.values(subscriptions())
    .map((s) => s.title)
    .filter((t) => t && t.toLowerCase().startsWith(q))
    .slice(0, 10);
}

// ---------------------------------------------------------------- pages

const LATEST_PER_FEED = 20;
const LATEST_MAX = 100;
const LATEST_CONCURRENCY = 6;
const HOME_TRACKS = 30;
let latestDeadlineMs = 20000;
export function _setDeadline(ms) {
  latestDeadlineMs = ms;
}

// The newest episodes across every subscription. Feeds that don't answer in
// time contribute what their cache holds.
export async function latestEpisodes({ limit = LATEST_MAX } = {}) {
  const subs = subscriptions();
  const ids = Object.keys(subs);
  await mapLimit(ids, LATEST_CONCURRENCY, (feedId) => loadFeed(subs[feedId].url), { deadlineMs: latestDeadlineMs });
  const seen = new Set();
  const all = [];
  const byDate = (a, b) => (b.published || "").localeCompare(a.published || "");
  for (const feedId of ids) {
    const episodes = [...(cachedFeed(feedId)?.episodes ?? [])].sort(byDate);
    for (const t of episodes.slice(0, LATEST_PER_FEED)) {
      if (seen.has(t.id)) continue;
      seen.add(t.id);
      all.push(t);
    }
  }
  all.sort(byDate);
  return all.slice(0, limit).map(toPublicTrack);
}

const EMPTY_SUBS = "No subscriptions yet. Search for a show, paste an RSS link, or import from Overcast.";

export async function home() {
  const t = host.t;
  const latest = await latestEpisodes({ limit: HOME_TRACKS });
  return {
    title: t("Overcast"),
    sections: [
      { title: t("Latest episodes"), tracks: latest, morePage: "latest", empty: t(EMPTY_SUBS) },
      { title: t("Subscriptions"), shows: shows(), empty: t(EMPTY_SUBS) },
    ],
  };
}

export async function browse({ page }) {
  const t = host.t;
  if (page === "latest") {
    return { title: t("Latest episodes"), sections: [{ tracks: await latestEpisodes(), empty: t(EMPTY_SUBS) }] };
  }
  if (page === "history") {
    return { title: t("History"), sections: [{ tracks: recent(), empty: t("Nothing played yet.") }] };
  }
  if (page === "liked") {
    const all = Object.values(store.get("liked", {})).sort((a, b) => b.likedAt - a.likedAt).map((l) => l.track);
    return { title: t("Liked episodes"), sections: [{ tracks: all, empty: t("No liked episodes yet. Tap the heart on an episode.") }] };
  }
  if (page === "overcast") return overcastPage();
  if (page === "overcast:sync") return overcastSyncPage();
  throw fail("unavailable", t("No such page"));
}

// ---------------------------------------------------------------- overcast
// The account is the listener's Overcast account: signing in through
// Overcast's own page imports their subscriptions, and Sync now on the
// account page picks up new ones later.

const OVERCAST = {
  login: "https://overcast.fm/login",
  cookiesOf: "https://overcast.fm/",
  until: ["o"],
  exportUrl: "https://overcast.fm/account/export_opml/extended",
  accountUrl: "https://overcast.fm/account",
};

function overcastSession() {
  return store.get("overcast", null);
}
function forgetOvercast() {
  store.remove("overcast");
}

// The feeds the Overcast account subscribes to, from its OPML export. A
// session Overcast no longer accepts is forgotten, and the app asks to sign in.
async function overcastFeeds() {
  const t = host.t;
  const session = overcastSession();
  if (!session?.cookie) throw fail("signIn", t("Sign in to Overcast to import your subscriptions"));
  let res;
  try {
    res = await fetchText(OVERCAST.exportUrl, { cookie: session.cookie, redirect: "manual" });
  } catch {
    throw fail("unavailable", t("Could not reach Overcast"));
  }
  const isOpml = res.status >= 200 && res.status < 300 && /<opml\b/i.test(res.text);
  if (!isOpml) {
    forgetOvercast();
    throw fail("signIn", t("Sign in to Overcast again"));
  }
  return parseOpml(res.text);
}

// The email the session belongs to, from the account page; null if it
// doesn't show one.
async function overcastEmail(cookie) {
  try {
    const res = await fetchText(OVERCAST.accountUrl, { cookie, redirect: "manual" });
    if (res.status < 200 || res.status >= 300) return null;
    const m = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/.exec(res.text);
    return m ? m[0] : null;
  } catch {
    return null;
  }
}

// Merges the account's feeds into the subscriptions. Answers what happened.
export async function importFromOvercast() {
  const feeds = await overcastFeeds();
  const subs = subscriptions();
  const dead = tombstones();
  const added = [];
  let skipped = 0;
  for (const f of feeds) {
    let feedId;
    try {
      feedId = feedIdOf(f.url, host.crypto.md5);
    } catch {
      skipped++;
      continue;
    }
    if (subs[feedId] || dead[feedId]) continue;
    try {
      const { show } = await subscribe(f.url, "overcast", { title: f.title || undefined });
      added.push(show);
    } catch (e) {
      skipped++;
      console.warn(`podcast: overcast import skipped ${redactUrl(f.url)}: ${scrub(e.message, [f.url])}`);
    }
  }
  const session = overcastSession();
  if (session) {
    const email = session.email || (await overcastEmail(session.cookie));
    store.set("overcast", { ...session, email, importedAt: _now() });
  }
  return { added, skipped, total: feeds.length };
}

export async function signIn() {
  const t = host.t;
  if (host.signInPrompt) host.signInPrompt({ text: t("Sign in to Overcast in the window that opened. Your subscriptions are imported right after.") });
  const { cookie } = await host.webSignIn({ url: OVERCAST.login, cookiesOf: OVERCAST.cookiesOf, until: OVERCAST.until });
  if (host.signInPrompt) host.signInPrompt({ text: t("Signed in. Fetching your subscriptions…") });
  const email = await overcastEmail(cookie);
  store.set("overcast", { cookie, email, importedAt: null });
  try {
    await importFromOvercast();
  } catch (e) {
    // Signed in all the same; Sync now on the account page tries again.
    console.warn(`podcast: import after sign-in failed: ${e.message}`);
  }
  return account();
}

export function account() {
  const session = overcastSession();
  if (!session?.cookie) return null;
  return { id: "overcast", name: session.email || "Overcast", page: "overcast" };
}

export function signOut() {
  forgetOvercast();
}

function overcastCount() {
  return Object.values(subscriptions()).filter((s) => s.source === "overcast").length;
}

const MY_PAGE_ROWS = 10;

// Shows ranked by how often they appear in the recent plays.
function mostPlayedShows(limit) {
  const counts = new Map();
  for (const r of store.get("recent", [])) {
    const id = r.track.showId;
    if (id) counts.set(id, (counts.get(id) || 0) + 1);
  }
  const subs = subscriptions();
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1])
    .map(([id]) => (subs[id] ? showFromSub(id, subs[id]) : null))
    .filter(Boolean)
    .slice(0, limit);
}

function recentlyAddedShows(limit) {
  return Object.entries(subscriptions())
    .sort((a, b) => (b[1].addedAt || 0) - (a[1].addedAt || 0))
    .slice(0, limit)
    .map(([id, sub]) => showFromSub(id, sub));
}

// The account page: who is signed in, what they listen to, and Sync now.
function overcastPage() {
  const t = host.t;
  const session = overcastSession();
  if (!session?.cookie) throw fail("signIn", t("Sign in to Overcast to import your subscriptions"));
  const lastSynced = session.importedAt ? t("Last synced {when}").replace("{when}", new Date(session.importedAt).toLocaleString()) : t("Not synced yet");
  return {
    title: session.email || "Overcast",
    description: [t("{n} subscriptions from Overcast").replace("{n}", String(overcastCount())), lastSynced].join(" · "),
    sections: [
      { title: t("Continue listening"), tracks: recent().slice(0, MY_PAGE_ROWS), morePage: "history", empty: t("Nothing played yet.") },
      { title: t("Liked episodes"), tracks: liked().tracks.slice(0, MY_PAGE_ROWS), morePage: "liked", empty: t("No liked episodes yet. Tap the heart on an episode.") },
      { title: t("Shows you listen to most"), shows: mostPlayedShows(MY_PAGE_ROWS), empty: t("Play a few episodes and your favourites show up here.") },
      { title: t("Recently added"), shows: recentlyAddedShows(MY_PAGE_ROWS), empty: t("No subscriptions yet.") },
      { title: t("Overcast"), links: [{ title: t("Sync now"), subtitle: lastSynced, page: "overcast:sync" }] },
    ],
  };
}

async function overcastSyncPage() {
  const t = host.t;
  const { added, skipped, total } = await importFromOvercast();
  const subtitle = t("Added {added} of {total}, skipped {skipped}")
    .replace("{added}", String(added.length))
    .replace("{total}", String(total))
    .replace("{skipped}", String(skipped));
  return {
    title: t("Sync now"),
    subtitle,
    sections: [{ title: t("New subscriptions"), shows: added, empty: t("Nothing new. Your Overcast subscriptions are all here.") }],
  };
}

export { VERSION, store, fail };
