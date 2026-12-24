# Installs and uses the built installer as two brand new Windows users, the second with a space and accented letters in
# every folder name. It makes accounts and firewall rules, so it only runs on a throwaway GitHub runner.
# With -ExpectedSid it is the part that runs as the new user.
param(
    [string]$Installer = "out/desktop/ivaldi-cad-windows-x64-setup.exe",
    [string]$ExpectedSid,
    [string]$Blocked
)

$ErrorActionPreference = "Stop"

function Assert-True($Condition, [string]$Message) { if (-not $Condition) { throw $Message } }

if ($ExpectedSid) {
    [Console]::OutputEncoding = [Text.Encoding]::UTF8
    $identity = [Security.Principal.WindowsIdentity]::GetCurrent()
    $admin = [Security.Principal.WindowsPrincipal]::new($identity).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
    Assert-True ($identity.User.Value -eq $ExpectedSid -and -not $admin) "Not running as the new standard user"
    $local = [Environment]::GetFolderPath("LocalApplicationData")
    Assert-True ($local -eq $env:LOCALAPPDATA) "Windows did not load the new user's profile"
    & (Join-Path $PSScriptRoot "acl-report.ps1")
    "User $env:USERNAME, profile $env:USERPROFILE"

    & cmd.exe /d /c "where.exe node.exe >nul 2>nul"
    Assert-True ($LASTEXITCODE -eq 1 -and -not (Get-Command node.exe -ErrorAction SilentlyContinue)) "Node can be found from the new profile"
    "No Node on this user's path."

    $client = [Net.Sockets.TcpClient]::new()
    try { $client.ConnectAsync($Blocked, 443).Wait(4000) | Out-Null } catch { "PowerShell cannot reach ${Blocked}:443." }
    Assert-True (-not $client.Connected) "This user can still reach the network"
    $client.Dispose()

    $app = Join-Path $local "Programs\Ivaldi CAD"
    $data = Join-Path $local "Ivaldi CAD\data"
    $shortcut = Join-Path ([Environment]::GetFolderPath("Programs")) "Ivaldi CAD\Ivaldi CAD.lnk"
    $registered = "HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\IvaldiCAD-Internal_is1"
    foreach ($path in $app,$data,$shortcut,$registered) { Assert-True (-not (Test-Path -LiteralPath $path)) "The new profile already has $path" }

    function Invoke-Setup([string]$Program, [string]$Log) {
        $arguments = "/VERYSILENT", "/SUPPRESSMSGBOXES", "/NORESTART", ('/LOG="{0}"' -f (Join-Path $PSScriptRoot $Log))
        $process = Start-Process -FilePath $Program -ArgumentList $arguments -Wait -PassThru
        Assert-True ($process.ExitCode -eq 0) "$Program stopped with $($process.ExitCode)"
    }
    function Invoke-App([string]$Phase) {
        # The shortcut's own target. Asking the shell for it proves the Start menu entry points at the installed app.
        $launcher = Join-Path $app "packages\desktop\Ivaldi CAD.cmd"
        Assert-True ((New-Object -ComObject WScript.Shell).CreateShortcut($shortcut).TargetPath -eq $launcher) "The Start menu entry points elsewhere"
        & (Join-Path $app "runtime\node.exe") (Join-Path $PSScriptRoot "smoke-installer.mjs") $launcher $Phase $Blocked
        Assert-True ($LASTEXITCODE -eq 0) "The installed app failed its '$Phase' check"
    }
    function Get-Saved {
        @(Get-ChildItem -LiteralPath $data -File -Recurse | Sort-Object FullName |
            ForEach-Object { "$((Get-FileHash -LiteralPath $_.FullName).Hash) $($_.FullName)" }) -join "`n"
    }

    Invoke-Setup $Installer "install.log"
    foreach ($notice in "runtime\LICENSE.txt","Inno Setup License.txt","THIRD_PARTY.md","node_modules\three\LICENSE") {
        Assert-True (Test-Path -LiteralPath (Join-Path $app $notice)) "The installed app has no $notice"
    }
    "Installed in $app"
    Invoke-App "save"
    $before = Get-Saved
    Assert-True ($before -match "Sample bed v1\.json") "No saved design in $data"

    Invoke-Setup $Installer "install-again.log"
    Assert-True ((Get-Saved) -ceq $before) "Installing again changed the saved files"
    "Installed a second time; every saved file is the same."
    Invoke-App "find"

    Invoke-Setup (Join-Path $app "unins000.exe") "uninstall.log"
    # The uninstaller hands over to a copy of itself, which removes the last files just after it returns.
    for ($i = 0; $i -lt 30 -and (Test-Path -LiteralPath $app); $i++) { Start-Sleep -Seconds 1 }
    foreach ($path in $app,$shortcut,$registered) { Assert-True (-not (Test-Path -LiteralPath $path)) "Uninstalling left $path" }
    Assert-True ((Get-Saved) -ceq $before) "Uninstalling changed the saved files"
    "Uninstalled: the program, Start menu entry and registration are gone, and every saved file is the same:"
    $before
    "PASSED"
    return
}

Assert-True ($env:GITHUB_ACTIONS -eq "true" -and $env:RUNNER_ENVIRONMENT -eq "github-hosted") "This test needs a GitHub-hosted runner."
[Console]::OutputEncoding = [Text.Encoding]::UTF8

function Invoke-Acl([string[]]$Arguments) {
    & icacls.exe @Arguments | Out-Null
    Assert-True ($LASTEXITCODE -eq 0) "icacls failed ($LASTEXITCODE): $Arguments"
}

$source = (Resolve-Path -LiteralPath $Installer).Path
$hash = (Get-FileHash -LiteralPath $source).Hash.ToLowerInvariant()
Assert-True ($hash -ceq ((Get-Content -LiteralPath "$source.sha256") -split " ")[0]) "The installer does not match its .sha256 file"
"Commit $(git rev-parse HEAD), installer SHA-256 $hash, $((Get-Item -LiteralPath $source).Length) bytes"

# This address answers from the runner itself, so a refusal in the new user's session is the firewall's doing.
$Blocked = Resolve-DnsName nodejs.org -Type A | Where-Object IPAddress | Select-Object -First 1 -ExpandProperty IPAddress
$client = [Net.Sockets.TcpClient]::new()
Assert-True ($client.ConnectAsync($Blocked, 443).Wait(10000)) "The runner itself cannot reach ${Blocked}:443"
$client.Dispose()
Assert-True (-not (Get-NetFirewallProfile -PolicyStore ActiveStore | Where-Object { $_.Enabled -ne "True" })) "Windows Firewall is off"

function Test-NewUser([string]$Name) {
    "::group::New user $Name"
    $stage = Join-Path $env:PUBLIC $Name
    $user = $null
    $hidden = @()
    try {
        New-Item -ItemType Directory -Path (Join-Path $stage "node_modules") | Out-Null
        Copy-Item -LiteralPath $source,$PSCommandPath,(Join-Path $PSScriptRoot "smoke-installer.mjs"),(Join-Path $PSScriptRoot "acl-report.ps1") -Destination $stage
        Copy-Item -LiteralPath "node_modules/playwright","node_modules/playwright-core" -Destination (Join-Path $stage "node_modules") -Recurse

        $password = ConvertTo-SecureString -String ([guid]::NewGuid().ToString("N") + "a!A5") -AsPlainText -Force
        $user = New-LocalUser -Name $Name -Password $password
        Add-LocalGroupMember -SID "S-1-5-32-545" -Member $user -ErrorAction SilentlyContinue
        $sid = $user.SID.Value
        Invoke-Acl @($stage, "/grant", "*${sid}:(OI)(CI)M")

        # Take the runner's Node away from this user alone.
        $folders = @([Environment]::GetEnvironmentVariable("Path", "Machine") -split ";" | Where-Object { $_ -and (Test-Path -LiteralPath (Join-Path $_ "node.exe")) })
        $folders += (Join-Path $env:RUNNER_TOOL_CACHE "node"), (Join-Path $env:ProgramFiles "nodejs")
        foreach ($folder in ($folders | ForEach-Object { $_.TrimEnd("\") } | Select-Object -Unique | Where-Object { Test-Path -LiteralPath $_ })) {
            Invoke-Acl @($folder, "/deny", "*${sid}:(OI)(CI)RX")
            $hidden += $folder
        }

        # Every program this user runs, whatever it is and wherever it is installed, may only talk to this computer.
        New-NetFirewallRule -DisplayName $Name -Direction Outbound -Action Block -Profile Any -LocalUser "D:(A;;CC;;;$sid)" `
            -RemoteAddress "0.0.0.0-126.255.255.255","128.0.0.0-255.255.255.255","::2-ffff:ffff:ffff:ffff:ffff:ffff:ffff:ffff" | Out-Null

        $launch = [Diagnostics.ProcessStartInfo]::new()
        $launch.FileName = Join-Path $env:SystemRoot "System32\WindowsPowerShell\v1.0\powershell.exe"
        $launch.Arguments = '-NoProfile -NonInteractive -ExecutionPolicy Bypass -File "{0}" -Installer "{1}" -ExpectedSid {2} -Blocked {3}' -f `
            (Join-Path $stage (Split-Path -Leaf $PSCommandPath)), (Join-Path $stage (Split-Path -Leaf $source)), $sid, $Blocked
        # Environment is left alone, so Windows gives the process the new user's own variables and not the runner's.
        $launch.Domain = $env:COMPUTERNAME
        $launch.UserName = $Name
        $launch.Password = $password
        $launch.LoadUserProfile = $true
        $launch.WorkingDirectory = $stage
        $launch.UseShellExecute = $false
        $launch.CreateNoWindow = $true
        $launch.RedirectStandardOutput = $true
        $launch.RedirectStandardError = $true
        $launch.StandardOutputEncoding = [Text.Encoding]::UTF8
        $launch.StandardErrorEncoding = [Text.Encoding]::UTF8
        $child = [Diagnostics.Process]::Start($launch)
        $output = $child.StandardOutput.ReadToEndAsync()
        $errors = $child.StandardError.ReadToEndAsync()
        $finished = $child.WaitForExit(300000)
        if (-not $finished) { & taskkill.exe /pid $child.Id /t /f | Out-Null }
        $said = $output.GetAwaiter().GetResult()
        $said
        $errors.GetAwaiter().GetResult()
        if (-not $finished -or $child.ExitCode -ne 0 -or $said -notmatch "(?m)^PASSED\r?$") {
            Get-ChildItem -LiteralPath $stage -Filter "*.log" | ForEach-Object { "--- $($_.Name)"; Get-Content -LiteralPath $_.FullName -Tail 30 }
            throw "The installer test failed for $Name (finished: $finished, exit: $($child.ExitCode))"
        }
    }
    finally {
        Remove-NetFirewallRule -DisplayName $Name -ErrorAction SilentlyContinue
        foreach ($folder in $hidden) { Invoke-Acl @($folder, "/remove:d", "*$sid") }
        if ($user) { Remove-LocalUser -SID $user.SID }
        "::endgroup::"
    }
}

$tag = [guid]::NewGuid().ToString("N").Substring(0, 5)
$first = $null
try { Test-NewUser "Ivaldi_$tag" } catch { $first = $_; "$_" }
# Written as character codes: Windows PowerShell reads this file without its accents otherwise. "Zoe Muller", accented.
Test-NewUser "Zo$([char]0xEB) M$([char]0xFC)ller $tag"
if ($first) { throw $first }
