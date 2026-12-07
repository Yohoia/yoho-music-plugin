# 天方听书 for MyGo Music

在 [MyGo Music](https://github.com/egoist/mygo-music) 里听天方听书（tingbook.com，阅文集团）的有声书：首页推荐、两级分类、新书榜、畅销榜，以及登录后的「我的书架」（我的收听 + 我的收藏）。

一本书就是一张专辑，一集就是一首曲目；播放用站点自己给的直链（`node.tingbook.com` 的 mp3），只在线收听、不下载。与天方听书、阅文集团官方无关，用的是网页端接口，站点改版时可能失效。详见 [DISCLAIMER.md](DISCLAIMER.md)。

## 安装

1. 安装插件：点这个链接 [mygo-music://install-plugin?repo=hhym/mygo-music-tingbook-plugin](mygo-music://install-plugin?repo=hhym/mygo-music-tingbook-plugin)，或在「设置 → 插件 → +」里粘贴 `https://github.com/hhym/mygo-music-tingbook-plugin`。
2. 需要 MyGo Music **0.1.20** 及以上（用到了 `host.webSignIn` 与 `requestHeaders`）。

也可以直接下 [Releases](https://github.com/hhym/mygo-music-tingbook-plugin/releases) 里的 `tingbook-<版本>.zip`，解压到插件目录（Windows：`%USERPROFILE%\.hulu-music\plugins\tingbook\`，macOS / Linux：`~/.hulu-music/plugins/tingbook/`）再重启。

## 登录：微信扫码

站点的音频直链接口不登录直接回 `401:请先登录！`，所以「听」必须有账号。站点用的是**阅文通行证**，插件按这个顺序来：

1. **先认已有的 Cookie**。本机存过、或「设置 → 插件 → 天方听书 → Cookie」里贴过，就先拿它问一次 `/api/user/getUserInfo`；认了就直接登进去（顺手把设置里那条落到本机，之后不再依赖设置），不弹窗口。
2. **没 Cookie 或已过期才弹窗**。`host.webSignIn` 打开 `passport.yuewen.com`，参数照抄站点自己那一次调用：`appid=20&areaid=1&auto=0&autotime=15&ticket=1&unionShow=0&target=top&tab=weixin&returnurl=…`，回跳参数是**小写的 `returnurl`**（写成 `returnUrl` 通行证不认，扫完落回它的默认页，本站一个 Cookie 都种不上）。
   - `auto=0`：不让窗口里残留的登录态自动进站。否则那个登录态一旦被风控，窗口会停在「阅文安全」账号安全页，永远等不到 `ywkey`。
   - `tab=weixin`：窗口一打开就是「微信登录」面板，不用在三个 tab 里自己点。
3. **等 `ywkey`、`ywguid` 落地**。两个都出现窗口才关，返回 `{cookie}`。
4. **校验最多三次**。站点刚种下 Cookie 时 `getUserInfo` 偶尔还 401，间隔 400ms 再问，三次都不认才判失败并清掉本地 Cookie。
5. **失败分支分得开**：窗口没走完 → `setup`「登录窗口没走完」；关太快、Cookie 里没有 `ywkey` → `setup`「窗口关得太早」（并提示如果停在「阅文安全」就先在窗口里退出那个通行证）；站点不认 → `signIn`「扫码完成了但站点没认这个登录」。

**退路**：窗口登录走不通时，自己在浏览器登录 tingbook.com，把 Cookie 整条粘到设置里的 Cookie 框，再点一次「登录」，第 1 步会替你验通并存好。

`account()` 未登录或 Cookie 已失效都返回 `null`，失效那条会当场清掉；`signOut()` 只清本机 Cookie，不动站点会话，并且**在这次运行里不再读设置里的旧 Cookie**。

## 能做什么

- **首页**：编辑推荐、新书榜，再按站点推荐位取两块分类推荐，最后是全部分类入口。
- **分类浏览**：站点两级分类，父分类进子分类列表，子分类进书目，一页 20 本，能翻到尾页。
- **榜单**：新书榜、畅销榜，各能一直翻到没有更多为止。
- **我的书架**：登录后读「我的收听」和「我的收藏」，一页 20 本，卡片带最新更新和上次收听 / 收藏时间，各自能翻页；没登录直接提示扫码，书架空着时给「从分类里找书」的入口，不报错。
- **专辑**：一本书就是整本的章节目录（《黎明医生》481 集一页取完，约 0.85 秒），每集带站点给的时长，点任意一集直接播。
- **搜索**：站点的搜索接口当前恒 500（见下），插件会明说「搜索现在没响应」，让你从分类或榜单找书；搜索框联想词仍然可用，来自站点热搜。
- **播放**：`stream` 直链，mp3、公开可读、支持 Range 续读；音频地址不需要 Cookie，插件也不会把登录 Cookie 递给 CDN。

## 站点实情（决定了实现方式）

Vue SPA，页面不装数据，全部走同站 `/api/`（GET，回 `{code:200,msg:"成功",data:…}`）：

| 用途 | 接口 |
| --- | --- |
| 分类树 | `/api/front/getFrontCategories` |
| 首页推荐 | `/api/front/getFrontCoverRecommend?type=1\|2\|3` |
| 榜单 | `/api/front/getFrontRank?type=1\|2&pageIndex=0` |
| 分类书目 | `/api/book/getAudioBooksByCategory?categoryId=&subCategoryId=&pageSize=20&pageIndex=1` |
| 书详情 | `/api/book/getAudioBookDetailByBookId?bookId=` |
| 章节 | `/api/chapter/getChaptersByBookId?bookId=&pageSize=100&pageIndex=1` |
| 音频直链 | `/api/chapter/getAudioByChapter?chapterId=&bookId=`（要登录，且两个参数缺一不可） |
| 热搜 / 搜索 | `/api/search/getSearchHotKey`、`/api/search/relevantSearch?searchKey=`（搜索现挂） |
| 我的信息 | `/api/user/getUserInfo`（未登录 401） |
| 我的收听 | `/api/user/getListenHistory?pageSize=20&pageIndex=1` |
| 我的收藏 | `/api/user/getCollectList?pageSize=20&pageIndex=1`（空书架回 `20002`） |

四个坑：

- **音频接口要两个 id**。`getAudioByChapter` 只给 `chapterId` 会回 `403「参数错误」`（未登录是 401），必须同时给 `bookId`。所以 track id 写成 `<bookId>:<chapterId>`，播放时拆开一起送。
- **`chapterId` / `bookId` 超过 JS 安全整数**。`chapterId` 是 17 位，直接 `JSON.parse` 会把末几位改掉（播放就串集）。插件在 `parseJson()` 里先把 `id / chapterId / bookId / lastChapterId / dubActorId` 里 ≥16 位的整数包成字符串再 parse。
- **封面不带 Referer 回 403**。封面在 `image.tingbook.com`，裸取 `403 Forbidden`，带 `Referer: https://www.tingbook.com/` 才 `200 image/jpeg`。所以 `plugin.json` 里配了 `requestHeaders` 让应用替插件取图时带上，否则卡片全是灰块。音频 `node.tingbook.com` 不要 Referer。
- **搜索接口是坏的**。`searchKey` 是正确参数名（缺分页参数回 400），参数齐了回 500；换 `key/keyword/search/type` 各种变体都是 400/500，POST 405。这是站点自己的毛病，插件不硬顶，转成 `unavailable` 并给出说明。

时长站点直接给（`audioDuration`，秒），不用自己量；`fileSize` 单位不确定，插件不回传 `size`。

## 开发

```bash
node --check index.js          # 语法
npm test                       # 离线：清单自检 + 页面 + 播放 + 登录 + 书架（node:vm 桩宿主，无网络）
TB_COOKIE="ywkey=…; ywguid=…" npm run test:live   # 真站联调
```

- `tests/harness.mjs` 用 `node:vm` 的 `SourceTextModule` 加载插件，`storage` / `webSignIn` 可注入，与宿主行为一致。
- `tests/manifest.mjs` 校验清单字段、网络权限、`requestHeaders` 与文案条目。
- `tests/pages.mjs` 覆盖首页分区、分类两级、榜单翻页、专辑 481 集的 id 与毫秒时长；`tests/stream.mjs` 覆盖未登录报 `signIn`、带 Cookie 取 `cosUrl`、会员集 403、搜索 500；`tests/login.mjs` 覆盖扫码登录与三种失败分支；`tests/shelf.mjs` 覆盖书架两段合并、空收藏、空书架、未登录、翻页。

## 变更

- 1.2.0：加「我的书架」（我的收听 + 我的收藏，`opts.soft` 处理站点 `20002`）。
- 1.1.1：修封面 403（`requestHeaders` 带 Referer）；登录窗口 `auto=0` + `tab=weixin`，直接出扫码面板。
- 1.1.0：重做登录（`returnurl` 小写、扫码后校验重试、三种失败分开报）；`signOut` 不再回头捡设置里的旧 Cookie。
- 1.0.1：修播放（`bookId` + `chapterId` 缺一不可，track id 改成 `<bookId>:<chapterId>`）；网络权限补 `*.tingbook.com`；账号字段按真实返回改。
- 1.0.0：首版。

## 免责声明

本插件是第三方插件，与 MyGo Music 官方、与天方听书 / 阅文集团均无隶属或合作关系。插件只是把网页端本来就可见的内容换个界面展示：只做在线收听、不下载、不转存、不破解、不绕付费、不绕 DRM；需要登录或会员的内容照站点规则来。登录用的 Cookie 只存在你本机的插件数据里，不上传。音频与封面版权归站点及其权利人所有；站点改版会让解析失效，不承诺可用性；使用后果自负，请自行确认当地法规与站点条款。权利人若认为侵权，开 Issue 说明，维护者会核实后下架或修改。完整文本见 [DISCLAIMER.md](DISCLAIMER.md)。

## License

MIT
