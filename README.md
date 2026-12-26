<p align="center"><strong>简体中文</strong> · <a href="README.en.md">English</a></p>

# 苏乡冲顶 · 江苏家乡弹幕赛

**「江苏的朋友都在哪儿？」** 发一句 `加昆山`，一只小猫就会举着昆山的队旗跑上云栈道。江宁追到身后，下一条 `金龙` 能帮谁反超？

[![苏乡冲顶动画，昆山、江宁和广陵在云栈道上争夺榜首。点击试玩](media/banner.webp)](https://wind127.github.io/jiangsu-rush/)

<p align="center">
  <strong><a href="https://wind127.github.io/jiangsu-rush/">立即试玩</a></strong>　·　
  <strong><a href="https://github.com/wind127/jiangsu-rush/releases/latest/download/JiangsuRush-Windows-x64.zip">下载 Windows 便携版</a></strong>　·　
  <a href="https://github.com/wind127/jiangsu-rush/releases/latest/download/JiangsuRush-demo.mp4">看 15 秒竖屏实录</a>
</p>

给**直播主播、同乡会主持人和社群活动组织者**做的互动小游戏。观众报家乡，程序自动分队、计分、排榜。主持人不用在弹幕里翻名字，也不用一边控场一边改表格。

- **抖音暖场**　在本机填房间号，让观众用弹幕选队。用 OBS 播出 9∶16 赛场，自己看榜单和互动计数。[看直播接入实图](guide/DYHUB.md)
- **现场联谊**　电脑开一局，同一 Wi-Fi 下的朋友扫码就能上场。手机不用装应用。
- **江苏德比**　比 13 座城市，或细分到 95 个区县。南京和徐州都有鼓楼区，系统会请你写清城市。

## 快速开始

**想先玩一下？** [打开网页](https://wind127.github.io/jiangsu-rush/)，点「发送」加入昆山，再点「金龙」。点「单机开赛」可从零开一局。在线版在当前标签页运行，多人同场和直播接入请用本机版。

**Windows x64 免安装版**　[下载 ZIP](https://github.com/wind127/jiangsu-rush/releases/latest/download/JiangsuRush-Windows-x64.zip)，[核对校验和](https://github.com/wind127/jiangsu-rush/releases/latest)，完整解压到一个固定目录。双击 **`创建桌面快捷方式.cmd`**，以后双击桌面上的 **苏乡冲顶**，在自动打开的主持台输入抖音房间号并按回车。等到「已订阅」后点「正式开赛」。

也可以直接从解压目录启动。选一种方式即可。

| 双击 | 接下来做什么 |
| --- | --- |
| `启动.cmd` | 打开[本机主持台](http://127.0.0.1:3210/)，单机彩排 |
| `手机同场.cmd` | 在主持台点「手机助力」，请同一 Wi-Fi 下的朋友扫码 |
| **`直播联动.cmd`** | 自带 DyHub。填本人或已获授权的抖音房间号，点「连接直播间」，再点「正式开赛」。结束后双击 `停止联动.cmd` |

联动需要本机 Chrome 或 Edge。第三方工具 DyHub 通过网页接收互动，未附带平台授权。已用合成消息验证，真实账号和房间尚未实测。开播前请先[按图彩排](guide/DYHUB.md)。

**一键部署 Prompt**　复制给能运行终端的 AI 助手。

```text
在本机启动 https://github.com/wind127/jiangsu-rush，验证 /health，给我主持台和 OBS 地址。
```

**Windows 直播联动 Prompt**

```text
校验并解压 https://github.com/wind127/jiangsu-rush 最新 Windows 包，创建桌面快捷方式，启动联动并返回主持台地址，不登录、不进房。
```

**从源码启动**　需要 Git 和 Node.js 22.13 或更高版本。核心玩法无需安装依赖、数据库或平台账号。

```sh
git clone https://github.com/wind127/jiangsu-rush.git
cd jiangsu-rush
node server.mjs
```

| 想做什么 | 怎么做 |
| --- | --- |
| 主持一场比赛 | 打开 [主持台](http://127.0.0.1:3210/)，点「正式开赛」，选区县或城市、30 秒到 10 分钟。需要连开可勾选自动下一局 |
| 直播或投影 | 在同机 OBS 新建浏览器源，填 `http://127.0.0.1:3210/stage.html`，宽 1080、高 1920。普通投影点「投屏赛场」 |
| 让手机加入 | 启动时用 `node server.mjs --lan`。只在可信局域网分享邀请，重启后重新扫码 |
| 接入抖音 | 已在本机运行 DyHub 可直接点「直播接入」，也可[构建并启动联动版](guide/DYHUB.md) |
| 接入其他事件源 | `node server.mjs --bridge` 可接入 [blivechat 插件、抖音直播伴侣授权消息和本机 HTTP 接口](guide/INTEGRATIONS.md) |

OBS 浏览器源只显示画面。普通模式端口占用可用 `--port 3211`，联动版会自动换端口，以启动窗口为准。按 `Ctrl+C` 停止。进行中的比赛随服务停止，已结算的战绩保存在本机。

## 试着主持一局

![左侧是观众看到的赛场，右侧主持台能选队、放道具、暂停和查榜](media/studio.webp)

> “昆山先上了！江宁的朋友发个「加江宁」，再来一句「加油」，就够放锦鲤了。还剩十秒，谁能守住第一？”

| 手机选队和助力 | 95 队同场的最后 8 秒 | 结算与领奖 |
| :---: | :---: | :---: |
| <img src="media/phone.webp" alt="手机上选中江宁队，显示名次、云气和道具" height="330"> | <img src="media/sprint.webp" alt="昆山两连胜，95 队参赛，冲刺提示没有挡住队旗" height="330"> | <img src="media/podium.webp" alt="一场两队比赛结算，昆山以 800 米夺冠" height="330"> |

1. **入队**　区县赛发 `加昆山`、`加南京鼓楼` 或 `加徐州鼓楼`。城市赛发 `加苏州`，也能用区县名加入所属城市。再次发地名可以换队。
2. **助力**　入队和 `加油` 各前进 100 米，攒 1 点云气，最多 6 点。每人每 0.8 秒可行动一次。2 点换锦鲤或冰封，3 点用纸鸢或祥云，6 点召唤金龙。全部道具都能免费获得。
3. **争冠**　队伍自动跑，每秒 6 米。时间到按整米数排位，同分时先登场的队伍胜。栈道按名次和差距缩放，最多同时展示 11 面队旗，优先显示领先队伍和刚获助力的队伍。完整名次可在主持台查询。

演示局会自动助力，成绩不入纪录。正式局没有模拟观众，主持人可直接使用道具，助力照常计分。区县赛和城市赛分别记录最高成绩、连胜和最近五局冠军。

## 评测与改进

在一次 95 队并列测试中，第二和第三名的队旗在弯道重叠。调整旗帜位置、跑者间距和反超动作后，重新跑了同一批样本。原始记录和复现步骤见[评测报告](guide/EVALUATION.md)。

| 实测项目 | 本次结果 |
| --- | ---: |
| 地名识别 / 误入队 | 786 条正例全对，581 条反例零误入 |
| 独立模型对照计分、排名和动作结果 | 198,870 次对照，0 处差异 |
| 旗帜互相遮挡 | 从 1 / 52,096 降到 0 / 52,096 |
| 本机 8 并发事件请求 | 400 条全部入账，往返 p95 为 14.69 毫秒 |
| 95 个模拟观众通过本机私有 IPv4 地址收榜 | 9,025 行最终排名全部一致，6 批更新最慢 276 毫秒 |
| Chromium、Firefox、WebKit | 每个内核各通过 43 项本地浏览器检查 |
| DyHub 离线回放 | 95 队，190 条有效事件计分，190 条重发被过滤。三个浏览器内核各通过 15 项联动检查 |
| 真实计时彩排 | 30 秒、95 队、97 次有效助力，结束后锁分 |

演示素材使用模拟事件。浏览器联调和本机协议测试未连接真实直播账号。运行 `npm test` 和 `npm run eval` 可复核核心规则与量化指标，完整环境见[复测说明](guide/EVALUATION.md#如何复测)。

[项目目标](guide/PLAN.md) · [开源项目调研与江苏区划来源](guide/RESEARCH.md) · [直播接入](guide/INTEGRATIONS.md) · [素材与许可](guide/ART.md) · [便携版构建](guide/RELEASE.md) · [MIT](LICENSE)
