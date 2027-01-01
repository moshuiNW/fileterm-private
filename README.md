# 墨栈终端 InkPier

[Windows x64 便携版](https://github.com/moshuiNW/fileterm-private/releases/latest) · [中文使用指南](./README_ZH.md) · [English](./README_EN.md) · [问题反馈](https://github.com/moshuiNW/fileterm-private/issues)

**墨栈终端（InkPier）** 由 [moshuiNW](https://github.com/moshuiNW) 独立维护，脱胎于 [St0ff3l 的 FileTerm](https://github.com/St0ff3l/fileterm)。它把远程终端、文件传输、设备调试和按项目整理的操作步骤放在同一工作台里。

例如，你可以给两个项目组分别建一个工具集。95 保存服务器巡检步骤，96 用于设备交接。项目结构可以复制，参数、笔记和完成进度各自保留。切换项目时，底栏就能找到对应的工具和记录。

## 和 FileTerm 官方版有什么区别

对照基准是本项目分出的 [FileTerm 2.3.4 源码](https://github.com/moshuiNW/fileterm-private/tree/95db91f688fa48072fed8420eb40332eb45991ca)（`95db91f6`）。下表记录分支形成以来的变化，上游后续版本可能也有调整。SSH / SFTP、FTP / FTPS、RDP、VNC、Telnet、串口、文件编辑和传输中心等基础能力来自 FileTerm。

| 使用场景         | FileTerm 2.3.4 基线                  | 墨栈终端 2.4.0                                                                                                               |
| ---------------- | ------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------- |
| 按项目执行操作   | 命令模板、快捷发送                   | **新增** 95 项目工具，现可创建任意命名的工具集。项目有步骤、参数、命令预览、关联脚本、独立笔记和核对进度，支持 JSON 导入导出 |
| 整理底栏         | 文件、命令和隧道等内置入口           | **新增** 工具集管理器，可复制、改名、隐藏、恢复和拖动排序。内置项也能改名和隐藏                                              |
| Android 调试     | 连接类型中没有 ADB                   | **新增** ADB 连接、终端会话、文件传输和设备工具栏                                                                            |
| 资源监控         | 侧栏资源和进程概览                   | **新增** 进程详情页、PID 定位、筛选和 CPU 占用条。补充 GPU 明细，改进网络表格与 Windows 排版                                 |
| 串口与连接表单   | 可枚举串口，部分协议放在「其他」内   | **改进** COM 号旁显示 Windows 设备说明，提供常用波特率。协议入口并列、自动换行，可自选显示项                                 |
| 终端与命令发送   | SSH 和本地终端、快捷命令             | **改进** SSH 与本地终端的目标选择，脚本只上传到 SSH 目标。修复部分 Windows 按键处理和 Kali SSH 回显问题                      |
| MCP 与外部客户端 | 已有 MCP、CLI 及授权机制             | **改进** 长任务确认、等待和超时处理，完善客户端配置提示与写入确认                                                            |
| 更新与发行       | 默认从 FileTerm 官方仓库自动检查更新 | **独立发行** Windows x64 便携版，默认手动检查本仓库。版本号和发布节奏由 moshuiNW 维护                                        |

[多工具集设计](./docs/plans/completed/multiple-toolsets.md) · [本分支历次发布](https://github.com/moshuiNW/fileterm-private/releases) · [分支源码对比](https://github.com/moshuiNW/fileterm-private/compare/95db91f688fa48072fed8420eb40332eb45991ca...v2.4.0)

## 下载与升级

当前版本 **2.4.0**，适用于 Windows x64，需要 WebView2 运行时。

| 文件                                                                                                                       | 适用场景                                                            |
| -------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------- |
| [便携版 ZIP](https://github.com/moshuiNW/fileterm-private/releases/download/v2.4.0/InkPier-2.4.0-windows-x64-portable.zip) | 首次使用。解压到可写目录，内含程序、使用说明和工具集示例            |
| [独立 EXE](https://github.com/moshuiNW/fileterm-private/releases/download/v2.4.0/InkPier-2.4.0-windows-x64-portable.exe)   | 已有便携版。备份后把新版程序放进原目录，保留 `config` 和 `portable` |
| [SHA-256 校验值](https://github.com/moshuiNW/fileterm-private/releases/download/v2.4.0/SHA256SUMS.txt)                     | 下载后核对 ZIP 或 EXE 是否完整                                      |

**从本仓库的 2.3.4 升级**时，请先分别导出重要的工具集配置和笔记，再退出旧版并备份整个目录。启动新版后检查 95 工具集和连接列表。工具集使用 WebView 本地存储，单独复制 `config` 可能遗漏笔记。详见[安装与备份](./docs/installation/zh-CN.md)。

本次发布的程序未签名。默认只在你手动检查时访问[本仓库的 Releases](https://github.com/moshuiNW/fileterm-private/releases)，可在「设置 → 应用更新」中调整。没有匹配的签名清单时，请在发布页手动下载。

## 这个版本可以做什么

| 按项目整理工具集                                                                                                       | 看清串口对应的设备                                                                                                        |
| ---------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| [![工具集管理器中并列显示 96 和 95，隧道已隐藏](./docs/assets/fileterm-toolsets.png)](./README_ZH.md#新建第二个工具集) | [![串口设备列表同时显示 COM 号与 Windows 设备说明](./docs/assets/fileterm-serial-ports.png)](./README_ZH.md#选择串口设备) |
| 点击底栏的「＋」新建 96，复制 95 的项目结构或导入 JSON。两边分别保存参数、笔记和核对记录。                             | 从「新建连接 → 串口」选择设备。支持刷新、手动输入设备路径和常用波特率。                                                   |

- **整理底栏**　拖动工具集调整顺序。打开「工具集管理器」可重命名、复制、隐藏、恢复或删除自建工具集。文件、命令和隧道也能隐藏、改名和排序。
- **选择连接方式**　SSH、RDP、VNC、Telnet、串口、SSH Config、SFTP、FTP / FTPS、ADB 并列显示，空间不足时自动换行。通过「显示协议」只保留常用入口。
- **日常操作**　在终端与文件面板之间切换，管理传输任务、使用 ADB 连接设备，或查看主机资源占用。

[查看完整更新说明](./docs/release-notes/release-notes-2.4.0.md) · [试用工具集示例](./docs/examples/toolset-handover.json)

## 从源码运行

准备 Node.js 22.12 以上版本、npm、Rust stable 和 Tauri 2 的平台依赖。Windows 构建还需要 MSVC C++ 工具链、Windows SDK、CMake、Ninja 和 WebView2。

```powershell
git clone https://github.com/moshuiNW/fileterm-private.git
Set-Location fileterm-private
npm ci
npm run dev
```

[Windows 便携版构建步骤](./docs/installation/zh-CN.md#从源码构建) · [架构说明](./docs/architecture.md) · [测试目录](./tests/README.md) · [协作约定](./AGENTS.md)

## 反馈与许可

请在[本仓库的 Issues](https://github.com/moshuiNW/fileterm-private/issues) 提供版本号、系统、连接类型和复现步骤。提交前请移除地址、账号、密码、密钥、令牌及其他隐私信息。

感谢 St0ff3l 和 FileTerm 原项目贡献者。项目沿用 [MIT 许可](./LICENSE)，第三方组件的许可见[字体与原生依赖](./THIRD_PARTY_NOTICES.md)和[命令补全数据](./THIRD-PARTY-NOTICES.md)。
