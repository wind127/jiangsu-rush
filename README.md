# Jiangsu Rush · A hometown race powered by chat

**English** · [简体中文](README.zh-CN.md) · **[Race now](https://wind127.github.io/jiangsu-rush/)** · [15-second gameplay](https://github.com/wind127/jiangsu-rush/releases/latest/download/JiangsuRush-demo.mp4) · [Quick start](#quick-start) · [Windows x64](#windows-and-douyin)

**Type `加昆山` and a cat carrying Kunshan’s flag joins the race.** Streamers and reunion hosts can turn a flood of hometown names into a live leaderboard for 13 cities or 95 county-level teams in Jiangsu. The game handles team assignments and scoring while you call the race.

[![The host desk with 加昆山 in the chat box and Kunshan leading Jiangning and Guangling. Click for the race animation.](media/studio.webp)](media/banner-en.webp)

## Quick start

**One-line setup prompt** for a local AI assistant

```text
Run https://github.com/wind127/jiangsu-rush locally in solo mode, verify that /health returns "ok":true and both the host desk and OBS stage load, then return their URLs without connecting to a live room.
```

[Try the browser demo](https://wind127.github.io/jiangsu-rush/). Click **发送** (Send) to join Kunshan, then **金龙** (Dragon) for a boost. The interface and chat commands are in Chinese. This demo runs in one tab. Click **单机开赛** to start a fresh solo round.

**Host locally** with Git and Node.js 22.13+. No npm install or platform account needed.

```sh
git clone --depth 1 https://github.com/wind127/jiangsu-rush.git
cd jiangsu-rush
node server.mjs
```

When [health](http://127.0.0.1:3210/health) returns `"ok":true`, open the [host desk](http://127.0.0.1:3210/) and [vertical stage](http://127.0.0.1:3210/stage.html). On the host desk, send `加昆山` and click **金龙**. Look for **昆山市 · 金龙 +1200 米**. Use the stage URL in OBS. Press Ctrl+C to stop.

## Windows and Douyin

**Rehearse solo on Windows x64.** [Download the ZIP](https://github.com/wind127/jiangsu-rush/releases/latest/download/JiangsuRush-Windows-x64.zip), verify the [checksum for that release](https://github.com/wind127/jiangsu-rush/releases/latest) and extract the entire archive to a permanent folder. Double-click **`启动.cmd`** and open the [host desk](http://127.0.0.1:3210/). Send `加昆山`, then click **金龙**. You need no platform account or room number. Press **Ctrl+C** in the server window to stop before switching modes.

**Phones on the same Wi-Fi.** Launch **`手机同场.cmd`** and click **手机助力** (Phone support) on the host desk. Share the QR code only with guests on a trusted network.

**Douyin on Windows.** Launch **`直播联动.cmd`**. For a desktop shortcut, run `创建桌面快捷方式.cmd` once, then double-click **苏乡冲顶**. Enter the number of a room you own or have permission to use. Press Enter or click **连接直播间** (Connect). Wait for **已订阅** (Subscribed), then choose **正式开赛** (Start a scored round). Run `停止联动.cmd` to exit both services.

The bundled third-party DyHub reader needs Chrome or Edge. Platform authorization is separate. Only synthetic messages have been tested. [Rehearse before going live](guide/DYHUB.md).

## Choose a setup

| Goal | Instructions |
| --- | --- |
| Host a round | Open the [host desk](http://127.0.0.1:3210/), click 正式开赛, choose 区县赛 (county-level teams) or 城市赛 (cities), select 30 seconds to 10 minutes and press 开始比赛 |
| Show the race | On the same computer, add an OBS Browser Source at `http://127.0.0.1:3210/stage.html` and set its size to 1080 × 1920. For a projector click 投屏赛场 |
| Invite phones | Start with `node server.mjs --lan`. Share the invitation only on trusted Wi-Fi. Each restart generates a new invitation |
| Receive Douyin chat | Choose 直播接入 if DyHub already runs locally, or [build the paired edition](guide/DYHUB.md) |
| Connect other sources | Use `node server.mjs --bridge` for the optional [blivechat plugin, authorized Douyin companion input or HTTP API](guide/INTEGRATIONS.md) |

OBS displays the stage. No platform permissions are bundled. Use `--port 3211` in standalone mode if the default port is busy. The paired launcher selects available ports automatically. Press `Ctrl+C` to stop. Completed records stay local. An active round ends when you stop the service.

## Host a round

[View the host desk at full size](media/studio.webp) · [Watch the race animation](media/banner-en.webp)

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
