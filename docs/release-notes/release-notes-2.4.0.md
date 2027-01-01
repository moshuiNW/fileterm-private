## 墨栈终端 InkPier 2.4.0

墨栈终端是 moshuiNW 基于 [FileTerm 2.3.4](https://github.com/St0ff3l/fileterm) 维护的独立项目。原有的 ADB、进程详情和 95 项目工具继续保留。现在可以为每个项目组建立自己的工具集，在新建连接时直接按设备说明选择串口。

**下载地址**

| 平台        | 类型                       | 下载                                                                                                                                                                                                                                                                                                                                                           |
| ----------- | -------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Windows x64 | 便携版，需 WebView2 运行时 | [ZIP，含示例和说明](https://github.com/moshuiNW/fileterm-private/releases/download/v2.4.0/InkPier-2.4.0-windows-x64-portable.zip) · [独立 EXE](https://github.com/moshuiNW/fileterm-private/releases/download/v2.4.0/InkPier-2.4.0-windows-x64-portable.exe) · [SHA-256](https://github.com/moshuiNW/fileterm-private/releases/download/v2.4.0/SHA256SUMS.txt) |

**安装指南**

[![简体中文安装指南](https://img.shields.io/badge/%E4%B8%AD%E6%96%87-%E5%AE%89%E8%A3%85%E6%8C%87%E5%8D%97-0969DA?style=for-the-badge&labelColor=555)](https://github.com/moshuiNW/fileterm-private/blob/main/docs/installation/zh-CN.md)

### 更新重点

- **多工具集**　从底栏「＋」新建 96，复制 95 的项目结构或导入 JSON。参数、笔记和核对进度独立保存。在工具集管理器中可改名、复制、删除、隐藏和拖动排序。
- **串口识别**　Windows 的 COM 号旁显示设备说明，支持插拔刷新、手动输入和常用波特率。
- **协议栏**　所有入口并列显示，窗口较窄时自动换行。点击「显示协议」可隐藏不常用的入口，原有连接继续保留。
- **独立更新**　默认仅手动检查本仓库的发布，按版本号判断新旧。本次便携程序未签名，请从本页手动下载并核对校验值。

从本仓库的 2.3.4 升级前，请分别导出重要的配置和笔记，退出旧版并备份整个便携目录。保留原有 `config` 和 `portable`，启动新版 EXE。工具集数据使用 WebView 本地存储，单独复制配置目录可能遗漏笔记。

### 本版本包含的主要 PR 和问题修复

- [PR #1](https://github.com/moshuiNW/fileterm-private/pull/1) 汇总多工具集、串口识别和独立发布渠道，包含 Linux 依赖更新。
- 修复工具集标题遮挡操作按钮的问题。导入前可预览重复项目，切换工具集时会检查未保存的编辑。
- 修正相同版本下不同日期标签重复提示更新的问题。[查看与上一版的差异](https://github.com/moshuiNW/fileterm-private/compare/private-2.3.4-2026-12-17-mcp-system-tools...v2.4.0)。

### 反馈与支持

> 遇到问题请前往 [GitHub Issues](https://github.com/moshuiNW/fileterm-private/issues)，附上系统、版本、连接类型、复现步骤和脱敏日志。请勿提交密码、私钥或令牌。\
> 参阅[工具集和串口图文指南](https://github.com/moshuiNW/fileterm-private/blob/v2.4.0/README_ZH.md)或[墨栈终端首页](https://github.com/moshuiNW/fileterm-private)。

## InkPier 2.4.0

InkPier is an independent project maintained by moshuiNW and derived from [FileTerm 2.3.4](https://github.com/St0ff3l/fileterm). It retains ADB, process details and the original 95 project tools from this fork. Create separate toolsets for different projects and identify serial ports by their Windows device descriptions.

**Downloads**

| Platform    | Type                                | Download                                                                                                                                                                                                                                                                                                                                                                     |
| ----------- | ----------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Windows x64 | Portable, requires WebView2 Runtime | [ZIP with sample and guide](https://github.com/moshuiNW/fileterm-private/releases/download/v2.4.0/InkPier-2.4.0-windows-x64-portable.zip) · [Standalone EXE](https://github.com/moshuiNW/fileterm-private/releases/download/v2.4.0/InkPier-2.4.0-windows-x64-portable.exe) · [SHA-256](https://github.com/moshuiNW/fileterm-private/releases/download/v2.4.0/SHA256SUMS.txt) |

**Installation guides**

[![English Installation Guide](https://img.shields.io/badge/English-Installation_Guide-0969DA?style=for-the-badge&labelColor=555)](https://github.com/moshuiNW/fileterm-private/blob/main/docs/installation/en-US.md)

### Highlights

- **Multiple toolsets.** Click **+** on the bottom bar to create 96, copy the structure of 95 or import JSON. Each toolset has its own parameters, notes and checklist progress. Rename, duplicate, delete, hide or drag toolsets to reorder them in the manager.
- **Serial devices.** Windows shows descriptions alongside COM numbers. Refresh the list after plugging in a device, enter a path manually or choose a baud rate preset.
- **Protocol tabs.** Tabs wrap on smaller windows. Hide unused protocols without removing saved connections.
- **Independent updates.** Checks are manual by default and compare version numbers using this repository. This portable build is unsigned. Download it from this page and verify its checksum.

Before upgrading from this repository’s 2.3.4 builds, export important configurations and notes separately. Quit the old app and back up the portable directory. Keep the existing `config` folder and `portable` marker, then run the new EXE. Toolsets use local WebView storage. Copying only the configuration directory may miss notes.

### Main PRs and issues

- [PR #1](https://github.com/moshuiNW/fileterm-private/pull/1) brings together toolsets, serial device descriptions, an independent release channel and Linux dependency updates.
- Fixed toolset headers covering action buttons. Preview conflicting projects before importing and review unsaved edits before switching toolsets.
- Fixed repeated update prompts for date-stamped tags sharing a version number. [Compare with the previous release](https://github.com/moshuiNW/fileterm-private/compare/private-2.3.4-2026-12-17-mcp-system-tools...v2.4.0).

### Feedback & Support

> Report problems in [GitHub Issues](https://github.com/moshuiNW/fileterm-private/issues) with your OS, version, connection type, reproduction steps and redacted logs. Never include passwords, private keys or tokens.\
> See the [English overview](https://github.com/moshuiNW/fileterm-private/blob/v2.4.0/README_EN.md) for usage tips and project information.
