<#
.SYNOPSIS
  Build, check or run ExiledOrb locally on Windows.

.EXAMPLE
  .\build.ps1            # full check, then build the installers
  .\build.ps1 dev        # run the app in dev mode (hot reload)
  .\build.ps1 check      # typecheck + lint + tests (TS and Rust), no build
  .\build.ps1 build -SkipChecks   # installers only, skip the checks

.NOTES
  Installers land in <cargo target dir>\release\bundle\{nsis,msi}. Your
  untracked apps\overlay\src-tauri\.cargo\config.toml decides the target dir
  (e.g. E:\rust-target); without it, apps\overlay\src-tauri\target.

  Updater files (latest.json + .sig) need the signing key the release
  workflow uses. Set TAURI_SIGNING_PRIVATE_KEY (and _PASSWORD) to produce
  them; without it the installers are built without updater artifacts,
  which is what you want for a local test build.
#>
param(
  [ValidateSet("build", "dev", "check")]
  [string]$Mode = "build",
  [switch]$SkipChecks
)

$ErrorActionPreference = "Stop"
$Root = $PSScriptRoot
$Overlay = Join-Path $Root "apps\overlay"
$Tauri = Join-Path $Overlay "src-tauri"

# Same PATH additions as run.bat (npm globals + cargo).
$env:PATH = "$env:APPDATA\npm;$env:USERPROFILE\.cargo\bin;$env:PATH"

function Step($text) { Write-Host "`n==> $text" -ForegroundColor Cyan }
function Fail($text) { Write-Host "`nBUILD FAILED: $text" -ForegroundColor Red; exit 1 }

# Run a native command; stop on a non-zero exit code.
function Run([string]$what, [scriptblock]$cmd) {
  & $cmd
  if ($LASTEXITCODE -ne 0) { Fail "$what (exit code $LASTEXITCODE)" }
}

function Require($exe, $hint) {
  if (-not (Get-Command $exe -ErrorAction SilentlyContinue)) { Fail "$exe not found. $hint" }
}

# --- Prerequisites ------------------------------------------------------------
Step "Checking tools"
Require "node" "Install Node.js 22+ from https://nodejs.org"
Require "cargo" "Install Rust from https://rustup.rs"
if (-not (Get-Command "pnpm" -ErrorAction SilentlyContinue)) {
  Write-Host "pnpm not found, enabling it through corepack..."
  Run "corepack enable" { corepack enable }
  Require "pnpm" "Install it with: npm install -g pnpm"
}
Write-Host ("node  " + (node --version))
Write-Host ("pnpm  " + (pnpm --version))
Write-Host ((cargo --version) -join "")

# Builds are ~6-7 GB; warn early instead of failing halfway through.
$targetDir = Join-Path $Tauri "target"
$cargoCfg = Join-Path $Tauri ".cargo\config.toml"
if (Test-Path $cargoCfg) {
  $m = Select-String -Path $cargoCfg -Pattern 'target-dir\s*=\s*"(.+)"' | Select-Object -First 1
  if ($m) { $targetDir = $m.Matches[0].Groups[1].Value -replace '\\\\', '\' }
}
if (-not [System.IO.Path]::IsPathRooted($targetDir)) { $targetDir = Join-Path $Tauri $targetDir }
try {
  $drive = (Split-Path -Qualifier $targetDir).TrimEnd(':')
  $free = (Get-PSDrive $drive -ErrorAction SilentlyContinue).Free
  if ($free -and $free -lt 8GB) {
    Write-Host ("Warning: only {0:N1} GB free on {1}: (Rust builds use ~6-7 GB)" -f ($free / 1GB), $drive) -ForegroundColor Yellow
  }
} catch {
  # Disk check is advisory only.
}

Set-Location $Root

# --- Dependencies + shared package -------------------------------------------
Step "Installing dependencies"
Run "pnpm install" { pnpm install --frozen-lockfile }

Step "Building the shared package"
# Stale tsbuildinfo can make tsc skip emitting (see CLAUDE.md).
Remove-Item (Join-Path $Root "packages\shared\tsconfig.tsbuildinfo") -ErrorAction SilentlyContinue
Run "shared build" { pnpm --filter "@exiled-orb/shared" build }

# --- Dev mode ------------------------------------------------------------------
if ($Mode -eq "dev") {
  Step "Starting ExiledOrb in dev mode (Ctrl+C to stop)"
  Set-Location $Overlay
  pnpm tauri dev
  exit $LASTEXITCODE
}

# --- Checks --------------------------------------------------------------------
if ($Mode -eq "check" -or -not $SkipChecks) {
  Step "Typecheck"
  Run "typecheck" { pnpm run typecheck }
  Step "Lint"
  Run "lint" { pnpm run lint }
  Step "Tests (TypeScript)"
  Run "tests" { pnpm run test }
  Step "Tests (Rust)"
  Set-Location $Tauri
  Run "cargo test" { cargo test --lib }
  Set-Location $Root
  if ($Mode -eq "check") {
    Write-Host "`nAll checks passed." -ForegroundColor Green
    exit 0
  }
}

# --- Build ---------------------------------------------------------------------
Step "Building installers (first build takes ~5-10 min)"
$running = Get-Process -Name "exiled-orb-overlay", "ExiledOrb" -ErrorAction SilentlyContinue
if ($running) {
  Write-Host "Note: ExiledOrb is running. That's fine for the build; quit it before installing." -ForegroundColor Yellow
}

$tauriArgs = @("tauri", "build")
if (-not $env:TAURI_SIGNING_PRIVATE_KEY) {
  Write-Host "No TAURI_SIGNING_PRIVATE_KEY set: building without updater artifacts (local test build)." -ForegroundColor Yellow
  $override = Join-Path $env:TEMP "exiledorb-local-build.json"
  '{ "bundle": { "createUpdaterArtifacts": false } }' | Set-Content -Path $override -Encoding ascii
  $tauriArgs += @("--config", $override)
}

Set-Location $Overlay
Run "tauri build" { pnpm @tauriArgs }
Set-Location $Root

# --- Results -------------------------------------------------------------------
$bundle = Join-Path $targetDir "release\bundle"
$files = Get-ChildItem -Path (Join-Path $bundle "nsis\*.exe"), (Join-Path $bundle "msi\*.msi") -ErrorAction SilentlyContinue |
  Sort-Object LastWriteTime -Descending
if (-not $files) { Fail "build finished but no installer was found under $bundle" }

Write-Host "`nBuild complete:" -ForegroundColor Green
$files | ForEach-Object { Write-Host ("  {0}  ({1:N1} MB)" -f $_.FullName, ($_.Length / 1MB)) }
Write-Host "`nThe .exe (NSIS) is the one to run. The installer isn't code-signed, so SmartScreen may ask: More info -> Run anyway."
Start-Process explorer.exe -ArgumentList "/select,`"$($files[0].FullName)`""
