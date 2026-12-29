#Requires -RunAsAdministrator
# Pane Windows v1.1.0 installer for Microsoft Edge (Windows)
# ADD-ONLY: never uninstalls or removes anything - AI Panes is left untouched.
$ErrorActionPreference = 'Stop'

$PwId      = 'ognoppaoepjgggicjmippciamdlmcdjm'   # Pane Windows
$AiId      = 'mbajlplhbaphbemhhlimeledmklgcboo'   # AI Panes
$CrxZipUrl = 'https://github.com/piemanny/pane-windows/releases/download/v1.1.0/pane-windows-crx-1.1.0.zip'
$ExpectSha = '050d392463874de203371f9fe3df166c95a4e34356d6dd4e9b60282ac0ddcfb0'

Write-Host "`n=== Pane Windows v1.1.0 installer (add-only, deletes nothing) ===" -ForegroundColor Cyan

# ---------- 1. Show current policies (read-only) ----------
$AllowKey = 'HKLM:\SOFTWARE\Policies\Microsoft\Edge\ExtensionInstallAllowlist'
$BlockKey = 'HKLM:\SOFTWARE\Policies\Microsoft\Edge\ExtensionInstallBlocklist'
$ForceKey = 'HKLM:\SOFTWARE\Policies\Microsoft\Edge\ExtensionInstallForcelist'

Write-Host "`nCurrent ExtensionInstallAllowlist:"
if (Test-Path $AllowKey) {
    (Get-ItemProperty $AllowKey).PSObject.Properties |
        Where-Object { $_.Name -notlike 'PS*' } |
        ForEach-Object { Write-Host ("  {0} = {1}" -f $_.Name, $_.Value) }
} else { Write-Host "  (none yet)" }

foreach ($pair in @(@('Blocklist',$BlockKey), @('Forcelist',$ForceKey))) {
    $label = $pair[0]; $key = $pair[1]
    if (Test-Path $key) {
        $props = (Get-ItemProperty $key).PSObject.Properties |
                 Where-Object { $_.Name -notlike 'PS*' } |
                 ForEach-Object { "{0}={1}" -f $_.Name, $_.Value }
        if ($props) {
            Write-Host "`nExisting ExtensionInstall$label entries:"
            $props | ForEach-Object { Write-Host "  $_" }
            foreach ($p in $props) {
                if ($p -match "^\d+=\*$") {
                    Write-Warning "A '*' entry in ExtensionInstall$label blocks ALL sideloaded extensions."
                }
            }
        }
    }
}

# ---------- 2. Allowlist: ADD ONLY (never remove or overwrite) ----------
if (-not (Test-Path $AllowKey)) { New-Item -Path $AllowKey -Force | Out-Null }

function Ensure-Allowlisted([string]$Id, [string]$Name) {
    # Edge reads list policies from NUMBERED values ("1", "2", ...). Non-numeric
    # value names are ignored by Edge, so always use the next free number.
    $props = @((Get-ItemProperty $AllowKey).PSObject.Properties | Where-Object { $_.Name -notlike 'PS*' })
    if ($props | Where-Object { $_.Value -eq $Id }) {
        Write-Host "  $Name already allowlisted ($Id)"
        return
    }
    $n = 1
    while ($props | Where-Object { $_.Name -eq "$n" }) { $n++ }
    New-ItemProperty -Path $AllowKey -Name "$n" -Value $Id -PropertyType String -Force | Out-Null
    Write-Host "  Added $Name to allowlist as value $n ($Id)"
}

Write-Host "`nAdding allowlist entries (additive only - nothing is removed):"
Ensure-Allowlisted $PwId 'PaneWindows'
Ensure-Allowlisted $AiId 'AIPanes'

# ---------- 3. Download + extract + verify ----------
$dir = Join-Path $env:USERPROFILE 'Downloads\PaneWindows'
New-Item -ItemType Directory -Path $dir -Force | Out-Null
$zip = Join-Path $dir 'pane-windows-crx-1.1.0.zip'

Write-Host "`nDownloading $CrxZipUrl ..."
Invoke-WebRequest -Uri $CrxZipUrl -OutFile $zip -UseBasicParsing

Write-Host "Extracting to $dir ..."
Expand-Archive -Path $zip -DestinationPath $dir -Force

$crx = Get-ChildItem -Path $dir -Filter 'pane-windows-1.1.0.crx' | Select-Object -First 1
if (-not $crx) { throw "pane-windows-1.1.0.crx not found after extraction." }

$hash = (Get-FileHash -Path $crx.FullName -Algorithm SHA256).Hash.ToLower()
Write-Host "CRX SHA-256: $hash"
if ($hash -ne $ExpectSha) {
    throw "SHA-256 MISMATCH - expected $ExpectSha. Do not install this file."
}
Write-Host "SHA-256 OK." -ForegroundColor Green

# ---------- 4. Open things for the drag-and-drop install ----------
Write-Host "`nOpening the folder and edge://extensions ..."
Start-Process explorer.exe "/select,`"$($crx.FullName)`""

$edge = @(
    "${env:ProgramFiles(x86)}\Microsoft\Edge\Application\msedge.exe",
    "$env:ProgramFiles\Microsoft\Edge\Application\msedge.exe"
) | Where-Object { Test-Path $_ } | Select-Object -First 1
if ($edge) { Start-Process $edge 'edge://extensions' }

Write-Host @"

NEXT STEPS (manual):
  1. In the Edge window that opened (edge://extensions), keep Developer mode ON.
  2. Drag pane-windows-1.1.0.crx from the Explorer window onto the extensions page.
  3. Click "Add extension" / accept the prompt.
  4. Do NOT remove any existing card. Your AI Panes card (mbaj...) stays as-is.
  5. Restart Edge once if the policies/toggles don't apply immediately.

The script deleted nothing and uninstalled nothing.
"@ -ForegroundColor Cyan
