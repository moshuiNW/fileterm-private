# 墨栈终端 InkPier

墨栈终端是一款桌面远程工作台。你可以在同一个窗口里连接服务器、编辑远程文件、调试设备，把常用命令和操作步骤整理成项目工具集。

**[下载 Windows x64 便携版](https://github.com/moshuiNW/fileterm-private/releases/download/v2.4.0/InkPier-2.4.0-windows-x64-portable.zip)** · [图文指南](./README_ZH.md) · [更新日志](./docs/release-notes/release-notes-2.4.0.md) · [问题反馈](https://github.com/moshuiNW/fileterm-private/issues) · [English](./README_EN.md)

## 快速开始

下载 **2.4.0** 的 ZIP，解压到可写目录，运行 `InkPier-2.4.0-windows-x64-portable.exe`。压缩包里带有使用说明和工具集示例。运行需要 Microsoft Edge WebView2。

- **首次连接**　点击「新建连接」，选择协议并填写连接信息。通过「显示协议」勾选常用入口，窗口较窄时按钮会自动换行。
- **升级便携版**　先分别导出工具集配置和笔记，退出旧版并备份整个目录。将 [新版 EXE](https://github.com/moshuiNW/fileterm-private/releases/download/v2.4.0/InkPier-2.4.0-windows-x64-portable.exe) 放入原目录，保留 `config` 和 `portable`。工具集使用 WebView 本地存储，单独复制 `config` 可能遗漏笔记。

本版未签名。运行前可核对 [SHA-256 校验值](https://github.com/moshuiNW/fileterm-private/releases/download/v2.4.0/SHA256SUMS.txt)。应用默认仅在手动检查时查询[本仓库的发布页](https://github.com/moshuiNW/fileterm-private/releases)。[查看安装与备份步骤](./docs/installation/zh-CN.md)

## 常用功能

- **终端与远程桌面**　打开本地终端，使用 SSH、Telnet 连接主机，或通过 RDP、VNC 访问远程桌面。支持 SSH Config、跳板机、代理和端口转发。
- **文件管理**　通过 SFTP、FTP 或 FTPS 浏览和传输文件。SSH 会话中的文件面板可以跟随终端目录，支持直接编辑远程文件，在传输中心查看任务进度。
- **设备调试**　通过串口连接硬件，或使用 ADB 打开 Android 设备终端、浏览目录和传输文件。
- **资源监控**　在 SSH 会话中查看 CPU、内存、磁盘和网络用量，按 PID 定位进程并查看详情。主机支持时还可查看 GPU 指标。
- **命令与外部工具**　保存常用命令，预览参数替换后的内容，选择发送目标。外部客户端可通过 MCP 或 [CLI](./docs/fileterm-cli.md) 调用已授权的操作。

## 按项目整理工具集

例如，把服务器巡检步骤放进「95」，把设备交接清单放进「96」。点击底栏的「＋」创建工具集，可以从空白开始、复制已有结构，或导入 JSON。每个工具集单独保存项目、参数、笔记和核对进度。

打开「工具集管理器」可以重命名、复制、隐藏或删除自建工具集。直接拖动底栏标签就能调整顺序，文件、命令和隧道也可以改名、隐藏和恢复。

[![工具集管理器显示 96 和 95，隧道入口已隐藏](./docs/assets/fileterm-toolsets.png)](./README_ZH.md#整理底栏)

第一次使用可以导入[交接清单示例](./docs/examples/toolset-handover.json)，依次打开「核对版本」和「核对日期」，写下笔记并勾选「已核对」。示例不执行命令。[查看新建和导入步骤](./README_ZH.md#新建第二个工具集)

## 按设备说明选择串口

在「新建连接 → 串口」中，Windows 会在 COM 号旁显示可用的设备说明。插拔设备后可刷新列表，也可以手动输入设备路径。波特率支持常用预设和自定义数值。

[![串口连接窗口中的 COM 号、设备说明和波特率选项](./docs/assets/fileterm-serial-ports.png)](./README_ZH.md#选择串口设备)

[串口设置指南](./README_ZH.md#选择串口设备) · [自定义协议栏](./README_ZH.md#自定义协议栏)

## 从源码运行

准备 Node.js 22.12 或更高版本、npm、Rust stable 和 Tauri 2 的平台依赖。Windows 构建还需要 MSVC C++ 工具链、Windows SDK、CMake、Ninja 和 WebView2。

```powershell
git clone https://github.com/moshuiNW/fileterm-private.git
Set-Location fileterm-private
npm ci
npm run dev
```

[Windows 便携版构建步骤](./docs/installation/zh-CN.md#从源码构建) · [架构说明](./docs/architecture.md) · [测试目录](./tests/README.md) · [协作约定](./AGENTS.md)

## 项目来源与许可

墨栈终端源自 [St0ff3l 的 FileTerm](https://github.com/St0ff3l/fileterm) 2.3.4，由 [moshuiNW](https://github.com/moshuiNW) 独立维护。感谢原项目贡献者。项目沿用 [MIT 许可](./LICENSE)，第三方声明见[字体与原生依赖](./THIRD_PARTY_NOTICES.md)和[命令补全数据](./THIRD-PARTY-NOTICES.md)。

请在[本仓库的 Issues](https://github.com/moshuiNW/fileterm-private/issues) 反馈问题，附上版本、系统、连接类型和复现步骤。提交日志或截图前请移除隐私信息。
