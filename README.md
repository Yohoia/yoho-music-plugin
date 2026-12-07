# Yoho Music Plugins

[Yoho Music](https://github.com/Yohoia/yoho-music) 的插件仓库：19 个经宿主实测可加载、可运行的音源插件源码，以及每次发布自动打包的 ZIP 与索引。

- 插件源码：`yoho-<名称>/`（`plugin.json` 与入口文件在目录根部）
- 打包脚本：`scripts/build-registry.mjs`（Node 18+，无 npm 依赖，调用系统 `zip` 与 Node `crypto`）
- 索引文件：[`index.json`](./index.json)
- 详细清单与来源：[`PLUGINS-INVENTORY.md`](./PLUGINS-INVENTORY.md)

## 安装

1. 打开 Yoho Music 的「插件」页，从 Release 下载要装的插件 ZIP：`yoho-<id>-v<version>.zip`。
2. 点「+」选择**从 ZIP 安装**，选中下载好的文件；确认权限后即可启用。

ZIP 根目录直接是 `plugin.json` 与入口文件，不需要再解压套一层目录。`index.json` 中的 `downloadUrl` 指向同一份文件，供自动化或后续版本的插件市场使用。

> 本仓库是多插件仓库，一个 Release 里放 19 个 ZIP。请按单个插件下载后「从 ZIP 安装」；若把仓库地址填进「从仓库安装」，应用只会取其中一个资产，无法指定要装哪个。

## 插件列表

按常用程度排序。分类为 `domestic`（国内音乐平台）、`global`（海外音乐平台）、`podcast`（播客 / 电台 / 听书）。

| # | 插件 | 目录 | 版本 | 分类 | 说明 |
|---:|---|---|---|---|---|
| 1 | 网易云音乐 | `yoho-netease` | 0.1.14 | domestic | 网易云音乐音源连接器 |
| 2 | QQ 音乐 | `yoho-qqmusic` | 0.3.0 | domestic | QQ 音乐音源连接器 |
| 3 | 哔哩哔哩 | `yoho-bilibili` | 0.5.0 | domestic | 哔哩哔哩音频与播客连接器 |
| 4 | 酷狗音乐 | `yoho-kugou` | 1.6.0 | domestic | 酷狗音乐音源连接器 |
| 5 | 波点音乐 | `yoho-bodian` | 0.3.3 | domestic | 波点音乐音源连接器 |
| 6 | 酷我音乐 | `yoho-kuwo` | 1.4.1 | domestic | 酷我音乐音源连接器 |
| 7 | 咪咕音乐 | `yoho-migu` | 0.2.4 | domestic | 咪咕音乐音源连接器 |
| 8 | 千千音乐 | `yoho-qianqian` | 1.0.0 | domestic | 千千音乐音源连接器 |
| 9 | YouTube Music | `yoho-youtube-music` | 0.1.1 | global | YouTube Music 音源连接器 |
| 10 | Spotify | `yoho-spotify` | 0.1.0 | global | Spotify 音源连接器（借 YouTube 音源播放） |
| 11 | 小宇宙 | `yoho-xiaoyuzhou` | 0.1.1 | podcast | 小宇宙播客连接器 |
| 12 | 喜马拉雅 | `yoho-ximalaya` | 0.1.4 | podcast | 喜马拉雅音频与播客连接器 |
| 13 | 蜻蜓 FM | `yoho-qingting` | 1.7.0 | podcast | 蜻蜓 FM 广播与播客连接器 |
| 14 | 猫耳 FM | `yoho-missevan` | 1.1.1 | podcast | 猫耳 FM 音频与声剧连接器 |
| 15 | 天方听书 | `yoho-tingbook` | 1.2.0 | podcast | 天方听书有声书连接器 |
| 16 | 懒人听书 | `yoho-lrts` | 1.2.0 | podcast | 懒人听书有声书连接器 |
| 17 | Overcast | `yoho-overcast` | 0.1.0 | podcast | Overcast 播客连接器 |
| 18 | Pocket Casts | `yoho-pocketcasts` | 0.1.2 | podcast | Pocket Casts 播客连接器 |
| 19 | RoamDial 电台 | `yoho-radio` | 0.1.0 | podcast | RoamDial 网络电台连接器 |

部分插件需要本机工具：哔哩哔哩、蜻蜓 FM、Pocket Casts 的 HE-AAC 转码需要 `ffmpeg`；YouTube Music 需要 `ffmpeg`、`yt-dlp` 与 `deno`／`node`／`bun` 之一；Spotify 需要 `ffmpeg`、`yt-dlp` 与同一组 JS 运行时。首次用到时应用会请求进程授权，拒绝后仅对应播放能力不可用。

## index.json

- Raw：<https://raw.githubusercontent.com/Yohoia/yoho-music-plugin/main/index.json>
- jsDelivr：<https://cdn.jsdelivr.net/gh/Yohoia/yoho-music-plugin@main/index.json>

```jsonc
{
  "schemaVersion": 1,
  "releaseTag": "plugins-v1",
  "updatedAt": "2026-12-08T00:00:00.000Z",
  "plugins": [
    {
      "id": "yoho-netease",
      "name": "网易云音乐",
      "version": "0.1.14",
      "description": "网易云音乐音源连接器",
      "category": "domestic",
      "minAppVersion": "0.1.21",
      "license": "AGPL-3.0-only",
      "downloadUrl": "https://github.com/Yohoia/yoho-music-plugin/releases/download/plugins-v1/yoho-netease-v0.1.14.zip",
      "sha256": "…",
      "size": 48196,
      "permissions": { "network": ["music.163.com", "…"] },
      "navigationCount": 5
    }
  ]
}
```

| 字段 | 含义 |
|---|---|
| `schemaVersion` | 索引结构版本，当前为 1 |
| `releaseTag` | 该索引对应的 Release 标签 |
| `updatedAt` | 插件内容最后一次变化的时间（内容不变时重建不会改动） |
| `id` / `name` / `version` | 插件标识、显示名、版本 |
| `description` / `category` | 中文说明与分类（`domestic` / `global` / `podcast`） |
| `minAppVersion` | 需要的最低 Yoho Music 版本 |
| `license` | SPDX 许可标识；`Proprietary` 表示上游未提供 LICENSE |
| `downloadUrl` | 对应 ZIP 的 Release 下载地址 |
| `sha256` / `size` | ZIP 的 SHA-256 与字节数，安装前应校验 |
| `permissions` | 插件声明的网络域与可执行程序 |
| `navigationCount` | 插件在侧边栏添加的导航项数量 |

## 构建

```sh
node scripts/build-registry.mjs
```

它会扫描根目录下所有 `yoho-*/plugin.json`，为每个插件生成 `dist/<id>-v<version>.zip`（根目录直接包含 `plugin.json` 与入口文件，不含 `.git`、`.github`、`node_modules`、`.DS_Store` 与嵌套 ZIP），并重写 `index.json`。打包是确定性的：文件按名排序、时间戳统一，同一平台重复构建得到相同字节与相同 `sha256`。

不同平台的 `zip` 会写入各自的头字段，压缩内容相同但字节与 `sha256` 可能不同。因此**官方 Release 与 `index.json` 以 CI（Linux）构建为准**：本地构建用于打包预览与校验，双方不一致时工作流会在发布时重新生成并提交 `index.json`，索引与资产始终对应。

可选参数：

```sh
node scripts/build-registry.mjs --release-tag plugins-v1 --repo Yohoia/yoho-music-plugin
node scripts/build-registry.mjs --verify   # 校验 index.json 与 dist/ 内的 ZIP 是否一致
```

新增插件时，需要在脚本顶部的 `PLUGINS` 表里补上中文 `description`、`category` 与 `license`，否则构建会明确报错（也可用 `--allow-unlisted` 以回退元数据构建）。

`dist/` 不入库：ZIP 只作为 Release 资产发布，仓库里保留源码与 `index.json`。

## 发布

`.github/workflows/publish-plugins.yml` 在 `main` 上改动 `yoho-*/`、脚本或工作流时自动运行，也可在 Actions 页手动触发（可指定标签，默认 `plugins-v1`）。它会：

1. 构建全部 ZIP 与 `index.json`，校验索引哈希与 ZIP 一致；
2. 若 `index.json` 有变化，提交回 `main`；
3. 创建或更新 Release，上传全部 ZIP，并删除本次构建中已不存在的旧资产。

日常发布只需推送改动，让工作流完成打包与索引；也可在 Actions 页手动触发。确实需要在本机直接发版时，用下面的命令，并让 `index.json` 与上传的 ZIP 出自同一次构建：

```sh
node scripts/build-registry.mjs --notes release-notes.md
node scripts/build-registry.mjs --verify
git add -A && git commit -m "chore: rebuild registry"
git push
gh release create plugins-v1 dist/*.zip --repo Yohoia/yoho-music-plugin \
  --title "Yoho Music Plugins v1" \
  --notes "Initial registry release with 19 verified Yoho Music plugins."
```

## 许可与免责

- 各插件保留其上游许可：`yoho-spotify`、`yoho-qqmusic`、`yoho-ximalaya`、`yoho-netease` 为 AGPL-3.0；`yoho-bilibili`、`yoho-bodian`、`yoho-kugou`、`yoho-overcast`、`yoho-pocketcasts`、`yoho-tingbook`、`yoho-xiaoyuzhou` 为 MIT。
- 上游未提供 LICENSE 的插件（如 `yoho-kuwo`、`yoho-migu`、`yoho-qianqian`、`yoho-youtube-music`、`yoho-qingting`、`yoho-missevan`、`yoho-lrts`、`yoho-radio`）默认保留所有权利，本仓库不额外授予任何权利，请仅作个人学习与自用。
- 本仓库本身不附带额外许可。
- 插件仅调用各平台公开接口，不收集、不上传听歌数据；登录凭据（Cookie、Token）只保存在本机插件数据目录。各平台名称与商标归其所有者，本项目与它们无关联。
- 使用插件可能违反部分平台的服务条款，请自行评估风险并遵守当地法律。
