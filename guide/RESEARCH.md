# 从直播间到赛场

2026-12-26 通过 GitHub REST API 核对公开仓库的 `stargazers_count` 和 `pushed_at`。下表日期按 UTC，表示仓库最近一次推送，不等于发布日。先看持续维护、使用面广的工具，再补充玩法相近的小项目。Star 用来筛选，具体取舍依据是能否让主持人少装东西、观众更容易参与。

| 项目 | Star | 推送日期 | 借鉴与取舍 |
| --- | ---: | --- | --- |
| [OBS Studio](https://github.com/obsproject/obs-studio) | 81,704 | 12-24 | 按[浏览器源设置](https://obsproject.com/kb/browser-source)提供单独的竖屏 URL，隐藏所有操作与连接信息 |
| [Socket.IO](https://github.com/socketio/socket.io) | 63,313 | 12-18 | 关注重连与状态恢复。这里客户端偶尔发指令，服务器持续发榜单，使用 HTTP + SSE 即可 |
| [PixiJS](https://github.com/pixijs/pixijs) | 49,330 | 12-23 | 静态赛道与动态角色分层，避免每一帧重画栈道。首版使用 Canvas 2D |
| [Phaser](https://github.com/phaserjs/phaser) | 41,181 | 12-10 | 区分游戏时间和渲染时间，不用帧数计分 |
| [Colyseus](https://github.com/colyseus/colyseus) | 7,724 | 12-12 | 正式比赛由服务端统一裁判，手机和投屏端只能提交动作或看结果 |
| [AreaCity](https://github.com/xiangyuecn/AreaCity-JsSpider-StatsGov) | 7,014 | 04-03 | 同名不能作主键，采用六位行政区划代码。仅需江苏，直接核验省民政厅表格 |
| [blivechat](https://github.com/xfgryujk/blivechat) | 2,781 | 08-19 | 借助[现有插件接口](https://github.com/xfgryujk/blivechat/wiki/插件系统)处理获授权的 B 站直播事件，比赛端不接触登录信息 |
| [blivedm](https://github.com/xfgryujk/blivedm) | 1,424 | 08-15 | 区分评论和礼物消息，不把两者都当成加入指令 |
| [Social Stream Ninja](https://github.com/steveseguin/social_stream) | 1,214 | 12-26 | 接入层把平台事件归一化，画面只接收队名和计分结果 |
| [Interactive Live Game Kit](https://github.com/tortoryx/interactive-live-game-kit) | 16 | 09-29 | 用本地输入跑通一局，再接真实直播 |
| [Avatar Arena](https://github.com/abdusalam1/avatar-arena) | 6 | 11-13 | 竖屏互动、演示和正式局分开。这里选择区县队旗，省去头像、昵称与远程贴图 |

这些项目为设计参考，游戏逻辑与美术独立实现。可选的兼容插件和第三方资源见[接入说明](INTEGRATIONS.md)与[素材清单](ART.md)。

## 抖音接入参考

v1.1.0 参考 Tulip Live 的[本机 DyHub 订阅](https://github.com/wind127/tulip-live/commit/7b801ad9a8f89638f2bdb4dd637e6d9df4986285)和 [Windows 一体包](https://github.com/wind127/tulip-live/commit/5211ab5b926fbb345b80d7e1746fa087a59bc544)。主持人主动选择房间。比赛端独立实现选队、同一连击去重、跨局隔离和手机同场。

便携版从 [ymstar/dyhub 固定版本](https://github.com/ymstar/dyhub/tree/441276b6cd11262092c1a31868566c8fa4c74a23)构建，用其消息解码、事件标准化与本机 WebSocket 分发能力，保留 MIT 声明。为单机办赛精简了浏览器和管理台，去掉发送消息、凭据导出和远程管理入口。[构建过程](RELEASE.md)与[能力限制](DYHUB.md)可单独核对。

## 江苏队名怎么定

[江苏省政府《人口区划》](https://www.jiangsu.gov.cn/col/col88749/)于 2026-05-12 发布，截至 2025 年底有 13 个设区市、55 个市辖区、21 个县级市和 19 个县。[省民政厅 2026-07-02 发布的代码表](https://mzt.jiangsu.gov.cn/art/2026/7/2/art_78635_11723214.html)更新至 2026-06-30。从后者的地级、县级两列提取名称和代码，用前者交叉核对。功能区、街道、乡镇不独立参赛。

鼓楼区分属南京和徐州，单发 `加鼓楼` 会提示两个选项。`加淮安` 在区县赛指淮安区，在城市赛指淮安市。`加淮安市` 在区县赛会提示具体区县。丰县、沛县保留完整两字，避免单字误判。

如需独立复核，可从民政厅页面下载原始 XLS，在装有 `xlrd==2.0.2` 的 Python 环境运行 `python scripts/verify_areas.py 文件路径.xls`。该步骤仅用于维护数据，运行比赛不需要 Python。
