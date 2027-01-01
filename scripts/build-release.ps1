param(
  [string]$GameDir = '',
  [switch]$SkipMod
)

$ErrorActionPreference = 'Stop'

$repoRoot = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$companionDir = Join-Path $repoRoot 'companion'
$modProj = Join-Path $repoRoot 'mod\DiscoCompanion.Mod\DiscoCompanion.Mod.csproj'
$releaseDir = Join-Path $repoRoot 'release'

$pkg = Get-Content (Join-Path $companionDir 'package.json') -Raw | ConvertFrom-Json
$version = $pkg.version

if (Test-Path $releaseDir) {
  Remove-Item -Recurse -Force $releaseDir
}
New-Item -ItemType Directory -Force -Path $releaseDir | Out-Null

if (-not $SkipMod) {
  Write-Host "==> Building C# Mod (Release)..." -ForegroundColor Cyan
  $dotnetArgs = @('build', $modProj, '-c', 'Release', '-p:CopyToGame=false')
  if ($GameDir) {
    $dotnetArgs += "-p:GameDir=$GameDir"
  }
  & dotnet @dotnetArgs
  if ($LASTEXITCODE -ne 0) {
    throw "dotnet build failed with exit code $LASTEXITCODE"
  }

  $modDll = Join-Path $repoRoot 'mod\DiscoCompanion.Mod\bin\Release\net6.0\DiscoCompanion.Mod.dll'
  if (-not (Test-Path $modDll)) {
    throw "Expected compiled Mod DLL not found: $modDll"
  }

  Copy-Item $modDll (Join-Path $releaseDir 'DiscoCompanion.Mod.dll') -Force

  $modStage = Join-Path $releaseDir '_mod_stage'
  $modPluginDir = Join-Path $modStage 'BepInEx\plugins\DiscoCompanion'
  New-Item -ItemType Directory -Force -Path $modPluginDir | Out-Null
  Copy-Item $modDll $modPluginDir -Force

  $modZip = Join-Path $releaseDir "DiscoCompanion-Mod-v$version.zip"
  Compress-Archive -Path (Join-Path $modStage 'BepInEx') -DestinationPath $modZip -Force
  Remove-Item -Recurse -Force $modStage
}

Write-Host "==> Building and packaging Electron companion (v$version)..." -ForegroundColor Cyan
Push-Location $companionDir
try {
  & pnpm run dist
  if ($LASTEXITCODE -ne 0) {
    throw "pnpm run dist failed with exit code $LASTEXITCODE"
  }
} finally {
  Pop-Location
}

$electronReleaseDir = Join-Path $companionDir 'release'
$artifacts = @(
  "DiscoCompanion-v$version-win-x64-Setup.exe",
  "DiscoCompanion-v$version-win-x64-Portable.zip"
)

foreach ($name in $artifacts) {
  $src = Join-Path $electronReleaseDir $name
  if (Test-Path $src) {
    Copy-Item $src (Join-Path $releaseDir $name) -Force
  } else {
    Write-Warning "Expected Electron artifact not found: $src"
  }
}

Write-Host "`n==> Release artifacts ready in: $releaseDir" -ForegroundColor Green
Get-ChildItem $releaseDir -File | Sort-Object Name | ForEach-Object {
  $mb = [math]::Round($_.Length / 1MB, 2)
  [PSCustomObject]@{
    File   = $_.Name
    SizeMB = $mb
  }
} | Format-Table -AutoSize
