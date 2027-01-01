# InkPier · 墨栈终端

[Windows x64 portable](https://github.com/moshuiNW/fileterm-private/releases/latest) · [中文首页](./README.md) · [Installation](./docs/installation/en-US.md) · [Report an issue](https://github.com/moshuiNW/fileterm-private/issues)

[moshuiNW](https://github.com/moshuiNW) maintains InkPier as an independent project derived from [St0ff3l’s FileTerm](https://github.com/St0ff3l/fileterm). InkPier brings remote terminals, file transfers, device access and project checklists into one workspace.

For example, use toolset 95 for routine server checks and 96 for device handovers. Copy the project structure once, then keep separate values, notes and checklist progress for each group.

## What changed from FileTerm?

This comparison uses the [FileTerm 2.3.4 source at the point of divergence](https://github.com/moshuiNW/fileterm-private/tree/95db91f688fa48072fed8420eb40332eb45991ca) (`95db91f6`). Later upstream releases may differ. FileTerm provides the underlying SSH / SFTP, FTP / FTPS, RDP, VNC, Telnet, serial, editing and transfer capabilities.

| Area         | FileTerm 2.3.4                                          | InkPier 2.4.0                                                                                                                                                    |
| ------------ | ------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Projects     | Command templates and quick send                        | Adds the original 95 project tools and multiple named toolsets, with steps, parameters, command previews, linked scripts, notes, progress and JSON import/export |
| Bottom bar   | Built-in tools such as files and tunnels                | Adds a manager to duplicate, rename, hide, restore and reorder toolsets. Built-in tabs can also be renamed, hidden and reordered                                 |
| Android      | No ADB connection type                                  | Adds ADB sessions, file transfers and a device toolbar                                                                                                           |
| Monitoring   | Sidebar metrics and process summary                     | Adds process details, PID navigation, filtering and CPU bars. Expands GPU details and improves network tables and Windows layout                                 |
| Connections  | Serial enumeration and a secondary protocol menu        | Shows Windows device descriptions alongside COM numbers, adds baud presets and lets you choose which protocol tabs to show. Tabs wrap to fit                     |
| Terminal     | SSH, local shells and quick commands                    | Improves targeting of local and SSH sessions, restricts script uploads to SSH targets and fixes Windows input and Kali SSH echo issues                           |
| MCP          | Existing MCP, CLI and access controls                   | Refines long-task confirmation, waiting, timeouts and external client configuration                                                                              |
| Distribution | Automatic checks against the official FileTerm releases | Independent Windows x64 portable releases by moshuiNW. Update checks use this repository and are manual by default                                               |

[Release history](https://github.com/moshuiNW/fileterm-private/releases) · [Compare the source trees](https://github.com/moshuiNW/fileterm-private/compare/95db91f688fa48072fed8420eb40332eb45991ca...v2.4.0)

## Windows x64 portable · 2.4.0

| Download                                                                                                                       | When to use it                                                                                                                |
| ------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------- |
| [Portable ZIP](https://github.com/moshuiNW/fileterm-private/releases/download/v2.4.0/InkPier-2.4.0-windows-x64-portable.zip)   | First run. Extract to a writable directory. Includes the app, a Chinese quick guide, a sample project and licenses.           |
| [Standalone EXE](https://github.com/moshuiNW/fileterm-private/releases/download/v2.4.0/InkPier-2.4.0-windows-x64-portable.exe) | Upgrading. Back up your current folder and put the new executable next to the existing `config` folder and `portable` marker. |
| [SHA-256 checksums](https://github.com/moshuiNW/fileterm-private/releases/download/v2.4.0/SHA256SUMS.txt)                      | Verify the downloaded ZIP or EXE.                                                                                             |

This release requires WebView2 and is unsigned. Update checks are manual by default and use [this repository’s releases](https://github.com/moshuiNW/fileterm-private/releases). Download upgrades from the release page when no matching signed manifest is available.

**Upgrading from this repository’s 2.3.4 builds** — Export important configurations and notes separately, quit InkPier and back up your portable folder. Toolsets use local WebView storage. Copying the `config` directory alone may leave notes behind. See [installation and backups](./docs/installation/en-US.md).

## Working with projects and devices

| Toolset manager                                                                       | Serial port selector                                                                     |
| ------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| ![Toolsets 96 and 95 with the tunnel tab hidden](./docs/assets/fileterm-toolsets.png) | ![COM numbers with Windows device descriptions](./docs/assets/fileterm-serial-ports.png) |

- **Create a toolset.** Click **+** on the bottom bar. Start empty, copy the structure of 95 or import a JSON file. Each toolset keeps its own projects, values, notes and checklist progress. Try the [sample project](./docs/examples/toolset-handover.json), which contains two documentation steps and no commands.
- **Arrange the bar.** Drag tabs to reorder them. Rename, duplicate, hide or delete custom toolsets in the manager. You can also reorder, rename or hide Files, Commands and Tunnels.
- **Find a device.** Select Serial to see COM numbers and device descriptions together. Refresh the list, type a device path or choose a common baud rate.
- **Choose protocols.** Desktop connections show SSH, RDP, VNC, Telnet, Serial, SSH Config, SFTP, FTP / FTPS and ADB. The tabs wrap to fit. Hide infrequently used protocols without deleting existing connections.

## Run from source

Install Node.js 22.12 or later, npm, Rust stable and the Tauri 2 prerequisites for your platform. The [Windows build guide](./docs/installation/en-US.md#build-from-source) covers the portable variant.

```powershell
git clone https://github.com/moshuiNW/fileterm-private.git
Set-Location fileterm-private
npm ci
npm run dev
```

[Release notes](./docs/release-notes/release-notes-2.4.0.md) · [Architecture](./docs/architecture.md) · [Tests](./tests/README.md) · [Contributing](./AGENTS.md)

## Feedback and license

Report issues in [this repository](https://github.com/moshuiNW/fileterm-private/issues) with the version, OS, connection type and reproduction steps. Remove sensitive details from any logs and screenshots.

Thanks to St0ff3l and the original FileTerm contributors. This project retains the [MIT license](./LICENSE). See the separate notices for [fonts and native dependencies](./THIRD_PARTY_NOTICES.md) and [completion data](./THIRD-PARTY-NOTICES.md).
