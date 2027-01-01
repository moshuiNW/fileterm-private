# Installing InkPier

[English overview](../../README_EN.md) · [简体中文](./zh-CN.md)

This guide covers the Windows x64 portable build maintained by moshuiNW. Get it from [this repository’s latest release](https://github.com/moshuiNW/fileterm-private/releases/latest). Upstream builds have their own release and update channels.

## First run

1. Use Windows x64 with Microsoft Edge WebView2 Runtime installed.
2. Under Assets, choose the file ending in `windows-x64-portable.zip`. GitHub’s Source code archives contain the source tree.
3. Extract the ZIP into a writable folder and run `InkPier-2.4.0-windows-x64-portable.exe`. The standalone EXE is also available.
4. InkPier stores portable configuration in a sibling `config` directory. An empty directory may be populated from an existing installation on first launch. Keep the original download for sharing to avoid exposing local data.

## Verify the download

The Windows executable is unsigned. Check the download source and compare the appropriate PowerShell result with `SHA256SUMS.txt` on the release page.

```powershell
Get-FileHash -Algorithm SHA256 .\InkPier-2.4.0-windows-x64-portable.zip
Get-FileHash -Algorithm SHA256 .\InkPier-2.4.0-windows-x64-portable.exe
```

If a hash differs, stop and download the file again. Checksums verify file integrity. They do not authenticate the publisher.

## Upgrade an existing copy

These steps apply to previous custom FileTerm releases from this repository. InkPier keeps their storage identifier. Export important data before switching from an upstream installation.

1. Export important toolset configurations and notes separately. Quit all versions of the app and back up the portable directory.
2. Copy the new EXE into the original directory. Keep the `config` folder and existing `portable` marker. Start the newly versioned EXE.
3. Check the connection list and the original 95 toolset before updating shortcuts and external client paths to the new EXE. Migration reads legacy 95 records from the same WebView storage.
4. When changing device, account or data directory, import each configuration before merging its notes. Copying `config` alone may miss WebView data. You may need to enter credentials again on another device.

Update checks are manual by default and use this repository’s releases. If a signed manifest is unavailable, get the portable build from the release page.

## Build from source

Use Node.js 22.12 or later, npm, Rust stable, MSVC C++ tools, Windows SDK, CMake, Ninja and WebView2. In a PowerShell session configured for these build tools, run the following from the repository root.

```powershell
npm ci
npm run typecheck
$env:FILETERM_PORTABLE_BUILD = '1'
npm run release:win:portable -w @fileterm/tauri
Remove-Item Env:FILETERM_PORTABLE_BUILD
```

The binary is written to `apps/tauri/src-tauri/target/x86_64-pc-windows-msvc/release/fileterm.exe`. Verify its version, portable mode and the archive contents before distribution.
