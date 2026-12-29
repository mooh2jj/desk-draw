# 빌드 도구를 시스템에 설치하지 않고 .toolchain 폴더에 준비한다. (Rust GNU 툴체인 + w64devkit)
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
$tools = Join-Path $PSScriptRoot '.toolchain'
$dl = (New-Item -ItemType Directory -Force "$tools\dl").FullName

function Get-Verified($url, $sha256) {
    $file = Join-Path $dl (Split-Path $url -Leaf)
    Invoke-WebRequest $url -OutFile $file -UseBasicParsing
    if ((Get-FileHash $file -Algorithm SHA256).Hash -ne $sha256) { throw "checksum mismatch: $file" }
    $file
}

$rustupUrl = 'https://static.rust-lang.org/rustup/dist/x86_64-pc-windows-gnu/rustup-init.exe'
$rustupSha = ((Invoke-WebRequest "$rustupUrl.sha256" -UseBasicParsing).Content | ForEach-Object { if ($_ -is [byte[]]) { [Text.Encoding]::ASCII.GetString($_) } else { $_ } }).Substring(0, 64)
$rustup = Get-Verified $rustupUrl $rustupSha
$kit = Get-Verified 'https://github.com/skeeto/w64devkit/releases/download/v2.12.1/w64devkit-x64-2.12.1.7z.exe' '4b83a2d99084cd47a63d7845cfcf6cb21423a2b941ef59f7b17d152d82e3333a'

$env:RUSTUP_HOME = "$tools\rustup"
$env:CARGO_HOME = "$tools\cargo"
& $rustup -y --no-modify-path --profile minimal --default-host x86_64-pc-windows-gnu --default-toolchain stable
if ($LASTEXITCODE -ne 0) { throw 'rustup failed' }
Start-Process $kit -ArgumentList '-y', "-o$tools" -Wait

# w64devkit은 libgcc_eh를 libgcc에 합쳐 배포하지만 rustc는 이름으로 찾으므로 빈 아카이브를 둔다.
$env:Path = "$tools\w64devkit\bin;$env:Path"
$libDir = Split-Path (& "$tools\w64devkit\bin\gcc.exe" -print-libgcc-file-name)
& "$tools\w64devkit\bin\ar.exe" rcs "$libDir/libgcc_eh.a"
