# Overcast for MyGo Music

English | [中文](README.zh-CN.md)

Listen to the podcasts you subscribe to in Overcast, in [MyGo Music](https://github.com/egoist/mygo-music). Sign in to Overcast once and your subscriptions come over. Episodes play straight from RSS, and new shows come from the Apple Podcasts directory.

## Install

[Install in MyGo Music](mygo-music://install-plugin?repo=YeeYeung/mygo-music-overcast)

Or open MyGo Music → Settings → Plugins → `+` and paste:

```text
https://github.com/YeeYeung/mygo-music-overcast
```

Needs MyGo Music 0.1.8 or later. The plugin asks for network access to any host, because feed and audio addresses can't be known ahead of time.

## Use

1. Switch to the Overcast source and sign in from the account menu at the bottom left. Overcast's own sign-in page opens in a window of its own.
2. Your subscriptions are imported right after, in seconds.
3. Shows you subscribe to in Overcast later: account menu → My Page → Sync now.

| | |
| --- | --- |
| Subscriptions | Imported from Overcast. You can also paste an RSS address, an Apple Podcasts link or an overcast.fm link into the search box and subscribe from there. |
| Search | The Podcasts tab searches the Apple Podcasts directory; the Songs tab searches episodes of your subscriptions. |
| Show pages | Every episode, paged in published order. |
| Latest episodes | Newest episodes across all subscriptions. |
| Playback | Audio plays natively from the feed's enclosure, no ffmpeg. MyGo's on-device captions work on episodes. |
| My Page | Continue listening, liked episodes, the shows you listen to most, recently added, Sync now. |

## Not supported

- Listening progress, playlists or stars synced with Overcast. Overcast has no public API.
- Writing subscriptions back to Overcast. Unsubscribing here leaves Overcast alone.
- Downloads, chapters, comments.

## Privacy

- Only the Overcast session cookie is stored, never the password. Signing out removes it.
- Subscriptions, likes, history and the feed cache live in the plugin's local storage.
- Full feed addresses are kept out of logs and error messages.

## Develop

```bash
node --test test/
```

One `index.js`, nothing to build. Tests drive the plugin with a fake `host` and `fetch`.

## License

MIT. Not an official MyGo Music plugin, and not affiliated with Overcast.
