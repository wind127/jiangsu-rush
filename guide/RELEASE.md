# Windows 便携版如何构建

本包面向 Windows x64。单机、OBS 和手机助力均可离线运行。另有一对脚本负责启动和停止本机 DyHub 与游戏，连接抖音时需要电脑上安装的 Chrome 或 Edge。B 站可选插件需要源码版与额外的 `ws` 包。

## 准备直播组件

在干净的检出目录使用 Node.js 22.13+、npm 和 Git。构建脚本只读取 [DyHub 0.3.1 固定提交](https://github.com/ymstar/dyhub/tree/441276b6cd11262092c1a31868566c8fa4c74a23)的 Git 对象。按上游锁文件安装构建依赖，禁用安装脚本，编译本地浏览器接收版，在全新目录生成 110 份运行文件和一份 SHA-256 清单。构建需要联网或预热依赖缓存。不要使用开过直播的目录作为构建源。

```sh
npm ci --ignore-scripts
git clone --no-checkout https://github.com/ymstar/dyhub.git ../dyhub
npm run prepare:dyhub -- ../dyhub vendor/dyhub
npm run test:verify-hub
npm run test:dyhub
```

将 `DYHUB_CHROME` 指向一个本机 Chromium 系浏览器的可执行文件后，运行 `npm run test:replay`。流程只回放本地二进制样例。修改组件后先复核实际差异、许可及诊断输出，重新从干净目录构建并确认两次产物相同，再更新打包脚本中的清单摘要。

## 生成和检查 ZIP

1. 在干净的 Git 检出目录操作。按[官方发布页](https://nodejs.org/en/blog/release/v24.24.0)下载 [Node.js 24.24.0 Windows x64 ZIP](https://nodejs.org/dist/v24.24.0/node-v24.24.0-win-x64.zip)，并按上游 [SHASUMS256](https://nodejs.org/dist/v24.24.0/SHASUMS256.txt) 核对。
2. 运行 `python scripts/package-windows.py node-v24.24.0-win-x64.zip dist/JiangsuRush-Windows-x64.zip`。打包脚本要求 Python 3.10+ 和 Git，不联网，只读取 Git 索引中的应用文件、官方运行时和上一步的固定清单。校验下载包、可执行文件、清单与每份组件文件的 SHA-256。保留组件许可与修改说明。目标文件已存在时会停止。
3. 在新目录解压，检查 `runtime/node.exe` 的 Authenticode 签名，启动后访问 `/health` 和 `/stage.html`。先用 `npx playwright install --only-shell chromium` 准备无头浏览器，再从源码目录执行 `npm run test:live-package -- "解压路径/JiangsuRush"`。用未启动过的副本，验证端口避让、重复启动、控制台、空房间列表和两个服务退出。另验单机及同场脚本，检查压缩包清单、文档、图像、可见提交记录和校验和。

快捷方式由 `创建桌面快捷方式.cmd` 在用户电脑上使用 Windows PowerShell 创建。测试传入 `--here` 将文件限制在测试目录，读回目标、启动参数、工作目录、图标和最小化设置，验证重复操作不会改写快捷方式。发布包不含任何本机 `.lnk` 文件。`JiangsuRush.ico` 来自站点的 `docs/assets/mark.svg`，更换站点图标时可用 `node scripts/windows-icon.mjs` 重新生成。

项目脚本没有单独的代码签名。只有包内原封不动的 `node.exe` 使用上游数字签名。发布的 SHA256SUMS 对应上传的压缩包和演示视频，GitHub 自动生成的源代码归档不在其中。
