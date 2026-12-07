import assert from "node:assert/strict";
import { load, fixtureFetch } from "./harness.mjs";
import {
  categoriesJson,
  cover1Json,
  cover2Json,
  cover3Json,
  rankJson,
  rankPage2Json,
  categoryJson,
  detailJson,
  chaptersJson,
  hotKeyJson,
} from "./fixtures.mjs";

const routes = {
  "/api/front/getFrontCategories": categoriesJson,
  "/api/front/getFrontCoverRecommend?type=1": cover1Json,
  "/api/front/getFrontCoverRecommend?type=2": cover2Json,
  "/api/front/getFrontCoverRecommend?type=3": cover3Json,
  "/api/front/getFrontRank?type=1&pageIndex=0": rankJson,
  "/api/front/getFrontRank?type=1&pageIndex=1": rankPage2Json,
  "/api/front/getFrontRank?type=2&pageIndex=0": rankJson,
  "/api/book/getAudioBooksByCategory?categoryId=2&subCategoryId=13&pageSize=20&pageIndex=1": categoryJson,
  "/api/book/getAudioBookDetailByBookId?bookId=168447222771501": detailJson,
  "/api/chapter/getChaptersByBookId?bookId=168447222771501&pageSize=100&pageIndex=1": chaptersJson,
  "/api/search/getSearchHotKey": hotKeyJson,
};

const { api } = await load({ fetch: fixtureFetch(routes) });

// 首页：编辑推荐 + 新书榜 + 两块分类推荐 + 分类入口
const h = await api.home();
assert.equal(h.title, "天方听书");
const rec = h.sections.find((s) => s.title === "编辑推荐");
assert.equal(rec.albums.length, 2);
assert.equal(rec.albums[0].name, "黎明医生");
assert.equal(rec.albums[0].description, "原创小说 · 科幻悬疑 · 播音 北冥有声 · 481 集 · 共 124 小时");
assert.equal(rec.albums[0].imageUrl, "https://image.tingbook.com/tingbook/bookcover/168447222771501.jpg");
assert.equal(rec.albums[0].artists[0].name, "北冥有声");

const fresh = h.sections.find((s) => s.title === "新书榜");
assert.equal(fresh.albums[0].name, "从网络神豪开始");
assert.equal(fresh.morePage, "rank:1");

const cats = h.sections.find((s) => s.title === "分类");
assert.equal(cats.links.length, 3);
assert.equal(cats.links[1].title, "曲艺评书");
assert.equal(cats.links[1].page, "cat:2");

// 分类：两级列表与列表页
const catRoot = await api.browse({ page: "cat:2" });
assert.equal(catRoot.title, "曲艺评书");
assert.equal(
  JSON.stringify(catRoot.sections[0].links.map((l) => l.page)),
  JSON.stringify(["category:2:12", "category:2:13"])
);

const list = await api.browse({ page: "category:2:13" });
assert.equal(list.title, "评书");
assert.match(list.subtitle, /曲艺评书 · 1\/4 · 70 本/);
assert.equal(list.sections[0].albums[0].name, "辽东之虎");
assert.equal(list.sections[0].morePage, "category:2:13:2");

// 榜单：第二页没有更多
const rank1 = await api.browse({ page: "rank:1" });
assert.equal(rank1.sections[0].albums[0].name, "从网络神豪开始");
assert.equal(rank1.sections[0].morePage, "rank:1:1");
const rank2 = await api.browse({ page: "rank:1:1" });
assert.equal(rank2.sections[0].albums[0].name, "美食供应商");
assert.equal(rank2.sections[0].morePage, undefined);

const bad = await api.browse({ page: "nope" }).catch((e) => e);
assert.equal(bad.code, "notfound");

// 专辑：目录一次取完，id 是原样的长整数，时长按毫秒
const a = await api.album({ id: "168447222771501" });
assert.equal(a.album.name, "黎明医生");
assert.equal(a.tracks.length, 3);
assert.equal(a.tracks[0].id, "168447222771501:16844760405150068", "track id 带 bookId，十七位的 chapterId 也不能被 JSON.parse 改掉");
assert.equal(a.tracks[0].name, "第1集 海底的尖峰");
assert.equal(a.tracks[0].duration, 974000, "audioDuration 是秒，交出去要乘 1000");
assert.equal(a.tracks[2].duration, 0, "没有时长的集留 0");
assert.equal(a.tracks[0].album.id, "168447222771501");

const missing = await api.album({ id: "abc" }).catch((e) => e);
assert.equal(missing.code, "notfound");

// 联想词来自站点的热搜
const sug = await api.suggest({ query: "鬼" });
assert.equal(JSON.stringify(sug), JSON.stringify(["鬼吹灯之精绝古城","鬼吹灯"]));

console.log("pages ok");
