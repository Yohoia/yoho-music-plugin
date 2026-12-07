# Overcast for MyGo Music

[English](README.md) | 中文

在 [MyGo Music](https://github.com/egoist/mygo-music) 里听你在 Overcast 订阅的播客。登录一次 Overcast，订阅自动导入；之后节目直接按 RSS 播放，新节目用 Apple 播客目录搜索。

## 安装

[在 MyGo Music 中安装](mygo-music://install-plugin?repo=YeeYeung/mygo-music-overcast)

或打开 MyGo Music → 设置 → 插件 → `+`，粘贴：

```text
https://github.com/YeeYeung/mygo-music-overcast
```

需要 MyGo Music 0.1.8 或更新版本。插件会申请访问任何网站的权限，因为 RSS 和音频地址无法预知。

## 使用

1. 切到「Overcast」源，点左下角账号菜单登录，会弹出 Overcast 自己的登录页。
2. 登录完成后自动导入全部订阅，几秒内完成。
3. 以后在 Overcast 新订阅了节目：账号菜单 → 我的页面 → 立即同步。

| | |
| --- | --- |
| 订阅 | 从 Overcast 导入；也可以在搜索框粘贴 RSS 地址、Apple Podcasts 链接或 overcast.fm 链接直接订阅。 |
| 搜索 | 「播客」标签搜 Apple 播客目录；「歌曲」标签搜已订阅节目的单集。 |
| 节目页 | 全部单集，按发布顺序分页。 |
| 最新单集 | 所有订阅按发布时间汇总。 |
| 播放 | RSS 里的音频直链由 MyGo 原生播放，不需要 ffmpeg；播客字幕由 MyGo 本机转写。 |
| 我的页面 | 继续收听、收藏单集、常听的节目、最近新增订阅、立即同步。 |

## 不支持

- 与 Overcast 同步收听进度、播放列表或星标。Overcast 没有公开接口。
- 把这里的订阅写回 Overcast；在这里取消订阅不影响 Overcast。
- 下载离线、章节、评论。

## 隐私

- 只保存登录后拿到的 Overcast 会话 cookie，不保存密码。登出即清除。
- 订阅、收藏、历史和 RSS 缓存都在本机插件存储里。
- 日志和错误信息里不会出现完整的订阅源地址。

## 开发

```bash
node --test test/
```

单文件 `index.js`，无构建。测试用假的 `host` 和 `fetch` 驱动。

## 许可证

MIT。本项目不是 MyGo Music 官方插件，也与 Overcast 无关。
