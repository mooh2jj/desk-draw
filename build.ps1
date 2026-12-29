# DeskDraw 릴리스 빌드: 프로젝트 안의 휴대용 도구(.toolchain)가 있으면 그것을 쓰고, 없으면 PATH의 Rust를 쓴다.
# 사용법: powershell -ExecutionPolicy Bypass -File build.ps1
$ErrorActionPreference = 'Stop'
$root = $PSScriptRoot
$tools = Join-Path $root '.toolchain'
if (Test-Path $tools) {
    $env:RUSTUP_HOME = Join-Path $tools 'rustup'
    $env:CARGO_HOME = Join-Path $tools 'cargo'
    $env:TMP = $env:TEMP = (New-Item -ItemType Directory -Force (Join-Path $tools 'tmp')).FullName
    $env:Path = "$env:CARGO_HOME\bin;$tools\w64devkit\bin;$env:Path"
}
Push-Location $root
try {
    npx tauri build @args
    if ($LASTEXITCODE -ne 0) { throw "tauri build failed ($LASTEXITCODE)" }
    $target = Join-Path $root 'src-tauri\target\release'
    $portable = Join-Path $root 'release\DeskDraw-portable'
    New-Item -ItemType Directory -Force $portable | Out-Null
    Copy-Item "$target\desk-draw.exe" "$portable\DeskDraw.exe" -Force
    if (Test-Path "$target\WebView2Loader.dll") { Copy-Item "$target\WebView2Loader.dll" $portable -Force }
    Copy-Item "$target\bundle\nsis\*-setup.exe" (Join-Path $root 'release') -Force
    Get-ChildItem (Join-Path $root 'release') -Recurse -File | Select-Object FullName, Length
} finally { Pop-Location }
