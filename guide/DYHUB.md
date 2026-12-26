# 抖音直播间里，怎样让一条「加昆山」跑上赛道？

[下载 Windows x64 联动包](https://github.com/wind127/jiangsu-rush/releases/latest/download/JiangsuRush-Windows-x64.zip) · [版本与校验和](https://github.com/wind127/jiangsu-rush/releases/latest) · [评测记录](EVALUATION.md) · [English](#english)

适合能在电脑上打开本人或已获授权直播间的主持人。游戏和第三方工具 [DyHub](https://github.com/ymstar/dyhub) 都在本机运行。DyHub 通过独立浏览器接收网页互动，没有抖音官方接入资格或稳定性保证。请遵守平台规则、做好观众告知，用自己的房间先排练。下面两张图用本地模拟消息拍摄，示例房间号为虚构。尚未用真实账号或直播间实测。

## 开一局 30 秒的彩排

1. 完整解压，确认已安装 Chrome 或 Edge。双击 `创建桌面快捷方式.cmd`，再双击桌面上的 **苏乡冲顶**。也可以直接双击 **`直播联动.cmd`**。启动时不登录、不进房。程序会自动打开[主持台](http://127.0.0.1:3210/?live)，遇到冲突会换用空闲端口。
2. 在「直播接入」填房间号，或粘贴地址栏中以 `https://live.douyin.com/` 开头的完整网址。按回车或点「连接直播间」。只取房间号，不解析分享口令或短链。
3. 看到「已订阅」后，关掉面板，点「正式开赛」，选区县赛、30 秒。请观众发 **`加昆山`**，等一秒再发 **`加油`**。演示局只验收消息，不计入正式成绩。
4. 在「直播接入」查看「接收中」和计数，观众应能在赛道上看到昆山队旗。再请另一人发 `加江宁`。结算后重新选队，房间订阅可沿用。
5. 主持台点「复制 OBS 地址」，在同机 OBS 新增浏览器源，宽 1080、高 1920。只直播赛场页，避免展示主持台、登录页、邀请码或控制台。

![联动版主持台，示例网址、连接按钮和 DyHub 控制台入口](../media/live-connect.png)

## 快捷方式和更新

桌面图标会启动解压目录内的程序。重复双击会打开同一实例。终端默认最小化，关掉浏览器标签页后仍可从桌面重新打开。快捷方式指向本机文件，不能随 ZIP 分发。要更换解压目录，请先停服、为旧快捷方式改名，再在新目录内创建快捷方式。新目录使用独立的战绩和浏览器配置，旧目录不会被覆盖。

## 何时需要登录

未登录可能收不到礼物或其他互动。需要登录时，在主持台点「停止接收」，到 **DyHub 控制台** 停止所有房间采集，再点「打开抖音登录页」。在专用浏览器中自行完成登录或退出，关掉该窗口后再连接。不要把凭据发给他人或填进游戏。

内置版在 `.runtime/live/data/browser-profile` 保留浏览器数据，普通浏览器的登录不会自动带入。仅将原始发布包分发给别人，勿分享已运行目录。比赛程序用本次进程内的匿名编号区分观众，公共赛况不包含房间号、账号标识、原始弹幕或昵称。DyHub 本机接口会传递原始互动，只在可信的电脑上运行，请勿对外转发端口。

![本地模拟接收，昆山队获得锦鲤，8 条已计分、2 条已忽略、0 条失败](../media/live-receiving.png)

## 怎么计分

| 观众行为 | 比赛动作 |
| --- | --- |
| 区县赛 `加昆山`，城市赛 `加苏州` | 加入或切换到对应队伍，前进 100 米 |
| `加油`，或发道具名称 | 加油前进 100 米，文字道具消耗云气，按普通比赛规则执行 |
| 点赞 | 收到一条有效点赞消息前进 30 米，同一条里聚合多个赞只算一次 |
| 新关注 | 每人每局一次，前进 200 米 |
| 玫瑰、小心心、爱你哟 | 分别触发锦鲤、加油、纸鸢 |
| 人气票、冰雪奇缘、嘉年华 | 分别触发祥云、冰封、金龙 |

- 每局先选队。每人两次有效操作至少间隔 0.8 秒，礼物也受限制。所有道具均可免费使用。**不要按礼物金额承诺分数、奖励或结算**。
- 一组连击按首次识别到的事件处理一次。首条遇到冷却、暂停或未入队，后续同组消息不补分。没有可靠组号时跳过连击追加或结束消息。未知礼物不计。
- 游戏在内存分别保留最近 8,192 个已识别消息标识和 8,192 个连击标识，覆盖断线重连和换局。服务重启或超出窗口后不保证去重。
- 礼物名称可能变化。需要覆盖时在联动目录的 `.runtime/live/dyhub-gifts.json` 写入 JSON，例如 `{"123456":"koi"}`，示例编号请换成实际礼物 ID。可用 `cheer`、`koi`、`kite`、`ice`、`cloud`、`dragon`。停止接收并重新连接后生效。优先按编号匹配，再用默认名称。
- 「已计分」为成功操作，「已忽略」包括重发、无关内容和非正式时段，「处理失败」包括未选队、冷却中等规则拒绝。计数从本次订阅开始，跨局累计。

## 同场、断线与收工

- **手机和直播一起玩**　首次启动时在解压目录的 PowerShell 运行 `.\直播联动.cmd --lan`。只在可信 Wi-Fi 使用。点「手机助力」邀请现场朋友，远程观众发弹幕。手机和直播账号分开计分，不能合并为同一人。
- **本机连接中断**　游戏会在 1、2、4 秒等间隔后重试本机 DyHub 连接，最长间隔 30 秒。房间下播、页面失败或采集停止时，要去控制台确认停采，再手动连接。断线期间不补发。
- **收不到事件**　先看是否正在开播、房间号是否正确、专用登录窗口是否关闭。必要时在 PowerShell 将 `$env:DYHUB_CHROME` 设置为本机浏览器程序的完整路径再启动。网页变化或访问限制也可能导致漏消息。
- **停止**　关掉面板不影响订阅。「停止接收」只切断游戏订阅，换房前也请在 DyHub 控制台点「停止采集」。双击 `停止联动.cmd` 或在启动窗口按 Ctrl+C 可关闭本目录的两项服务。已结算记录在 `.runtime/live`，与普通模式分开保存。

## 已经在使用 Tulip Live 或独立 DyHub

确认本机兼容的 DyHub 已启动且可以通过 WebSocket 订阅房间。直接用 `启动.cmd` 或 `node server.mjs`，点「直播接入」即可。默认连接 `127.0.0.1:8757`，不需要 `--bridge`。如果现有 DyHub 端口不同，先在 PowerShell 设置 `$env:DYHUB_PORT`，再启动游戏。外接模式自定义礼物表位于 `.runtime/dyhub-gifts.json`，登录与停采由原 DyHub 管理。共享同一采集服务时，停采会影响其他订阅者。

如想要独立的一套服务，改用联动脚本。它会在端口被占用时另选端口，保留原来的服务。首次启动时设置 `PORT` 和 `DYHUB_PORT` 可指定首选端口。需要接入直播伴侣授权程序的标准输入或 B 站消息，请看[其他事件源](INTEGRATIONS.md)。不要让两路消息同时转发同一场互动。

## 从源码启动

安装 Git、Node.js 22.13+ 和 npm，在项目根目录运行以下命令。构建从固定提交读取源文件，目标目录必须尚不存在。Windows 自动查找 Chrome 或 Edge，其他系统需指定 `DYHUB_CHROME`。详见[构建说明](RELEASE.md)。

```sh
git clone --no-checkout https://github.com/ymstar/dyhub.git ../dyhub
npm run prepare:dyhub -- ../dyhub vendor/dyhub
npm run live
```

启动后按终端地址访问。需要后台启动且不自动弹出页面，可用 `node live.mjs`。在同一项目目录运行 `npm run live:stop` 可停止配对服务。

## English

Extract the [Windows ZIP](https://github.com/wind127/jiangsu-rush/releases/latest/download/JiangsuRush-Windows-x64.zip) to a permanent folder. Run **`创建桌面快捷方式.cmd`** once, then double-click **苏乡冲顶** on your desktop. You can also run **`直播联动.cmd`** directly. Install Chrome or Edge first. The bundled third-party DyHub reader starts locally and stays idle until you ask it to connect. Use only rooms you own or are authorized to access. The reader depends on the Douyin website and has only been tested with synthetic traffic.

1. In 直播接入, enter the room ID or the full HTTPS URL from the address bar and click 连接直播间. If sign-in is necessary, stop receiving and stop collection in DyHub first. Open the dedicated sign-in window from DyHub 控制台, sign in on Douyin, close the window, then reconnect.
2. Start a scored county round with 正式开赛. Ask a viewer to send `加昆山` and then `加油` a second later. Check the score and the OBS stage. Each like event adds 30 m. A new follow adds 200 m once per player per round. A gift combo can trigger at most one action within the deduplication window. Do not use this for financial settlement.
3. 停止接收 ends the game subscription. Stop collection separately in DyHub or run **`停止联动.cmd`** to stop both services. Never distribute your browser profile or the directory you played from.

Already running a compatible local DyHub? Start `node server.mjs` with `DYHUB_PORT` set to its port (default 8757). Use the host desk to connect. For a separate paired instance, use the source commands above.
