# Runs the whole launcher test file as a new standard Windows user, the way a person runs the app. The runner's own
# account is the built-in administrator: its folders belong to the Administrators group, which the launcher refuses.
param([Parameter(Mandatory)][string]$UserName, [string]$Package)

$ErrorActionPreference = "Stop"
. (Join-Path $PSScriptRoot "new-user.ps1")
[Console]::OutputEncoding = [Text.Encoding]::UTF8

$checkout = (Get-Location).Path
$user = New-TestUser $UserName
try {
    foreach ($folder in @($checkout, $Package | Where-Object { $_ })) {
        Invoke-Acl @($folder, "/grant", "*$($user.Sid):(OI)(CI)M")
        for ($parent = Split-Path $folder; $parent -and $parent -ne (Split-Path $parent -Qualifier) + "\"; $parent = Split-Path $parent) {
            Invoke-Acl @($parent, "/grant", "*$($user.Sid):RX")
        }
    }
    $node = (Get-Command node.exe).Source
    $command = "[Console]::OutputEncoding = [Text.Encoding]::UTF8; "
    if ($Package) { $command += "`$env:IVALDI_WINDOWS_PACKAGE = '$Package'; " }
    $command += "whoami; & '$node' --test tests/desktop-launch.test.mjs; exit `$LASTEXITCODE"
    $run = Invoke-AsUser $user $checkout "-Command `"$command`""
    $run.Output
    Assert-True ($run.Ok -and $run.Output -match "(?m)^(# |\W )pass [1-9]" -and $run.Output -match "(?m)^(# |\W )skipped 0") "The launcher tests did not all pass"
}
finally { Remove-LocalUser -SID $user.Sid }
