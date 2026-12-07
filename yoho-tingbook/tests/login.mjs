import assert from "node:assert/strict";
import { load, fixtureFetch } from "./harness.mjs";
import { userJson } from "./fixtures.mjs";

const AUTH = "ywkey=abc123; ywguid=guid-1";
const routes = { "/api/user/getUserInfo": userJson };

const signInStub = (cookie) => async () => ({ cookie });
const looksLikeUser = (url) => String(url).includes("/api/user/getUserInfo");
const answer = (body, status = 200) =>
  new Response(body, { status, headers: { "content-type": "application/json" } });
const unauthorized = JSON.stringify({ code: 401, msg: "401:请先登录！", data: null });

// 1. 没有 Cookie：弹窗，扫码，拿到 Cookie 验通就算登录
{
  const { api, storage, calls } = await load({ fetch: fixtureFetch(routes), webSignIn: signInStub(AUTH) });

  const me = await api.signIn();
  assert.equal(me.name, "听书的人");
  assert.equal(me.id, "12345678", "id 取 ywGuid");
  assert.equal(me.imageUrl, "https://image.tingbook.com/avatar/123.jpg", "头像取 mediumAvatar");
  assert.equal(storage.cookie, AUTH, "Cookie 落到本机");

  const asked = calls.webSignIn[0];
  assert.match(asked.url, /^https:\/\/passport\.yuewen\.com\//);
  const decoded = decodeURIComponent(asked.url);
  assert.match(decoded, /returnurl=https:\/\/www\.tingbook\.com\/api\/user\/login\?areaId=1/, "回跳参数名是小写 returnurl");
  assert.match(asked.url, /appid=20/);
  assert.match(asked.url, /autotime=15/);
  assert.match(asked.url, /auto=0/, "auto 要关掉，别让窗口里残留的通行证登录态自动进站停到阅文安全页");
  assert.match(asked.url, /tab=weixin/, "窗口要直接停在微信扫码面板");
  assert.equal(asked.cookiesOf, "https://www.tingbook.com/");
  assert.equal(JSON.stringify(asked.until), JSON.stringify(["ywkey", "ywguid"]));
}

// 2. 设置里贴过 Cookie：先验，能用就直接登，不弹窗，并把它落到本机
{
  const { api, storage, calls } = await load({ fetch: fixtureFetch(routes), settings: { cookie: AUTH } });
  const me = await api.signIn();
  assert.equal(me.name, "听书的人");
  assert.equal(calls.webSignIn.length, 0, "已经能用就不该再弹窗");
  assert.equal(storage.cookie, AUTH);
}

// 3. 本机那条过期了：照样弹窗，扫码换新的
{
  let hits = 0;
  const { api, storage } = await load({
    fetch: async (url) => {
      if (!looksLikeUser(url)) throw new Error("unexpected " + url);
      hits += 1;
      return answer(hits === 1 ? unauthorized : userJson);
    },
    storage: { cookie: "ywkey=old; ywguid=g0" },
    webSignIn: signInStub(AUTH),
  });
  const me = await api.signIn();
  assert.equal(me.name, "听书的人");
  assert.equal(storage.cookie, AUTH, "换成扫码拿到的新的");
}

// 4. 窗口关得太早：Cookie 里没有 ywkey，别硬塞
{
  const { api, storage } = await load({
    fetch: fixtureFetch(routes),
    webSignIn: signInStub("appid=20; areaid=1"),
  });
  const e = await api.signIn().catch((x) => x);
  assert.equal(e.code, "setup");
  assert.match(e.message, /窗口关得太早/);
  assert.equal(storage.cookie, undefined);
}

// 5. 扫码完站点不认：不留坏 Cookie
{
  const { api, storage } = await load({
    fetch: fixtureFetch({ "/api/user/getUserInfo": unauthorized }),
    webSignIn: signInStub("ywkey=abc; ywguid=guid-1"),
  });
  const e = await api.signIn().catch((x) => x);
  assert.equal(e.code, "signIn");
  assert.match(e.message, /再试一次/);
  assert.equal(storage.cookie, undefined);
}

// 6. 站点慢半拍：头两次 401，第三次认了，也算登录成功
{
  let n = 0;
  const { api } = await load({
    fetch: async (url) => {
      if (!looksLikeUser(url)) throw new Error("unexpected " + url);
      n += 1;
      return answer(n < 3 ? unauthorized : userJson);
    },
    webSignIn: signInStub(AUTH),
  });
  const me = await api.signIn();
  assert.equal(me.name, "听书的人");
}

// 7. 用户关掉了窗口
{
  const { api } = await load({
    fetch: fixtureFetch({}),
    webSignIn: async () => {
      throw new Error("窗口被关了");
    },
  });
  const e = await api.signIn().catch((x) => x);
  assert.equal(e.code, "setup");
  assert.match(e.message, /Cookie/);
}

// 8. account：没 Cookie 回 null；Cookie 过期回 null 并清掉；有效就回昵称
{
  const { api } = await load({ fetch: fixtureFetch({}) });
  assert.equal(await api.account(), null);
}
{
  const { api, storage } = await load({
    fetch: fixtureFetch({ "/api/user/getUserInfo": unauthorized }),
    storage: { cookie: "ywkey=dead" },
  });
  assert.equal(await api.account(), null);
  assert.equal(storage.cookie, undefined, "过期的删掉，别每页白等一次");
}
{
  const { api } = await load({ fetch: fixtureFetch(routes), storage: { cookie: AUTH } });
  assert.equal((await api.account()).name, "听书的人");
}

// 9. 登出：设置里那条也别再捡回来
{
  const { api, storage } = await load({
    fetch: fixtureFetch(routes),
    storage: { cookie: AUTH },
    settings: { cookie: AUTH },
  });
  api.signOut();
  assert.equal(storage.cookie, undefined);
  assert.equal(await api.account(), null, "登出之后再点账号不该还是那个人");
}

console.log("login ok");
