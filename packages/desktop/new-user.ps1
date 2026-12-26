# Shared by the Windows job's scripts: a new standard Windows user, running PowerShell as that user, and the parts of a
# smoke test that every installer goes through.
function Assert-True($Condition, [string]$Message) { if (-not $Condition) { throw $Message } }

# One at a time: two users tested beside each other change the same folder's list, and one would lose its line.
function Invoke-Acl([string[]]$Arguments) {
    $turn = [Threading.Mutex]::new($false, "ivaldi-acl")
    $turn.WaitOne() | Out-Null
    try {
        & icacls.exe @Arguments | Out-Null
        Assert-True ($LASTEXITCODE -eq 0) "icacls failed ($LASTEXITCODE): $Arguments"
    } finally { $turn.ReleaseMutex(); $turn.Dispose() }
}

function New-TestUser([string]$Name) {
    Assert-True ($env:GITHUB_ACTIONS -eq "true" -and $env:RUNNER_ENVIRONMENT -eq "github-hosted") "This makes Windows accounts, so it needs a GitHub-hosted runner."
    $password = ConvertTo-SecureString -String ([guid]::NewGuid().ToString("N") + "a!A5") -AsPlainText -Force
    $user = New-LocalUser -Name $Name -Password $password
    Add-LocalGroupMember -SID "S-1-5-32-545" -Member $user -ErrorAction SilentlyContinue
    [pscustomobject]@{ Name = $Name; Password = $password; Sid = $user.SID.Value }
}

function Invoke-AsUser($User, [string]$Folder, [string]$Arguments, [int]$Minutes = 5) {
    $launch = [Diagnostics.ProcessStartInfo]::new()
    $launch.FileName = Join-Path $env:SystemRoot "System32\WindowsPowerShell\v1.0\powershell.exe"
    $launch.Arguments = "-NoProfile -NonInteractive -ExecutionPolicy Bypass $Arguments"
    # Environment is left alone, so Windows gives the process the new user's own variables and not the runner's.
    $launch.Domain = $env:COMPUTERNAME
    $launch.UserName = $User.Name
    $launch.Password = $User.Password
    $launch.LoadUserProfile = $true
    $launch.WorkingDirectory = $Folder
    $launch.UseShellExecute = $false
    $launch.CreateNoWindow = $true
    $launch.RedirectStandardOutput = $true
    $launch.RedirectStandardError = $true
    $launch.StandardOutputEncoding = [Text.Encoding]::UTF8
    $launch.StandardErrorEncoding = [Text.Encoding]::UTF8
    $child = [Diagnostics.Process]::Start($launch)
    $output = $child.StandardOutput.ReadToEndAsync()
    $errors = $child.StandardError.ReadToEndAsync()
    $finished = $child.WaitForExit($Minutes * 60000)
    if (-not $finished) { & taskkill.exe /pid $child.Id /t /f | Out-Null }
    [pscustomobject]@{ Ok = $finished -and $child.ExitCode -eq 0; Output = $output.GetAwaiter().GetResult() + $errors.GetAwaiter().GetResult() }
}

# What the parts printed: a part that printed PASSED may still have ended badly after it, and then its line FAILED counts.
function Assert-AllPassed([string]$Said, [int]$Parts) {
    $failed = [regex]::Matches($Said, "(?m)^FAILED, part .*$")
    Assert-True ($failed.Count -eq 0) ($failed.Value -join "; ")
    $passed = [regex]::Matches($Said, "(?m)^PASSED\r?$").Count
    Assert-True ($passed -eq $Parts) "$passed of the $Parts parts passed"
}

# All that Windows lets a person set without a download or a restart: the words of Windows itself in another language are a
# download, and the code page of programs that know no Unicode is the whole computer's and needs a restart. The code page of
# the black window is given to smoke-app.mjs, which opens it. New programs have the rest from their start, so a new one is asked:
# the language, one and a half, December 3, the input and the country must all be the ones in $Must.
function Set-Language([string]$Language, [int]$Country, [int]$CodePage, [string]$Must) {
    # Otherwise dates and numbers follow the words of Windows, which stay English: that undid them once (run 51898232932).
    Set-WinCultureFromLanguageListOptOut $true
    Set-WinUserLanguageList $Language -Force
    Set-WinUILanguageOverride $Language
    Set-WinHomeLocation $Country
    Set-Culture $Language
    $env:SMOKE_CODE_PAGE = $CodePage
    $is, $rest = & powershell.exe -NoProfile -NonInteractive -Command "`$ErrorActionPreference = 'Stop'; ((Get-Culture).Name, (1.5).ToString(), ([datetime]'2026-12-03').ToString('d'), ((Get-WinUserLanguageList).InputMethodTips -join ' '), (Get-WinHomeLocation).HomeLocation) -join '; '; 'The words of Windows are in ' + (Get-UICulture) + ', and old programs have code page ' + [Text.Encoding]::Default.CodePage"
    Assert-True ($LASTEXITCODE -eq 0) "Windows could not be asked for its language ($LASTEXITCODE)"
    Write-Host "Windows for this user is now: $is. $rest."
    Assert-True ($is -ceq $Must) "Windows did not take ${Language}: it is '$is', and must be '$Must'"
}

# Run as the new user: this is a clean standard account with no Node and no network. Answers with its local folder.
function Assert-NewUser([string]$ExpectedSid, [string]$Blocked) {
    $identity = [Security.Principal.WindowsIdentity]::GetCurrent()
    $admin = [Security.Principal.WindowsPrincipal]::new($identity).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
    Assert-True ($identity.User.Value -eq $ExpectedSid -and -not $admin) "Not running as the new standard user"
    $local = [Environment]::GetFolderPath("LocalApplicationData")
    Assert-True ($local -eq $env:LOCALAPPDATA) "Windows did not load the new user's profile"
    Write-Host "User $env:USERNAME, profile $env:USERPROFILE"

    & cmd.exe /d /c "where.exe node.exe >nul 2>nul"
    Assert-True ($LASTEXITCODE -eq 1 -and -not (Get-Command node.exe -ErrorAction SilentlyContinue)) "Node can be found from the new profile"
    Write-Host "No Node on this user's path."

    $client = [Net.Sockets.TcpClient]::new()
    try { $client.ConnectAsync($Blocked, 443).Wait(4000) | Out-Null } catch { Write-Host "PowerShell cannot reach ${Blocked}:443." }
    Assert-True (-not $client.Connected) "This user can still reach the network"
    $client.Dispose()
    $local
}

function Invoke-Setup([string]$Program, [string]$Log, [string]$Folder, [int]$Ends = 0) {
    $arguments = @("/VERYSILENT", "/SUPPRESSMSGBOXES", "/NORESTART", ('/LOG="{0}"' -f (Join-Path $PSScriptRoot $Log)))
    if ($Folder) { $arguments += '/DIR="{0}"' -f $Folder }
    $process = Start-Process -FilePath $Program -ArgumentList $arguments -Wait -PassThru
    Assert-True ($process.ExitCode -eq $Ends) "$Program stopped with $($process.ExitCode), not $Ends"
}
# Every file under these folders and what is in it.
function Get-Saved([string[]]$data) {
    # Not Get-FileHash, which needs half a minute for the thousands of files of a whole program folder.
    $sha = [Security.Cryptography.SHA256]::Create()
    @(Get-ChildItem -LiteralPath $data -File -Recurse | Sort-Object FullName |
        ForEach-Object { "$([BitConverter]::ToString($sha.ComputeHash([IO.File]::ReadAllBytes($_.FullName)))) $($_.FullName)" }) -join "`n"
}

# The folder of the version the shortcut opens: before step 4.6 that was the program folder itself.
function Get-Version([string]$app) {
    $door = Get-Content -Raw -LiteralPath (Join-Path $app "packages\desktop\Ivaldi CAD.cmd")
    if ($door -match "%~dp0\.\.\\\.\.\\v\\([0-9a-f]{8})\\") { Join-Path $app "v\$($Matches[1])" } else { $app }
}

# Run on the runner itself, which can reach this address, so a refusal in the new user's session is the firewall's doing.
function Get-BlockedAddress {
    $address = Resolve-DnsName nodejs.org -Type A | Where-Object IPAddress | Select-Object -First 1 -ExpandProperty IPAddress
    $client = [Net.Sockets.TcpClient]::new()
    Assert-True ($client.ConnectAsync($address, 443).Wait(10000)) "The runner itself cannot reach ${address}:443"
    $client.Dispose()
    Assert-True (-not (Get-NetFirewallProfile -PolicyStore ActiveStore | Where-Object { $_.Enabled -ne "True" })) "Windows Firewall is off"
    $address
}

# Runs $Script as a new user with no Node and no network, in a folder that holds $Files and Playwright.
function Test-NewUser([string]$Name, [string]$Script, [string[]]$Files, [string]$Blocked, [int]$Minutes = 5, [string]$More) {
    "::group::New user $Name"
    $stage = Join-Path $env:PUBLIC $Name
    $user = $null
    $hidden = @()
    try {
        New-Item -ItemType Directory -Path (Join-Path $stage "node_modules") | Out-Null
        Copy-Item -LiteralPath (@($Script, (Join-Path $PSScriptRoot "new-user.ps1"), (Join-Path $PSScriptRoot "smoke-app.mjs")) + $Files) -Destination $stage
        Copy-Item -LiteralPath "node_modules/playwright","node_modules/playwright-core" -Destination (Join-Path $stage "node_modules") -Recurse

        $user = New-TestUser $Name
        $sid = $user.Sid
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

        $run = Invoke-AsUser $user $stage ('-File "{0}" -ExpectedSid {1} -Blocked {2}' -f (Join-Path $stage (Split-Path -Leaf $Script)), $sid, $Blocked + " $More") $Minutes
        $run.Output
        if (-not $run.Ok -or $run.Output -notmatch "(?m)^PASSED\r?$") {
            Get-ChildItem -LiteralPath $stage -Filter "*.log" | ForEach-Object { "--- $($_.Name)"; Get-Content -LiteralPath $_.FullName -Tail 30 }
            throw "The installer test failed for $Name"
        }
    }
    finally {
        Remove-NetFirewallRule -DisplayName $Name -ErrorAction SilentlyContinue
        foreach ($folder in $hidden) { Invoke-Acl @($folder, "/remove:d", "*$sid") }
        if ($user) { Remove-LocalUser -SID $sid }
        "::endgroup::"
    }
}
