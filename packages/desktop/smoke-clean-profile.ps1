# Installs and uses the built installer as two brand new Windows users, the second with a space and accented letters in
# every folder name. It makes accounts and firewall rules, so it only runs on a throwaway GitHub runner.
# With -ExpectedSid it is the part that runs as the new user.
param(
    [string]$Installer = "out/desktop/ivaldi-cad-windows-x64-setup.exe",
    [string]$ExpectedSid,
    [string]$Blocked,
    [string]$Culture
)

$ErrorActionPreference = "Stop"

. (Join-Path $PSScriptRoot "new-user.ps1")
[Console]::OutputEncoding = [Text.Encoding]::UTF8

if ($ExpectedSid) {
    $local = Assert-NewUser $ExpectedSid $Blocked
    $Installer = Join-Path $PSScriptRoot "ivaldi-cad-windows-x64-setup.exe"
    $app = Join-Path $local "Programs\Ivaldi CAD"
    $data = Join-Path $local "Ivaldi CAD\data"
    $shortcut = Join-Path ([Environment]::GetFolderPath("Programs")) "Ivaldi CAD\Ivaldi CAD.lnk"
    $registered = "HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\IvaldiCAD-Internal_is1"
    foreach ($path in $app,$data,$shortcut,$registered) { Assert-True (-not (Test-Path -LiteralPath $path)) "The new profile already has $path" }

    # Dates and numbers as in another country, with a comma for the decimal sign (E45).
    Set-Culture $Culture

    function Invoke-App([string]$Phase, [string]$Node = (Join-Path (Get-Version $app) "runtime\node.exe")) {
        # The shortcut's own target. Asking the shell for it proves the Start menu entry points at the installed app.
        $launcher = Join-Path $app "packages\desktop\Ivaldi CAD.cmd"
        Assert-True ((New-Object -ComObject WScript.Shell).CreateShortcut($shortcut).TargetPath -eq $launcher) "The Start menu entry points elsewhere"
        & $Node (Join-Path $PSScriptRoot "smoke-installer.mjs") $launcher $Phase $Blocked $Culture 2
        Assert-True ($LASTEXITCODE -eq 0) "The installed app failed its '$Phase' check"
    }

    Invoke-Setup $Installer "install.log"
    foreach ($notice in "runtime\LICENSE.txt","Inno Setup License.txt","THIRD_PARTY.md","node_modules\three\LICENSE") {
        Assert-True (Test-Path -LiteralPath (Join-Path (Get-Version $app) $notice)) "The installed app has no $notice"
    }
    "Installed in $(Get-Version $app)"
    # The first start on this profile, on a computer of two processors (E45). A copy of Node does the timing: the installed
    # one has then never run, and starts as cold as everything else.
    $copy = Join-Path $PSScriptRoot "node.exe"
    Copy-Item -LiteralPath (Join-Path (Get-Version $app) "runtime\node.exe") -Destination $copy
    $me = [Diagnostics.Process]::GetCurrentProcess()
    $every = $me.ProcessorAffinity
    $me.ProcessorAffinity = 3
    try { Invoke-App "open" $copy } finally { $me.ProcessorAffinity = $every }
    Invoke-App "save"
    $before = Get-Saved $data
    Assert-True ($before -match "Sample bed v1\.json") "No saved design in $data"

    Invoke-Setup $Installer "install-again.log"
    Assert-True ((Get-Saved $data) -ceq $before) "Installing again changed the saved files"
    Assert-True ((Get-Content -Raw -LiteralPath (Join-Path $app "packages\desktop\Ivaldi CAD.cmd")) -match "rem before: none\r\n") "The same version again was taken for an update"
    "Installed a second time; every saved file is the same."
    Invoke-App "find"

    Invoke-Setup (Join-Path $app "unins000.exe") "uninstall.log"
    # The uninstaller hands over to a copy of itself, which removes the last files just after it returns.
    for ($i = 0; $i -lt 30 -and (Test-Path -LiteralPath $app); $i++) { Start-Sleep -Seconds 1 }
    foreach ($path in $app,$shortcut,$registered) { Assert-True (-not (Test-Path -LiteralPath $path)) "Uninstalling left $path" }
    Assert-True ((Get-Saved $data) -ceq $before) "Uninstalling changed the saved files"
    "Uninstalled: the program, Start menu entry and registration are gone, and every saved file is the same:"
    $before
    "PASSED"
    return
}

$source = (Resolve-Path -LiteralPath $Installer).Path
$hash = (Get-FileHash -LiteralPath $source).Hash.ToLowerInvariant()
Assert-True ($hash -ceq ((Get-Content -LiteralPath "$source.sha256") -split " ")[0]) "The installer does not match its .sha256 file"
"Commit $(git rev-parse HEAD), installer SHA-256 $hash, $((Get-Item -LiteralPath $source).Length) bytes"

$Blocked = Get-BlockedAddress
$files = $source, (Join-Path $PSScriptRoot "smoke-installer.mjs"), (Join-Path $PSScriptRoot "smoke-watch.ps1")
$tag = [guid]::NewGuid().ToString("N").Substring(0, 5)
Test-NewUser "Ivaldi_$tag" $PSCommandPath $files $Blocked -More "-Culture de-DE"
# Written as character codes: Windows PowerShell reads this file without its accents otherwise. "Zoe Muller", accented.
Test-NewUser "Zo$([char]0xEB) M$([char]0xFC)ller $tag" $PSCommandPath $files $Blocked -More "-Culture ja-JP"
