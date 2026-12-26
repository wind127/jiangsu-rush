<p align="center"><a href="README.md">简体中文</a> · <strong>English</strong></p>

# Jiangsu Rush · A hometown race powered by chat

**Where in Jiangsu are you from?** Type `加昆山` to put a cat carrying Kunshan’s flag on the mountain trail. Jiangning is close behind. Who gets the next dragon boost?

[![Jiangsu Rush in motion. Kunshan, Jiangning and Guangling race along a winding boardwalk. Click to play.](media/banner-en.webp)](https://wind127.github.io/jiangsu-rush/)

<p align="center">
  <strong><a href="https://wind127.github.io/jiangsu-rush/">Play in your browser</a></strong> ·
  <strong><a href="https://github.com/wind127/jiangsu-rush/releases/latest/download/JiangsuRush-Windows-x64.zip">Get the Windows build</a></strong> ·
  <a href="https://github.com/wind127/jiangsu-rush/releases/latest/download/JiangsuRush-demo.mp4">Watch 15 seconds of gameplay</a>
</p>

A party game for **streamers, reunion hosts and community organizers**. Players name their hometown. The game groups them into teams, tracks the scores and announces the winner, so you can host without counting chat messages or editing a spreadsheet.

- **On stream** — Connect a Douyin room through local DyHub. Show the 9:16 stage in OBS and keep the controls and full standings on your screen. [See the setup](guide/DYHUB.md)
- **In the room** — Friends on the same Wi-Fi scan a QR code and play in a mobile browser. No app or account needed.
- **Across Jiangsu** — Race as 13 cities or 95 county-level teams. Nanjing and Xuzhou both have a Gulou district. The game asks players to specify which one they mean.

## Quick start

The game UI and chat commands are in Chinese. **[Try the demo](https://wind127.github.io/jiangsu-rush/)** by clicking 发送 (send), then 金龙 (dragon). Click 单机开赛 to start from zero. The online version runs in one tab. Use the local edition for a shared race, OBS or live chat.

**Windows x64** — [Download the ZIP](https://github.com/wind127/jiangsu-rush/releases/latest/download/JiangsuRush-Windows-x64.zip), extract it in full and double-click `启动.cmd`. Open the [host desk](http://127.0.0.1:3210/). For a Wi-Fi event, launch `手机同场.cmd` instead and click 手机助力 to show the QR code. [Release notes and checksums](https://github.com/wind127/jiangsu-rush/releases/latest)

**Douyin on Windows** — Keep the extracted folder in a permanent location. Run **`创建桌面快捷方式.cmd`** once. Double-click **苏乡冲顶** on the desktop to open the room field, or launch `直播联动.cmd` directly. Enter the number of a room you own or have permission to use, press Enter and start a scored round with 正式开赛. Run `停止联动.cmd` to exit both services. The bundled third-party DyHub reader needs Chrome or Edge. It has been tested with synthetic messages only. Rehearse with your own account before going live. [Setup and screenshots](guide/DYHUB.md)

**One-line deployment prompt** for an AI assistant with terminal access

```text
Run https://github.com/wind127/jiangsu-rush locally, check /health and give me the host and OBS URLs.
```

**Windows streaming prompt**

```text
Verify and extract the latest Windows bundle from https://github.com/wind127/jiangsu-rush. Create a desktop shortcut, start the host and DyHub, and return the host URL without signing in or joining a room.
```

**From source** — Git and Node.js 22.13+ are enough to host a race. The core game requires no package installation or database.

```sh
git clone https://github.com/wind127/jiangsu-rush.git
cd jiangsu-rush
node server.mjs
```

| Goal | Instructions |
| --- | --- |
| Host a round | Open the [host desk](http://127.0.0.1:3210/), click 正式开赛, choose 区县赛 (county-level teams) or 城市赛 (cities), select 30 seconds to 10 minutes and press 开始比赛 |
| Show the race | On the same computer, add an OBS Browser Source at `http://127.0.0.1:3210/stage.html` and set its size to 1080 × 1920. For a projector click 投屏赛场 |
| Invite phones | Start with `node server.mjs --lan`. Share the invitation only on trusted Wi-Fi. Each restart generates a new invitation |
| Receive Douyin chat | Choose 直播接入 if DyHub already runs locally, or [build the paired edition](guide/DYHUB.md) |
| Connect other sources | Use `node server.mjs --bridge` for the optional [blivechat plugin, authorized Douyin companion input or HTTP API](guide/INTEGRATIONS.md) |

OBS displays the stage. No platform permissions are bundled. Use `--port 3211` in standalone mode if the default port is busy. The paired launcher selects available ports automatically. Press `Ctrl+C` to stop. Completed records stay local. An active round ends when you stop the service.

## Host a round

![The host desk shows a vertical stage, chat input, six actions and a live leaderboard.](media/studio.webp)

| Phone controls | Eight seconds left, 95 teams | A two-team finish |
| :---: | :---: | :---: |
| <img src="media/phone.webp" alt="Cheer for Jiangning on a phone" height="330"> | <img src="media/sprint.webp" alt="Kunshan leads as the final countdown begins" height="330"> | <img src="media/podium.webp" alt="Kunshan wins a two-team race with 800 meters" height="330"> |

1. **Join a team.** Use `加昆山` for Kunshan, `加南京鼓楼` for Nanjing’s Gulou or `加徐州鼓楼` for Xuzhou’s. In city mode use `加苏州` for Suzhou. Sending a new place name switches teams.
2. **Cheer and boost.** Joining or typing `加油` adds 100 meters and one charge, up to six. Spectators can act every 0.8 seconds. Two charges buy a koi or a freeze, three buy a kite or cloud, and six summon a dragon. Every power is available for free.
3. **Beat the clock.** Teams run at 6 m/s. Whole meters at the bell determine the winner. The earlier entrant wins ties. The camera fits the field to the trail and shows up to 11 teams, prioritizing leaders and recent boosts. Click 完整榜单 for all standings.

The demo uses simulated actions and writes no records. Live rounds start empty. Host actions count towards the score and cost no charge. The two modes keep separate records, streaks and the last five winners.

## What we measured

A 95-way tie exposed a flag collision on a bend. After revising label placement, spacing and overtakes, we ran the same samples again. See the [evaluation report](guide/EVALUATION.md) for methodology and raw data.

| Test | Observed result |
| --- | ---: |
| Place recognition | 786 correct matches, 0 false joins out of 581 negative samples |
| Actions, scoring and ranks against an independent model | 0 discrepancies across 198,870 comparisons |
| Overlapping flags | From 1 in 52,096 to 0 in 52,096 |
| Local HTTP requests, concurrency 8 | 400 of 400 credited, 14.69 ms p95 round trip |
| 95 simulated viewers using one computer’s private IPv4 address | All 9,025 final ranking rows matched. Slowest of six updates took 276 ms |
| Chromium, Firefox and WebKit | 43 local browser checks passed on each engine |
| Offline DyHub tests | 95 teams, 190 actions scored, 190 duplicates ignored. Each browser engine passed 15 additional checks |
| Wall-clock rehearsal | 30 seconds, 95 teams, 97 actions, scores locked at the bell |

The screenshots and clips use simulated events. Browser and protocol tests ran locally with fixtures. No real streaming accounts were connected. Run `npm test` and `npm run eval` for local checks. See the [full test setup](guide/EVALUATION.md#如何复测) for browser and adapter tests.

[Project goals](guide/PLAN.md) · [Research and data sources](guide/RESEARCH.md) · [Integrations](guide/INTEGRATIONS.md) · [Art and licenses](guide/ART.md) · [Windows packaging](guide/RELEASE.md) · [MIT](LICENSE)
