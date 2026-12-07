import assert from "node:assert/strict";
import { load, fixtureFetch } from "./harness.mjs";
import { audioJson, audioVipJson, searchBrokenJson } from "./fixtures.mjs";

const AUTH = "ywkey=abc123; ywguid=guid-1";

// 没登录：这一集直接说要扫码
{
  const { api } = await load({ fetch: fixtureFetch({}) });
  const e = await api.stream({ id: "168447222771501:16844760405150068" }).catch((x) => x);
  assert.equal(e.code, "signIn");
  assert.match(e.message, /扫码/);
}

// 登录后：带上 Cookie 取 cosUrl，并把地址与请求头一起交给播放器
{
  const routes = {
    "/api/chapter/getAudioByChapter?chapterId=16844760405150068&bookId=168447222771501": audioJson,
    "/api/chapter/getAudioByChapter?chapterId=16844760405390085&bookId=168447222771501": audioVipJson,
  };
  const { api } = await load({ fetch: fixtureFetch(routes), storage: { cookie: AUTH } });

  const s = await api.stream({ id: "168447222771501:16844760405150068" });
  assert.equal(s.type, "mp3");
  assert.match(s.url, /node\.tingbook\.com/);
  assert.equal(s.headers.cookie, undefined, "音频在公开 CDN，不该把登录 Cookie 递出去");
  assert.equal(s.headers.referer, "https://www.tingbook.com/");

  // 会员集站点回 403，交给应用说“听不了”
  const vip = await api.stream({ id: "168447222771501:16844760405390085" }).catch((x) => x);
  assert.equal(vip.code, "unavailable");
  assert.match(vip.message, /会员/);

  const bad = await api.stream({ id: "abc" }).catch((x) => x);
  assert.equal(bad.code, "notfound");
}

// 搜索：站点自己的接口常 500，插件要给出能懂的说明而不是抛原始错误
{
  const { api } = await load({
    fetch: fixtureFetch({ "/api/search/relevantSearch": { body: searchBrokenJson, status: 500 } }),
  });
  const e = await api.search({ query: "鬼吹灯", kind: "albums", offset: 0 }).catch((x) => x);
  assert.equal(e.code, "unavailable");
  assert.match(e.message, /搜索现在没响应/);

  const other = await api.search({ query: "鬼吹灯", kind: "tracks", offset: 0 });
  assert.equal(JSON.stringify(other.tracks), "[]");
  assert.equal(other.more, false);

  const empty = await api.search({ query: "  ", kind: "albums", offset: 0 });
  assert.equal(JSON.stringify(empty.albums), "[]");
}

console.log("stream ok");
