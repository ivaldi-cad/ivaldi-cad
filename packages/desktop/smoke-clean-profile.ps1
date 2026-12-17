param(
    [string]$Installer = "out/desktop/ivaldi-cad-windows-x64-setup.exe",
    [string]$ExpectedSid,
    [string]$ExpectedProfile,
    [string]$ProbeAddress
)

$ErrorActionPreference = "Stop"

if ($ExpectedSid) {
    Start-Transcript -Path (Join-Path $PSScriptRoot "smoke.log") | Out-Null
    try {
        $identity = [Security.Principal.WindowsIdentity]::GetCurrent()
        $principal = [Security.Principal.WindowsPrincipal]::new($identity)
        if ($identity.User.Value -ne $ExpectedSid -or $env:USERPROFILE -ne $ExpectedProfile -or
            $principal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) {
            throw "Child did not start in the requested standard-user profile (actual SID $($identity.User.Value), profile $env:USERPROFILE)"
        }
        "New standard-user profile: $env:USERPROFILE ($ExpectedSid)"
        $local = [Environment]::GetFolderPath("LocalApplicationData")
        if ($local -ne (Join-Path $ExpectedProfile "AppData\Local")) { throw "Windows did not load the expected profile folders" }
        $uninstallKey = "HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\IvaldiCAD-Internal_is1"
        $data = Join-Path $local "Ivaldi CAD\data"
        $app = Join-Path $local "Programs\Ivaldi CAD"
        if ((Test-Path $data) -or (Test-Path $app) -or (Test-Path $uninstallKey)) { throw "Profile already has Ivaldi CAD data" }
        $nodeOnPath = & cmd.exe /d /c "where.exe node.exe 2>nul"
        if ($LASTEXITCODE -ne 1 -or $nodeOnPath -or (Get-Command node.exe -ErrorAction SilentlyContinue)) {
            throw "Node is discoverable from the new profile: $nodeOnPath"
        }
        "The new user's unchanged PATH resolves no Node executable."

        Remove-Item Env:IVALDI_DATA,Env:IVALDI_BACKUP,Env:NODE_OPTIONS,Env:NODE_PATH -ErrorAction SilentlyContinue
        $silent = "/VERYSILENT", "/SUPPRESSMSGBOXES", "/NORESTART"
        "Installing the EXE in $app"
        $setupLog = '/LOG="{0}"' -f (Join-Path $PSScriptRoot "setup.log")
        $setup = Start-Process -FilePath $Installer -ArgumentList ($silent + $setupLog) -Wait -PassThru
        if ($setup.ExitCode -ne 0 -or -not (Test-Path $uninstallKey)) { throw "Install failed with exit $($setup.ExitCode)" }
        $shortcut = Join-Path ([Environment]::GetFolderPath("Programs")) "Ivaldi CAD\Ivaldi CAD.lnk"
        if (-not (Test-Path -LiteralPath $shortcut)) { throw "The per-user Start menu shortcut is missing" }
        $launcher = (New-Object -ComObject WScript.Shell).CreateShortcut($shortcut).TargetPath
        if ($launcher -ne (Join-Path $app "packages\desktop\Ivaldi CAD.cmd")) { throw "The Start menu shortcut targets $launcher" }
        & (Join-Path $app "runtime/node.exe") (Join-Path $PSScriptRoot "smoke-installer.mjs") $launcher $ProbeAddress
        if ($LASTEXITCODE -ne 0) { throw "Bundled runtime or browser smoke failed with exit $LASTEXITCODE" }
        $saved = @(Get-ChildItem -LiteralPath (Join-Path $data "designs") -File -Recurse -Filter "*.json")
        if ($saved.Count -ne 1) { throw "Expected one design in the new user's data directory" }
        $before = (Get-FileHash -LiteralPath $saved[0].FullName).Hash
        $uninstallLog = '/LOG="{0}"' -f (Join-Path $PSScriptRoot "uninstall.log")
        $uninstall = Start-Process -FilePath (Join-Path $app "unins000.exe") -ArgumentList ($silent + $uninstallLog) -Wait -PassThru
        if ($uninstall.ExitCode -ne 0) { throw "Uninstall failed with exit $($uninstall.ExitCode)" }
        for ($i = 0; $i -lt 30 -and (Test-Path $app); $i++) { Start-Sleep -Seconds 1 }
        if ((Test-Path $app) -or (Test-Path $uninstallKey) -or (Test-Path $shortcut)) { throw "Uninstall left program files, Windows registration or shortcut" }
        if ((Get-FileHash -LiteralPath $saved[0].FullName).Hash -ne $before) { throw "Uninstall changed the saved design" }
        "Uninstall removed files, registration and shortcut; design bytes survived (SHA-256 $before)."
        Set-Content -LiteralPath (Join-Path $PSScriptRoot "passed") -Value "passed"
    }
    finally { Stop-Transcript | Out-Null }
    return
}

# Account and firewall changes must run only on a disposable GitHub-hosted Windows runner.
if ($env:GITHUB_ACTIONS -ne "true" -or $env:RUNNER_ENVIRONMENT -ne "github-hosted") { throw "This test needs a GitHub-hosted runner." }
$name = "Ivaldi_" + [guid]::NewGuid().ToString("N").Substring(0, 10)
$stage = Join-Path $env:PUBLIC $name
$user = $null
$restrictedFolders = @()
$ruleGroup = "$name smoke"

function Invoke-Acl([string[]]$Arguments) {
    & icacls.exe @Arguments | Out-Null
    if ($LASTEXITCODE -ne 0) { throw "Could not apply the smoke account ACL ($LASTEXITCODE)" }
}

try {
    New-Item -ItemType Directory -Path $stage | Out-Null
    $source = (Resolve-Path -LiteralPath $Installer).Path
    $exe = Join-Path $stage "ivaldi-cad-windows-x64-setup.exe"
    Copy-Item -LiteralPath $source -Destination $exe
    $head = git rev-parse HEAD
    if ($LASTEXITCODE -ne 0) { throw "Could not identify the built checkout" }
    $hash = (Get-FileHash -LiteralPath $exe).Hash.ToLowerInvariant()
    $expected = ((Get-Content -LiteralPath "$source.sha256") -split " ")[0]
    if ($hash -cne $expected) { throw "Installer checksum mismatch" }
    "CI installer source HEAD: $head"
    "CI installer SHA-256: $hash"
    "Matches attached EXE: $($hash -ceq '5adf9a6b1da5509d57106db8f915ca9ab5d3f350da19cd798fd868c19672abcc')"

    Copy-Item -LiteralPath $PSCommandPath,(Join-Path $PSScriptRoot "smoke-installer.mjs") -Destination $stage
    $modules = New-Item -ItemType Directory -Path (Join-Path $stage "node_modules")
    Copy-Item -LiteralPath "node_modules/playwright","node_modules/playwright-core" -Destination $modules.FullName -Recurse

    $password = ConvertTo-SecureString -String ([guid]::NewGuid().ToString("N") + "a!A5") -AsPlainText -Force
    $user = New-LocalUser -Name $name -Password $password
    $users = Get-LocalGroup -SID "S-1-5-32-545"
    if (-not (Get-LocalGroupMember -Group $users | Where-Object SID -eq $user.SID)) {
        Add-LocalGroupMember -Group $users -Member $user
    }
    $aclSid = "*$($user.SID.Value)"
    Invoke-Acl @($stage, "/grant", "${aclSid}:(OI)(CI)M")
    $profileKey = "HKLM:\SOFTWARE\Microsoft\Windows NT\CurrentVersion\ProfileList"
    $profileRoot = [Environment]::ExpandEnvironmentVariables((Get-ItemProperty -Path $profileKey).ProfilesDirectory)
    $profile = Join-Path $profileRoot $name
    if ((Test-Path $profile) -or (Test-Path (Join-Path $profileKey $user.SID.Value))) { throw "Smoke profile already exists" }

    # Hide preinstalled Node from this account alone, including the runner's tool cache.
    $machinePath = [Environment]::GetEnvironmentVariable("Path", "Machine") -split ";"
    $nodeFolders = @($machinePath | ForEach-Object { [Environment]::ExpandEnvironmentVariables($_.Trim().Trim('"')) } |
        Where-Object { $_ -and (Test-Path -LiteralPath (Join-Path $_ "node.exe") -PathType Leaf) })
    $nodeFolders += (Join-Path $env:RUNNER_TOOL_CACHE "node"), (Join-Path $env:ProgramFiles "nodejs")
    foreach ($folder in ($nodeFolders | Select-Object -Unique)) {
        if (-not (Test-Path -LiteralPath $folder -PathType Container)) { continue }
        if ($folder.StartsWith($env:SystemRoot + "\", [StringComparison]::OrdinalIgnoreCase)) {
            throw "Unexpected Node installation in a Windows system directory: $folder"
        }
        Invoke-Acl @($folder, "/deny", "${aclSid}:(OI)(CI)RX")
        $restrictedFolders += $folder
    }

    try {
        $address = Resolve-DnsName nodejs.org -Type A -ErrorAction Stop |
            Where-Object IPAddress | Select-Object -First 1 -ExpandProperty IPAddress
        $client = [Net.Sockets.TcpClient]::new()
        try { $client.ConnectAsync($address, 443).Wait(4000) | Out-Null; if (-not $client.Connected) { throw "TCP control timed out" } }
        finally { $client.Dispose() }
        if (Get-NetFirewallProfile -PolicyStore ActiveStore | Where-Object { $_.Enabled -ne "True" }) {
            throw "One or more Windows Firewall profiles are disabled"
        }
        $node = Join-Path $profile "AppData\Local\Programs\Ivaldi CAD\runtime\node.exe"
        $edge = Join-Path ${env:ProgramFiles(x86)} "Microsoft\Edge\Application\msedge.exe"
        $remote = "0.0.0.0-126.255.255.255", "128.0.0.0-255.255.255.255", "::2-ffff:ffff:ffff:ffff:ffff:ffff:ffff:ffff"
        foreach ($program in $exe,$node,$edge) {
            $rule = @{ DisplayName = "Smoke block $(Split-Path -Leaf $program)"; Group = $ruleGroup; Program = $program;
                Direction = "Outbound"; Action = "Block"; RemoteAddress = $remote; Profile = "Any" }
            New-NetFirewallRule @rule | Out-Null
        }
        $ProbeAddress = $address
        "Non-loopback outbound block applied to setup, bundled Node and Edge only."
    }
    catch {
        Remove-NetFirewallRule -Group $ruleGroup -ErrorAction SilentlyContinue
        Write-Warning "Could not verify process-scoped firewall isolation: $_"
        $ProbeAddress = ""
    }

    $script = Join-Path $stage (Split-Path -Leaf $PSCommandPath)
    $arguments = '-NoProfile -NonInteractive -ExecutionPolicy Bypass -File "{0}" -Installer "{1}" -ExpectedSid {2} -ExpectedProfile "{3}"' -f $script,$exe,$user.SID.Value,$profile
    if ($ProbeAddress) { $arguments += " -ProbeAddress $ProbeAddress" }
    # Start-Process with redirection copies the runner's environment. Leave ProcessStartInfo.Environment
    # untouched so Windows supplies the credentialed user's environment together with the profile.
    $launch = [Diagnostics.ProcessStartInfo]::new()
    $launch.FileName = Join-Path $env:SystemRoot "System32\WindowsPowerShell\v1.0\powershell.exe"
    $launch.Arguments = $arguments
    $launch.Domain = $env:COMPUTERNAME
    $launch.UserName = $name
    $launch.Password = $password
    $launch.WorkingDirectory = $stage
    $launch.LoadUserProfile = $true
    $launch.UseShellExecute = $false
    $launch.CreateNoWindow = $true
    $launch.RedirectStandardOutput = $true
    $launch.RedirectStandardError = $true
    "Starting the clean-profile child directly as $($user.SID.Value), with its Windows profile loaded."
    $child = [Diagnostics.Process]::Start($launch)
    $stdout = $child.StandardOutput.ReadToEndAsync()
    $stderr = $child.StandardError.ReadToEndAsync()
    "Clean-profile process ID: $($child.Id)"
    if (-not $child.WaitForExit(300000)) {
        Stop-Process -Id $child.Id -Force -ErrorAction SilentlyContinue
        throw "Clean-profile process exceeded five minutes (PID $($child.Id))"
    }
    $stdout.GetAwaiter().GetResult()
    $childErrors = $stderr.GetAwaiter().GetResult()
    if ($childErrors) { $childErrors }
    if ($child.ExitCode -ne 0 -or -not (Test-Path (Join-Path $stage "passed"))) {
        throw "Clean-profile child did not pass (exit $($child.ExitCode))"
    }
}
catch {
    foreach ($log in "smoke.log","setup.log","uninstall.log") {
        $logPath = Join-Path $stage $log
        if (Test-Path -LiteralPath $logPath) {
            "Tail of ${log}:"
            Get-Content -LiteralPath $logPath -Tail 28 -ErrorAction Continue
        }
    }
    throw
}
finally {
    Remove-NetFirewallRule -Group $ruleGroup -ErrorAction SilentlyContinue
    foreach ($folder in $restrictedFolders) { Invoke-Acl @($folder, "/remove:d", $aclSid) }
    if ($user) { Remove-LocalUser -SID $user.SID }
}
