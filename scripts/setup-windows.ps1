#Requires -Version 5.1
<#
.SYNOPSIS
  Brofit Windows 11 environment doctor. Read-only by default; prints the exact fix for each issue.

.DESCRIPTION
  Checks the "anti-error" guardrails for Expo + pnpm + Metro on native Windows:
    1. Repo path length (260-char MAX_PATH risk)
    2. Git core.longpaths (system + global) and the OS LongPathsEnabled registry flag
    3. Windows Developer Mode (symlink permission for build tools)
    4. Toolchain: Node, pnpm, Git, Docker Desktop
    5. pnpm hoisted linker (.npmrc + pnpm-workspace.yaml)

  Run with -Fix from an ELEVATED PowerShell to apply the admin-only fixes (system git config,
  LongPathsEnabled). Developer Mode must be toggled in Settings by the user.

.EXAMPLE
  pnpm doctor:windows
  powershell -ExecutionPolicy Bypass -File .\scripts\setup-windows.ps1 -Fix   # as Administrator
#>
param([switch]$Fix)

$ErrorActionPreference = 'Continue'
$repoRoot = Split-Path -Parent $PSScriptRoot
$failures = 0

function Write-Ok($msg)   { Write-Host "  [OK]   $msg" -ForegroundColor Green }
function Write-Warn($msg) { Write-Host "  [WARN] $msg" -ForegroundColor Yellow }
function Write-Bad($msg)  { Write-Host "  [FAIL] $msg" -ForegroundColor Red; $script:failures++ }
function Write-Fix($msg)  { Write-Host "         fix: $msg" -ForegroundColor DarkGray }

$isAdmin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole(
  [Security.Principal.WindowsBuiltInRole]::Administrator)

Write-Host "`nBrofit Windows doctor  (repo: $repoRoot, admin: $isAdmin)`n" -ForegroundColor Cyan

# 1. Path length ---------------------------------------------------------------
Write-Host 'Path length'
if ($repoRoot.Length -le 20) { Write-Ok "Repo root is short ($($repoRoot.Length) chars)" }
else {
  Write-Warn "Repo root is $($repoRoot.Length) chars. Native Android builds (Phase 2) nest deeply."
  Write-Fix 'Prefer a short root such as C:\dev\brofit, or make sure LongPathsEnabled=1 (below).'
}

# 2. Long paths ----------------------------------------------------------------
Write-Host 'Long paths'
$gitSystem = (git config --system --get core.longpaths 2>$null)
$gitGlobal = (git config --global --get core.longpaths 2>$null)
if ($gitSystem -eq 'true') { Write-Ok 'git --system core.longpaths = true' }
elseif ($Fix -and $isAdmin) { git config --system core.longpaths true; Write-Ok 'Set git --system core.longpaths = true' }
else {
  Write-Bad 'git --system core.longpaths is not true'
  Write-Fix 'Admin PowerShell: git config --system core.longpaths true'
}
if ($gitGlobal -eq 'true') { Write-Ok 'git --global core.longpaths = true' }
else { Write-Warn 'git --global core.longpaths not set'; Write-Fix 'git config --global core.longpaths true' }

$fsKey = 'HKLM:\SYSTEM\CurrentControlSet\Control\FileSystem'
$lp = (Get-ItemProperty $fsKey -ErrorAction SilentlyContinue).LongPathsEnabled
if ($lp -eq 1) { Write-Ok 'OS LongPathsEnabled = 1' }
elseif ($Fix -and $isAdmin) {
  Set-ItemProperty -Path $fsKey -Name LongPathsEnabled -Value 1 -Type DWord
  Write-Ok 'Set OS LongPathsEnabled = 1 (sign out / reboot to take full effect)'
} else {
  Write-Bad 'OS LongPathsEnabled is not 1 (Node/Gradle can still hit MAX_PATH)'
  Write-Fix "Admin PowerShell: Set-ItemProperty -Path '$fsKey' -Name LongPathsEnabled -Value 1 -Type DWord"
}

# 3. Developer Mode ------------------------------------------------------------
Write-Host 'Developer Mode'
$dev = (Get-ItemProperty 'HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\AppModelUnlock' -ErrorAction SilentlyContinue).AllowDevelopmentWithoutDevLicense
if ($dev -eq 1) { Write-Ok 'Developer Mode is enabled (unprivileged symlinks allowed)' }
else {
  Write-Bad 'Developer Mode is disabled'
  Write-Fix 'Settings -> System -> For developers -> Developer Mode = On'
}

# 4. Toolchain -----------------------------------------------------------------
Write-Host 'Toolchain'
function Test-Tool($name, $cmd, $hint) {
  $exe = Get-Command $cmd -ErrorAction SilentlyContinue
  if ($exe) { Write-Ok "$name $((& $cmd --version 2>$null) | Select-Object -First 1)" }
  else { Write-Bad "$name not found"; Write-Fix $hint }
}
Test-Tool 'Node'   'node'   'Install Node.js LTS (>= 22.12): winget install OpenJS.NodeJS.LTS'
Test-Tool 'pnpm'   'pnpm'   'npm i -g pnpm   (or: corepack enable pnpm from an admin shell)'
Test-Tool 'Git'    'git'    'winget install Git.Git'
Test-Tool 'Docker' 'docker' 'winget install Docker.DockerDesktop  (used only for Postgres/Redis)'
if (Get-Command docker -ErrorAction SilentlyContinue) {
  docker info *> $null
  if ($LASTEXITCODE -eq 0) { Write-Ok 'Docker Desktop engine is running' }
  else { Write-Warn 'Docker CLI found but engine is not running'; Write-Fix 'Start Docker Desktop' }
}

# 5. pnpm linker ---------------------------------------------------------------
Write-Host 'pnpm linker'
$npmrc = Join-Path $repoRoot '.npmrc'
$ws = Join-Path $repoRoot 'pnpm-workspace.yaml'
if ((Test-Path $npmrc) -and (Select-String -Path $npmrc -Pattern '^\s*node-linker\s*=\s*hoisted' -Quiet)) { Write-Ok '.npmrc node-linker=hoisted' }
else { Write-Bad '.npmrc is missing node-linker=hoisted' }
if ((Test-Path $ws) -and (Select-String -Path $ws -Pattern '^\s*nodeLinker:\s*hoisted' -Quiet)) { Write-Ok 'pnpm-workspace.yaml nodeLinker: hoisted' }
else { Write-Bad 'pnpm-workspace.yaml is missing nodeLinker: hoisted' }

Write-Host ''
if ($failures -eq 0) { Write-Host 'All checks passed.' -ForegroundColor Green; exit 0 }
Write-Host "$failures check(s) need attention." -ForegroundColor Yellow
exit 1
