// 清单自检：宿主装插件前会看的那几个字段，别让它们悄悄坏掉。
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { join } from "node:path";

const dir = fileURLToPath(new URL("..", import.meta.url));
const manifest = JSON.parse(await readFile(join(dir, "plugin.json"), "utf8"));
const locales = JSON.parse(await readFile(join(dir, "locales/zh-CN.json"), "utf8"));

assert.equal(manifest.id, "yoho-tingbook");
assert.equal(manifest.main, "index.js");
assert.equal(manifest.playback, "stream");
assert.match(manifest.version, /^1\./);
assert.ok(manifest.minAppVersion >= "0.1.20", "用到 requestHeaders 与 {size} 之后的能力，别低于 0.1.20");

const hosts = manifest.permissions.network;
assert.ok(hosts.includes("www.tingbook.com"), "接口都在 www.tingbook.com");
assert.ok(hosts.includes("*.tingbook.com"), "封面在 image.tingbook.com，音频在 node.tingbook.com，得靠通配");

// 封面不带 referer 会被 image.tingbook.com 回 403，得让应用替我们带上
const imageHeader = (manifest.requestHeaders || []).find((r) => (r.kinds || ["image", "audio"]).includes("image"));
assert.ok(imageHeader, "得有给图片的 requestHeaders");
assert.equal(imageHeader.headers.referer, "https://www.tingbook.com/");
assert.ok(imageHeader.hosts.includes("image.tingbook.com"));

for (const item of manifest.navigation) {
  if (item.title) assert.ok(locales[item.title], `导航标题「${item.title}」要有中文条目`);
}
for (const s of manifest.settings || []) {
  assert.ok(locales[s.label], `设置项「${s.label}」要有中文条目`);
}

console.log("manifest ok");
