# Windows 便携版如何构建

本包面向 Windows x64。只打入已被 Git 跟踪的比赛前后端、局域网模式、两份启动脚本、使用说明、许可证及官方 Node 运行时。控制台、OBS 和手机助力均可离线运行。B 站可选插件需要源码版与额外的 `ws` 包。

1. 在干净的 Git 检出目录操作。按[官方发布页](https://nodejs.org/en/blog/release/v24.24.0)下载 [Node.js 24.24.0 Windows x64 ZIP](https://nodejs.org/dist/v24.24.0/node-v24.24.0-win-x64.zip)，并按上游 [SHASUMS256](https://nodejs.org/dist/v24.24.0/SHASUMS256.txt) 核对。
2. 运行 `python scripts/package-windows.py node-v24.24.0-win-x64.zip dist/JiangsuRush-Windows-x64.zip`。构建脚本要求 Python 3.10+ 和 Git，不联网，读取 Git 索引，复核下载包与程序的 SHA-256，保留运行时的许可证。目标文件已存在时会停止。
3. 在新目录解压，检查 `runtime/node.exe` 的 Authenticode 签名，启动后访问 `/health` 和 `/stage.html`。在无全局 Node 依赖的环境测试两种启动脚本，再检查压缩包清单、文档、图像、可见提交记录和校验和。

项目脚本没有单独的代码签名。只有包内原封不动的 `node.exe` 使用上游数字签名。发布的 SHA256SUMS 对应上传的压缩包和演示视频，GitHub 自动生成的源代码归档不在其中。
