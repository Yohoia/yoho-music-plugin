// 真站点联调：需要能直连 www.tingbook.com 的网络。
// 不登录也能跑完除播放外的部分；播放会明确报 signIn。
import { load } from "./harness.mjs";

// 想验带登录的部分：把 Cookie 放进环境变量 TB_COOKIE 再跑，别写进文件。
const { api } = await load(process.env.TB_COOKIE ? { settings: { cookie: process.env.TB_COOKIE } } : {});

const home = await api.home();
console.log("home:", home.sections.map((s) => `${s.title}(${s.albums?.length ?? s.links?.length ?? 0})`).join(" "));

const t0 = Date.now();
const a = await api.album({ id: "168447222771501" });
const withDur = a.tracks.filter((x) => x.duration > 0);
console.log("album:", a.album.name, "| tracks", a.tracks.length, "| 带时长", withDur.length, "| 用时", Date.now() - t0, "ms");
console.log("前几集:", a.tracks.slice(0, 3).map((x) => `${x.id}=${x.name}=${Math.round(x.duration / 1000)}s`).join(" | "));

const cat = await api.browse({ page: "category:2:13" });
console.log("分类 评书:", cat.title, "|", cat.subtitle, "|", cat.sections[0].albums.length, "本，more", cat.sections[0].morePage);

const rank = await api.browse({ page: "rank:1" });
console.log("新书榜:", rank.sections[0].albums.length, "本，more", rank.sections[0].morePage);

console.log("联想 鬼:", JSON.stringify(await api.suggest({ query: "鬼" })));

const s = await api.stream({ id: a.tracks[0].id }).catch((e) => e);
if (s.code) {
  console.log("stream:", s.code, "|", s.message);
} else {
  console.log("stream:", s.type, "|", new URL(s.url).host, "| size", s.size, "| headers", Object.keys(s.headers).join(","));
  const head = await fetch(s.url, { headers: { ...s.headers, range: "bytes=0-1023" } });
  console.log("音频取头:", head.status, head.headers.get("content-type"), "| 字节", (await head.arrayBuffer()).byteLength);
}
if (process.env.TB_COOKIE) {
  const me = await api.account().catch((e) => e);
  console.log("account:", me && me.name ? me.name + " / " + me.id : me.code + " " + me.message);
}

const q = await api.search({ query: "鬼吹灯", kind: "albums", offset: 0 }).catch((e) => e);
console.log("search:", q.code || `${q.albums.length} 本`, "|", q.message || "");
