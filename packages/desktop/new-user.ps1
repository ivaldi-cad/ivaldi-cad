# Shared by the two Windows job scripts: a new standard Windows user, and running PowerShell as that user.
function Assert-True($Condition, [string]$Message) { if (-not $Condition) { throw $Message } }

function Invoke-Acl([string[]]$Arguments) {
    & icacls.exe @Arguments | Out-Null
    Assert-True ($LASTEXITCODE -eq 0) "icacls failed ($LASTEXITCODE): $Arguments"
}

function New-TestUser([string]$Name) {
    Assert-True ($env:GITHUB_ACTIONS -eq "true" -and $env:RUNNER_ENVIRONMENT -eq "github-hosted") "This makes Windows accounts, so it needs a GitHub-hosted runner."
    $password = ConvertTo-SecureString -String ([guid]::NewGuid().ToString("N") + "a!A5") -AsPlainText -Force
    $user = New-LocalUser -Name $Name -Password $password
    Add-LocalGroupMember -SID "S-1-5-32-545" -Member $user -ErrorAction SilentlyContinue
    [pscustomobject]@{ Name = $Name; Password = $password; Sid = $user.SID.Value }
}

function Invoke-AsUser($User, [string]$Folder, [string]$Arguments) {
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
    $finished = $child.WaitForExit(300000)
    if (-not $finished) { & taskkill.exe /pid $child.Id /t /f | Out-Null }
    [pscustomobject]@{ Ok = $finished -and $child.ExitCode -eq 0; Output = $output.GetAwaiter().GetResult() + $errors.GetAwaiter().GetResult() }
}
