# 墨栈终端 InkPier 安装与升级

[中文首页](../../README.md) · [工具集与串口使用指南](../../README_ZH.md) · [English](./en-US.md)

本指南适用于 moshuiNW 发布的 Windows x64 便携版。请从[本仓库的最新发布](https://github.com/moshuiNW/fileterm-private/releases/latest)下载。上游项目有独立的安装包和更新渠道。

## 首次运行

1. 确认系统为 Windows x64，且已安装 Microsoft Edge WebView2 运行时。
2. 在发布页的 Assets 中下载文件名以 `windows-x64-portable.zip` 结尾的附件。GitHub 自动提供的 Source code 是源码。
3. 将 ZIP 完整解压到当前账户可写的目录，运行 `InkPier-2.4.0-windows-x64-portable.exe`。也可以只下载同名 EXE。
4. 便携版使用程序旁的 `config` 文件夹。在配置目录为空时，首次运行可能复制已有安装版的配置。请勿将运行后的整个目录当成干净的安装包分享。

## 校验文件

本版本的 Windows 程序未签名。请在运行前核对下载来源。打开下载目录中的 PowerShell，按下载的文件选择对应命令，将结果与发布页的 `SHA256SUMS.txt` 比较。

```powershell
Get-FileHash -Algorithm SHA256 .\InkPier-2.4.0-windows-x64-portable.zip
Get-FileHash -Algorithm SHA256 .\InkPier-2.4.0-windows-x64-portable.exe
```

如果哈希不一致，请停止运行并重新下载。哈希可核对文件完整性，无法代替发布者签名。

## 从旧版升级

以下步骤适用于本仓库以前以 FileTerm 名义发布的定制版。墨栈终端保留了原定制版的存储标识。上游官方版与本项目分别维护，跨版本迁移时请先导出需要保留的数据。

1. 在旧版中分别导出重要的工具集配置和笔记，退出所有旧版窗口，并备份原便携目录。
2. 将新版 EXE 复制到原目录。保留 `config` 文件夹和已有的 `portable` 标记，启动文件名中带新版号的程序。
3. 检查连接列表和原 95 工具集，再更新快捷方式和外部客户端中指向旧 EXE 的路径。首次升级会读取同一 WebView 本地存储中的旧 95 记录。
4. 如果切换了电脑、用户或存储目录，先导入工具集配置，再合并对应笔记。复制 `config` 无法保证带走全部 WebView 数据。跨设备迁移时可能需要重新输入凭据。

**更新来源**　「设置 → 应用更新」默认只手动检查本仓库。没有匹配的签名清单时，请通过发布页获取便携版。

## 从源码构建

准备 Node.js 22.12 或更高版本、npm、Rust stable、MSVC C++ 工具链、Windows SDK、CMake、Ninja 和 WebView2。在已配置构建工具的 PowerShell 中进入仓库根目录，执行以下命令。

```powershell
npm ci
npm run typecheck
$env:FILETERM_PORTABLE_BUILD = '1'
npm run release:win:portable -w @fileterm/tauri
Remove-Item Env:FILETERM_PORTABLE_BUILD
```

生成的程序位于 `apps/tauri/src-tauri/target/x86_64-pc-windows-msvc/release/fileterm.exe`。发布前请核对程序版本、便携标记和打包文件清单。
