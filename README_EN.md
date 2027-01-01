# InkPier · 墨栈终端

InkPier is a desktop workspace for remote sessions, file transfers and device debugging. Organize the commands and checklists you use together into a toolset for each project.

**[Download the Windows x64 portable ZIP](https://github.com/moshuiNW/fileterm-private/releases/download/v2.4.0/InkPier-2.4.0-windows-x64-portable.zip)** · [Installation](./docs/installation/en-US.md) · [Release notes](./docs/release-notes/release-notes-2.4.0.md) · [Report an issue](https://github.com/moshuiNW/fileterm-private/issues) · [中文首页](./README.md)

## Quick start

Extract the **2.4.0** ZIP to a writable folder and run `InkPier-2.4.0-windows-x64-portable.exe`. The archive includes a quick guide in Chinese and a sample toolset. InkPier requires Microsoft Edge WebView2 Runtime.

- **Connect to a host** — Open **New connection**, choose a protocol and enter the connection details. Choose which protocol tabs to display. The tabs wrap to fit smaller windows.
- **Upgrade a portable copy** — Export your toolset configurations and notes separately, quit the app and back up the entire folder. Place the [new EXE](https://github.com/moshuiNW/fileterm-private/releases/download/v2.4.0/InkPier-2.4.0-windows-x64-portable.exe) in that folder and keep the existing `config` directory and `portable` marker. Toolsets use local WebView storage, so copying `config` alone may leave notes behind.

This build is unsigned. Verify your download using the [SHA-256 checksums](https://github.com/moshuiNW/fileterm-private/releases/download/v2.4.0/SHA256SUMS.txt). By default, InkPier checks [this repository’s releases](https://github.com/moshuiNW/fileterm-private/releases) only when you request an update check. See the [installation and backup guide](./docs/installation/en-US.md).

## Features

- **Terminals and remote desktops** — Open a local shell, connect over SSH or Telnet, or use RDP and VNC for desktop access. Configure SSH hosts, jump hosts, proxies and port forwarding.
- **File management** — Browse and transfer files over SFTP, FTP or FTPS. Follow the working directory of an SSH session, edit remote files and track transfer progress.
- **Device access** — Connect to serial hardware or use ADB to open an Android shell, browse folders and transfer files.
- **Resource monitoring** — Check CPU, memory, disk and network usage over SSH. Look up processes by PID and inspect GPU metrics on supported hosts.
- **Commands and integrations** — Save commands, preview expanded parameters and choose a target session. External clients can request authorized operations through MCP or the [CLI](./docs/fileterm-cli.md).

## Organize work by project

Keep routine server checks in toolset 95 and device handovers in 96. Click **+** on the bottom bar to start with an empty toolset, copy an existing structure or import JSON. Each toolset stores its own projects, parameters, notes and checklist progress.

Use the toolset manager to rename, duplicate, hide or delete custom toolsets. Drag tabs to reorder them. Files, Commands and Tunnels can also be renamed, hidden and restored.

![Toolset manager showing 96 and 95 with Tunnels hidden](./docs/assets/fileterm-toolsets.png)

Try importing the [sample handover checklist](./docs/examples/toolset-handover.json). Its two steps ask you to check a version and a date. Neither step runs a command.

## Select a serial device

Open **New connection → Serial** to see COM numbers alongside device descriptions provided by Windows. Refresh after plugging in a device or enter the path manually. Choose a baud rate preset or type a custom value.

![Serial connection form showing COM numbers and Windows device descriptions](./docs/assets/fileterm-serial-ports.png)

## Run from source

Install Node.js 22.12 or later, npm, Rust stable and the Tauri 2 prerequisites for your platform. The [Windows build guide](./docs/installation/en-US.md#build-from-source) covers the portable build.

```powershell
git clone https://github.com/moshuiNW/fileterm-private.git
Set-Location fileterm-private
npm ci
npm run dev
```

[Architecture](./docs/architecture.md) · [Tests](./tests/README.md) · [Contributing](./AGENTS.md)

## Credits and license

InkPier is derived from [St0ff3l’s FileTerm](https://github.com/St0ff3l/fileterm) 2.3.4 and is independently maintained by [moshuiNW](https://github.com/moshuiNW). Thanks to the original contributors. InkPier retains the [MIT license](./LICENSE). See the notices for [fonts and native dependencies](./THIRD_PARTY_NOTICES.md) and [completion data](./THIRD-PARTY-NOTICES.md).

[Report an issue](https://github.com/moshuiNW/fileterm-private/issues) with the app version, operating system, connection type and steps to reproduce. Remove sensitive information from logs and screenshots before sharing them.
