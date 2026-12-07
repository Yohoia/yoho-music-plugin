import assert from "node:assert/strict";
import { load, fixtureFetch } from "./harness.mjs";
import { listenJson, collectJson, collectEmptyJson, listenManyJson } from "./fixtures.mjs";

const COOKIE = { cookie: "ywkey=abc; ywguid=guid-1" };

const routes = {
  "/api/user/getListenHistory?pageSize=20&pageIndex=1": listenJson,
  "/api/user/getCollectList?pageSize=20&pageIndex=1": collectJson,
  "/api/front/getFrontCategories": JSON.stringify({ code: 200, data: [] }),
};

const { api, storage } = await load({ fetch: fixtureFetch(routes), storage: COOKIE });

// 我的书架：收听 + 收藏两段，卡片带最新一集和上次收听时间
const shelf = await api.browse({ page: "shelf" });
assert.equal(shelf.title, "我的书架");
assert.equal(shelf.sections.length, 2);
const [listen, collect] = shelf.sections;
assert.equal(listen.title, "我的收听");
assert.equal(listen.albums.length, 2);
assert.equal(listen.albums[0].name, "黎明医生");
assert.match(listen.albums[0].description, /最新 第481集 大结局/);
assert.match(listen.albums[0].description, /上次收听 11月15日/);
assert.equal(collect.title, "我的收藏");
assert.equal(collect.albums[0].name, "美食供应商");
assert.match(collect.albums[0].description, /收藏于 11月15日/);

// 收藏是空的（站点回 20002）不该报错，只是少一段
const routesEmpty = { ...routes, "/api/user/getCollectList?pageSize=20&pageIndex=1": collectEmptyJson };
const loaded = await load({ fetch: fixtureFetch(routesEmpty), storage: COOKIE });
const partial = await loaded.api.browse({ page: "shelf" });
assert.equal(partial.sections.length, 1, "空收藏只剩收听这一段");
assert.equal(partial.sections[0].title, "我的收听");

// 两段都空：给一个「书架还是空的」入口，别给空列表
const routesBothEmpty = {
  "/api/user/getListenHistory?pageSize=20&pageIndex=1": JSON.stringify({ code: 200, data: { pageIndex: 1, total: 0, bookInfo: [] } }),
  "/api/user/getCollectList?pageSize=20&pageIndex=1": collectEmptyJson,
  "/api/front/getFrontCategories": JSON.stringify({ code: 200, data: [{ categoryId: 1, name: "原创小说", subCategories: [] }] }),
};
const emptyLoad = await load({ fetch: fixtureFetch(routesBothEmpty), storage: COOKIE });
const empty = await emptyLoad.api.browse({ page: "shelf" });
assert.equal(empty.sections[0].title, "书架还是空的");
assert.equal(empty.sections[0].links[0].page, "cats");

// 没登录：直接要登录，不去请求接口
const anon = await load({ fetch: async (url) => { throw new Error("不该请求 " + url); } });
const denied = await anon.api.browse({ page: "shelf" }).catch((e) => e);
assert.equal(denied.code, "signIn");

// 翻页
const many = await load({
  fetch: fixtureFetch({ "/api/user/getListenHistory?pageSize=20&pageIndex=1": listenManyJson }),
  storage: COOKIE,
});
const page1 = await many.api.browse({ page: "shelf:listen" });
assert.equal(page1.sections[0].morePage, "shelf:listen:2");
assert.match(page1.subtitle, /45|1 本/);
assert.equal(storage.cookie, COOKIE.cookie, "Cookie 原样留在本机");

console.log("shelf ok");
