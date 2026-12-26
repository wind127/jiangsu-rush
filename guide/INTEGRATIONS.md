# 从主持台到直播间

想在抖音房间里用弹幕选队，先看 [Windows 直播联动与 DyHub 接入](DYHUB.md)。现场活动可用[手机同场](#手机同场)。下面也介绍已有授权程序如何接入本机事件接口。OBS 浏览器源负责显示画面。

## 开播前试一局

1. 本机启动后，用浏览器打开 [主持台](http://127.0.0.1:3210/)。先在演示局点「发送」和「金龙」检查画面。
2. 点「复制 OBS 地址」。按 [OBS 浏览器源说明](https://obsproject.com/kb/browser-source)新增浏览器源，关闭「本地文件」，URL 填 `http://127.0.0.1:3210/stage.html`，宽 1080、高 1920。OBS 和比赛服务在同一台电脑上运行。普通投影直接点「投屏赛场」。
3. 点「正式开赛」，第一次可以选 30 秒。先由两人分别加入昆山、江宁，再发「加油」。正式局不加模拟分。主持人的助力会直接计入，请在开赛前说明是否使用。
4. 让主持台留在自己的屏幕，投屏页只显示比赛。若在直播间展示邀请，注意场外观众无法通过本地 Wi-Fi 入场。赛场页不输出声音，主持台可选择开启提示音。

改端口时给启动命令加 `--port 3211`，其他网址和转发端口也用 3211。重启会中止未结束的比赛，请先结算。

## 手机同场

在可信的活动 Wi-Fi 下，双击便携包里的 `手机同场.cmd` 或运行 `node server.mjs --lan`。电脑浏览器仍打开上面的本机主持台，点「手机助力」。手机扫二维码即可选队，无需注册。扫码后如果显示演示局，主持人点「正式开赛」，新局开始后重新选队。

- 有多个地址时，选和现场手机在同一网络的网卡。若手机打不开，检查是否连到访客网络、是否启用了设备隔离、系统防火墙是否允许专用网络上的该程序。不要关闭防火墙。
- 默认只监听本机。`--lan` 开启 IPv4 局域网访问，主持操作仍限本机。活动链接包含随机邀请，重启后失效，只分享给现场观众。同网设备可读公共赛况，助力须携带邀请。
- 局域网使用明文 HTTP。不要配置公网端口转发、反向代理或隧道。邀请与浏览器标识只适合熟人活动，无法验证一个人只用一台设备。
- 断网后页面会尝试重连。浏览器允许本地存储时，刷新同一标签页可恢复本局队伍。服务端最多同时维护 150 条赛况流，包括主持台和投屏页。此上限不代表实际可带动的设备数。

## 接入直播事件

以下两种适配器随源码提供。先在源码目录启动服务，再打开另一终端操作。`--lan` 和 `--bridge` 可以一起用。

```sh
node server.mjs --bridge
```

打开主持台，点「正式开赛」。只有进行中的正式局接收事件。每位观众先发 `加昆山` 选队，间隔至少 0.8 秒再发 `加油` 或 `锦鲤`。演示、暂停和结算期间不计分。

### B 站和 blivechat

面向已能在 [blivechat](https://github.com/xfgryujk/blivechat) 看到获授权消息的用户。按其[插件文档](https://github.com/xfgryujk/blivechat/wiki/插件系统)和 [v1.10.4 SDK](https://github.com/xfgryujk/blivechat/tree/v1.10.4/blcsdk/blcsdk)实现。需要系统能找到 `node`，两个程序在同一台电脑上运行。

1. 至少运行过一次本地版 blivechat，确认有 `data` 目录。用自己的安装路径与真实直播间号替换下方示例。短号需换成实际房间号。
2. 在本项目源码目录执行以下两行。只有此适配器需要可选依赖 `ws`。

```sh
npm ci --omit=dev --ignore-scripts
node adapters/install-blivechat.mjs "./blivechat" 123456
```

3. 安装器在指定目录内新建 `data/plugins/jiangsu-rush`，已有同名目录会退出，不会覆盖。生成的 `run.mjs` 引用本地源码位置，请保持路径不变。自定义端口可作为房间号后的第三个参数。
4. 重启 blivechat，确认已启用「苏乡冲顶」插件，使用「通过服务器转发消息」，让弹幕页保持连接。目标房间发 `加昆山`，确认主持台出现队伍。断开插件后可在插件页重新启用。

插件使用宿主分配的 `BLC_PORT` 和 `BLC_TOKEN` 连接本机 WebSocket。只处理指定房间的文字弹幕和礼物，忽略插件发言、镜像弹幕、礼物弹幕和表情。没有平台登录步骤。上游未提供稳定观众编号或事件编号时跳过该条。

### 抖音直播伴侣事件

本节只适用于已有授权程序的标准输入适配器。请先了解平台的[互动玩法接入条件](https://developer.open-douyin.com/docs/resource/zh-CN/interaction/introduction/live-play/)和[直播伴侣开发指南](https://developer.open-douyin.com/docs/resource/zh-CN/live-interactive-tools/development/tutorial/live-tool-guide)。项目不包含平台审核资格、直播伴侣插件安装包或管道 SDK。要按房间号接收互动，请单独使用 [DyHub](DYHUB.md)，避免两个来源重复计分。

在源码目录执行 `node adapters/douyin.mjs`，非默认端口可追加端口号。把已授权程序收到的 `OPEN_LIVE_DATA` 事件以 UTF-8 JSON 逐行写入进程的标准输入，一行一个事件。也可以手动粘贴这条虚构消息，按回车测试。

```json
{"type":"event","eventName":"OPEN_LIVE_DATA","params":{"payload":[{"msg_type_str":"live_comment","msg_id":"try-1","sec_open_id":"guest-1","content":"加昆山"}]}}
```

应返回 `{"processed":1,"outcomes":["accepted"]}`。原样再发会得到 `duplicate`。更改 `msg_id` 并沿用同一 `sec_open_id`，可给同一支队发 `加油`。非比赛评论不转发。`not_live` 表示没有进行中的正式局。

### 自定义事件源

本机程序先 `GET /health` 取得当前 `round`，确认 `demo` 为 `false`、`status` 为 `running`。发送 `POST /api/events`，请求头为 `Content-Type: application/json` 及 `Authorization: Bearer <本机密钥>`。请求体不超过 4096 字节。每条事件带以下字段。

| 字段 | 值 |
| --- | --- |
| `round` | 本局编号。重试沿用原编号，不要把上局消息改投新局 |
| `id` | 本局唯一事件号，最多 128 个字符。重试必须相同 |
| `actor` | 稳定的匿名参与者编号，最多 100 个字符。切勿使用手机号或姓名 |
| `kind` | `chat` 另带 `text`。`gift` 另带 `item`。`like` 和 `follow` 无需附加值 |

Node.js 示例可在项目根目录保存为 `try.mjs`，启动正式局后运行 `node try.mjs`。它只打印处理结果。

```js
import { randomUUID } from 'node:crypto'
import { localRelay } from './adapters/events.mjs'

const send = localRelay({ port: 3210 })
console.log(await send([{ id: randomUUID(), actor: 'example', kind: 'chat', text: '加昆山' }]))
```

| 输入 | 计分规则 |
| --- | --- |
| 加入或加油 | 100 米，云气加一，上限六点。换队保留云气 |
| 点赞 | 每条有效事件 30 米，云气加一。忽略合并数量 |
| 关注 | 200 米，每位参与者每局一次。取消关注无效 |
| 礼物 | 两个适配器将每条有效礼物事件转成一次锦鲤，忽略价格与数量。自定义接口可传 `cheer`、`koi`、`ice`、`kite`、`cloud`、`dragon` |

所有动作需先选队，礼物不扣云气，仍受冷却限制。免费口令可以获得全部道具。两个适配器均未通过真实直播账号试播，协议验证范围见[评测](EVALUATION.md)。

成功的 HTTP 响应也要检查 JSON 中的 `ok`。`duplicate` 表示该事件已计分，`join_first` 要先入队，`charge` 表示云气不足，`cooldown` 附带需等待的毫秒数。HTTP 401 检查密钥，403 检查来源，409 丢弃过期事件，429 降低发送速率。服务端本机接口每秒最多接收 500 次事件请求。blivechat 插件队列最多 500 条，移出队列时会跳过已等待 2.5 秒的消息。

## 数据留在哪里

- `--bridge` 首次运行生成 `.runtime/bridge.key`，适配器从同一个源码目录读取。也可给服务和适配器配置相同的 `RUSH_TOKEN` 环境变量，24 至 128 位随机字母、数字、短横线或下划线。设置该变量也会启用接口。不要在网页、公开截图或命令历史里放入密钥。
- 内置适配器在本机用带密钥的摘要替换事件和参与者编号。计分服务不保存弹幕原文、头像或昵称。`.runtime/scores.json` 保存各模式的冠军、米数、队伍数、助力次数、连胜、最高纪录和最近五局摘要。活动身份与去重信息只保留在当局内存中。
- 单机试玩将已结算的战绩保存在当前浏览器。本机版使用本地文件。比赛服务和其他直播软件各自管理数据，启用上游软件前请单独核对其设置。
