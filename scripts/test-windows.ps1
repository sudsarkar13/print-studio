# Runs the Rust tests on a Windows build machine the way people run the app: without administrator
# rights. Build machines have them, and PostgreSQL refuses to start with them.
# Anything given to this script is passed on to cargo.
$ErrorActionPreference = 'Stop'
$app = Join-Path (Split-Path $PSScriptRoot) 'src-tauri'

$built = cargo test --locked --lib --no-run --message-format=json --manifest-path "$app\Cargo.toml" @args
if ($LASTEXITCODE -ne 0) { exit 1 }
$tests = $built | ForEach-Object { $_ | ConvertFrom-Json } |
  Where-Object { $_.reason -eq 'compiler-artifact' -and $_.executable -and $_.profile.test } |
  Select-Object -Last 1 -ExpandProperty executable
if (-not $tests) { throw 'The tests were not built.' }

$out = Join-Path $env:LOCALAPPDATA "print-studio-tests-$PID"
New-Item -ItemType Directory $out | Out-Null
Set-Content -Encoding ascii "$out\run.cmd" @"
@echo off
cd /d "$app"
whoami /groups | find "S-1-5-32-544" > "$out\log.txt"
"$tests" >> "$out\log.txt" 2>&1
> "$out\code.part" echo %ERRORLEVEL%
ren "$out\code.part" code.txt
"@
runas /trustlevel:0x20000 "cmd /c $out\run.cmd"
if ($LASTEXITCODE -ne 0) { throw 'The tests could not be started without administrator rights.' }

$until = (Get-Date).AddMinutes(5)
while (-not (Test-Path "$out\code.txt") -and (Get-Date) -lt $until) { Start-Sleep 1 }
if (Test-Path "$out\log.txt") { Get-Content "$out\log.txt" }
if (-not (Test-Path "$out\code.txt")) { throw 'The tests did not finish in five minutes.' }
exit [int](Get-Content "$out\code.txt").Trim()
