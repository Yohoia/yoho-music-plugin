# Yoho Music 插件清单（PLUGINS-INVENTORY）

- 整理时间：2026-12-07（CST）
- 最近更新：2026-12-08（CST）剔除 2 个功能不合规插件（`yoho-ajmide`、`yoho-yunting`），修复 4 处清单告警，新增打包脚本与公开 Release 发布流程；插件数由 21 调整为 **19**
- 根目录：`/Users/yohoia/Desktop/Yohoia/yoho-music-plugin/`
- 插件目录：`yoho-<名称>/`（直接位于根目录，共 19 个）
- 来源：按 `/tmp/yoho-plugins-survey/report.md` 的「最高星去重主推表」逐仓 `git clone --depth 1`；可用性依据 `/tmp/yoho-plugins-audit/report.md` 的真实宿主审计
- 总计：**19 个可正常加载运行的插件**（原 21 个，移除 2 个功能阻断项），19 个 id 全局唯一
- 目录内均无 `.git`；原有 LICENSE 文件全部保留；19 个插件均未在 `plugin.json` 声明 `icon` 字段（因此无缺失图标）

## 一、本次处理说明

1. **剔除不合规插件（2 个）**：按审计结论，两个插件存在宿主契约或运行时阻断错误，已整体删除目录，不再收录：
   - `yoho-ajmide`（阿基米德）：`stations` / `stationNext` / `recent` / `playlists` 返回结构不符合宿主 `[]music.Station`、`[]music.Track`、`[]music.Playlist` 的解码要求，`isLiked` 返回布尔值而宿主要 `map[string]bool`；`like` / `saveAlbum` 忽略 `{id,on}` 语义。
   - `yoho-yunting`（云听）：默认 Tracks 搜索对缓存对象调用数组方法，必现 `cachedTracks(...).filter is not a function`；`savePlaylist` / `followArtist` 为空函数仍被宿主当作可用能力。
2. **清单告警修复（4 处）**：
   - `yoho-bilibili/plugin.json`：`permissions.network` 补充 `bili2233.cn`，短链接不再被宿主拒绝（`b23.tv` 与 `bili2233.cn` 同一正则分支）。
   - `yoho-qqmusic/plugin.json` 与 `yoho-qqmusic/dist/plugin.json`：`settings.loginMethod` 补充 `"type": "select"`，登录方式由文本输入改为下拉选择。
   - `yoho-spotify/plugin.json`：`settings.spDc` 补充 `"type": "password"`，会话 Cookie 改为密码框。
   - `yoho-youtube-music/plugin.json`：`permissions.process` 参照 `yoho-spotify` 补齐 `deno`、`node`、`bun` 及 `/opt/homebrew/bin`、`/usr/local/bin` 固定路径；代码在 yt-dlp 回退时探测这三个运行时，此前均被进程许可拒绝。
3. **清单命名**：每个 `plugin.json` 的 `id` 与目录名一致；`yoho-qqmusic/dist/plugin.json`（构建产物内的第二份清单）同步维护。
4. **未改动功能代码**：未改动任何平台 API 域名、User-Agent、cookies、运行时变量或本地存储 key（例如 `qqmusic.auth.v1`、`overcast` 账户 id 等均保持原样）。
5. **文档**：各插件内部 README / DISCLAIMER / docs 仍保留 upstream 仓库名与旧安装链接，不影响插件加载；本仓库顶层 README 与索引已按 19 个插件重新整理。

## 二、插件清单

可用性图例：✅ 入口与清单通过宿主 `Load` 校验，可直接加载。19 个插件均为 ✅。

### 国内主流音乐平台（8）

| 目录 | id | 原仓库 | 版本 | 协议状态 | 可用性 | 异常 / 提醒 |
| --- | --- | --- | --- | --- | --- | --- |
| yoho-netease | yoho-netease | sogud/mygo-music-netease | 0.1.14 | AGPL-3.0（LICENSE 已保留） | ✅ | 部分曲目接口返回 -460 属已知限制，插件内有重试 |
| yoho-qqmusic | yoho-qqmusic | Amamiya23/mygo-music-qq-plugin | 0.3.0 | AGPL-3.0（LICENSE 已保留） | ✅ | `main=dist/index.js`，已随仓库提供 `dist/`；`helpForText` 无对应宿主字段，已改用 `select` |
| yoho-bilibili | yoho-bilibili | GentleM4dman/mygo-music-bilibili | 0.5.0 | MIT（LICENSE 已保留） | ✅ | 播放依赖本机 `ffmpeg`；已补 `bili2233.cn` 短链授权 |
| yoho-kugou | yoho-kugou | bitbyte404/mygo-music-kugou-lite | 1.6.0 | GitHub 标记 NOASSERTION，实际 LICENSE 为 MIT 文本 | ✅ | 可选的 MV 扩展（`trackMVs` / `mvStream`）当前宿主无调用入口，音频能力正常 |
| yoho-bodian | yoho-bodian | amqsy/mygo-music-bodian | 0.3.3 | MIT（LICENSE 已保留） | ✅ | — |
| yoho-kuwo | yoho-kuwo | hhym/mygo-music-kuwo-plugin | 1.4.1 | 无 LICENSE（默认保留所有权利） | ✅ | 不可再分发/商用 |
| yoho-qianqian | yoho-qianqian | hhym/mygo-music-qianqian-plugin | 1.0.0 | 无 LICENSE（默认保留所有权利） | ✅ | 歌单项 `list` 图标在当前宿主回退为默认音符；不可再分发 |
| yoho-migu | yoho-migu | Maker-World/MygoMusicMigu | 0.2.4 | 无 LICENSE（默认保留所有权利） | ✅ | 不可再分发/商用 |

### 海外主流音乐平台（2）

| 目录 | id | 原仓库 | 版本 | 协议状态 | 可用性 | 异常 / 提醒 |
| --- | --- | --- | --- | --- | --- | --- |
| yoho-youtube-music | yoho-youtube-music | egoist/mygo-music-youtube-music | 0.1.1 | 无 LICENSE（默认保留所有权利） | ✅ | 依赖 `ffmpeg` + `yt-dlp` + JS 运行时（Deno/Node/Bun，已补进程授权）；不可再分发 |
| yoho-spotify | yoho-spotify | r0k1s-i/mygotify | 0.1.0 | AGPL-3.0（LICENSE 已保留） | ✅ | 播放链路依赖 YouTube Music；需 `ffmpeg`/`yt-dlp`/`deno` 或 `node`/`bun`；`spDc` 已改为密码框 |

### 播客 / 电台 / 听书（9）

| 目录 | id | 原仓库 | 版本 | 协议状态 | 可用性 | 异常 / 提醒 |
| --- | --- | --- | --- | --- | --- | --- |
| yoho-xiaoyuzhou | yoho-xiaoyuzhou | shensl4499/mygo-music-xiaoyuzhou | 0.1.1 | GitHub 标记 NOASSERTION，实际 LICENSE 为 MIT 文本 | ✅ | — |
| yoho-ximalaya | yoho-ximalaya | specialhua/mygo-ximalaya | 0.1.4 | AGPL-3.0（LICENSE 已保留） | ✅ | — |
| yoho-qingting | yoho-qingting | hhym/mygo-music-qingtingfm-main | 1.7.0 | 无 LICENSE（默认保留所有权利） | ✅ | HE-AAC 需本机 `ffmpeg` 转码；自定义 `ffmpegPath` 需命中清单路径；不可再分发 |
| yoho-missevan | yoho-missevan | hhym/mygo-music-missevan-plugin | 1.1.1 | 无 LICENSE（默认保留所有权利） | ✅ | 部分单曲为 Widevine 加密 HLS，插件不支持解密（可选用蜻蜓 FM 同名回退） |
| yoho-tingbook | yoho-tingbook | hhym/mygo-music-tingbook-plugin | 1.2.0 | MIT（LICENSE 已保留） | ✅ | 清单自检 `tests/manifest.mjs` 已通过 |
| yoho-lrts | yoho-lrts | hhym/mygo-music-lrts-plugin | 1.2.0 | 无 LICENSE（默认保留所有权利） | ✅ | 5 个导航图标在当前宿主回退为默认音符；不可再分发 |
| yoho-overcast | yoho-overcast | YeeYeung/mygo-music-overcast | 0.1.0 | MIT（LICENSE 已保留） | ✅ | `permissions.network: ["*"]` 权限较宽，安装时注意；清单自检已通过 |
| yoho-pocketcasts | yoho-pocketcasts | louisgreen0726/mygo-music-pocket-casts | 0.1.2 | MIT（LICENSE 已保留） | ✅ | HE-AAC 单集需本机 `ffmpeg`；`scripts/install-dev.ps1` 仍指向旧宿主数据目录；smoke 测试 3/3 通过 |
| yoho-radio | yoho-radio | GYRYEZ/mygo-music-roamdial | 0.1.0 | 无 LICENSE（默认保留所有权利） | ✅ | 封面随包较大（约 5 MB 源码）；不可再分发 |

## 三、打包与发布

- 打包脚本：`scripts/build-registry.mjs`（Node 18+，无 npm 依赖，调用系统 `zip` 与 Node `crypto`）。
  - 扫描根目录 `yoho-*/plugin.json`，生成 `dist/<id>-v<version>.zip`，ZIP 根目录直接是 `plugin.json` 与入口文件；
  - 排除 `.git`、`.github`、`node_modules`、`.DS_Store` 与嵌套 ZIP；文件按名排序、时间戳统一，构建可复现；
  - 生成根目录 `index.json`（`schemaVersion` / `releaseTag` / `updatedAt` / `plugins[]`，含中文说明、分类、`sha256`、`size`、`downloadUrl`、`permissions`、`navigationCount`）；
  - `--verify` 校验索引与 ZIP 一致；`--notes <file>` 生成 Release 说明。
- 工作流：`.github/workflows/publish-plugins.yml`，推送 `yoho-*/`、脚本、清单或索引变更时自动执行，也可手动触发；构建 → 校验 → 有变化时提交 `index.json` → 创建/更新 Release 并上传全部 ZIP（同时清理已不存在的旧资产）。
- `dist/` 不入库（见 `.gitignore`），ZIP 仅作为 Release 资产发布；仓库内保留源码与 `index.json`。

## 四、异常 / 未完善项

1. **10 个插件无任何 LICENSE**（kuwo / qianqian / migu / youtube-music / qingting / missevan / lrts / radio）：默认保留所有权利，**不可 fork、改名再分发或商用**；本仓库公开发布仅为了方便安装与更新，不构成额外授权。
2. **两个 NOASSERTION 实为 MIT 文本**（kugou / xiaoyuzhou）：LICENSE 文件已保留，但 GitHub 识别失败，使用前建议人工复核第三方署名条款。
3. **外部运行依赖**：bilibili / qingting / pocketcasts 需要 `ffmpeg`；youtube-music 需要 `ffmpeg` + `yt-dlp` + JS 运行时；spotify 需要 `ffmpeg` / `yt-dlp` / `deno` 或 `node`/`bun`。缺失时对应播放能力会报错。
4. **少量非阻断告警仍未处理**（不影响加载）：kugou 的 MV 扩展无宿主入口、qianqian 与 lrts 的部分导航图标回退为默认音符、missevan 的清单 `description` 宿主不消费、overcast 使用任意网络主机权限、pocketcasts 的开发安装脚本路径过时、qingting 的自定义 `ffmpegPath` 限制未在界面说明。
5. **文档未全量改名**：各插件 README/DISCLAIMER/docs 仍保留 upstream 仓库名、`mygo-music://install-plugin?repo=...` 链接及旧数据目录名，不影响插件加载；如需彻底品牌化，建议后续单独做文档批处理。

## 五、校验记录

对 19 个目录逐个执行：

- `plugin.json` 可被解析为合法 JSON（全部通过）；
- `id` 与目录名一致且 19 个全局唯一；
- `name`、`version`、`main` 字段存在；`main` 指向的入口文件存在且为 ESM 可解析；
- 使用宿主 `main`（`d607d2f`）的 `internal/plugin.Load` 对 19 个目录逐一实测：**19/19 清单解析与入口编译通过**；
- 将 `dist/` 中 19 个 ZIP 逐一解压后再走宿主 `Load`：**19/19 通过**，`id`、`version`、`navigationCount` 与 `index.json` 一致；
- `scripts/build-registry.mjs --verify`：`index.json` 中 19 条记录的 `sha256`、`size` 与 `dist/*.zip` 全部一致，无多余或缺失归档；
- 重复构建两次：`index.json` 与全部 ZIP 的哈希不变（可复现构建）；
- 权限核对：`yoho-youtube-music` 的 `deno`/`node`/`bun` 经 PATH、`/opt/homebrew/bin`、`/usr/local/bin` 均可授权，任意绝对路径仍被拒；`yoho-bilibili` 的 `bili2233.cn` 已进入网络白名单。
