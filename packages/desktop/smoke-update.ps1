# As a brand new Windows user with no network: installs the version from before step 4.6, saves a design and changes the
# settings, stops an update halfway, updates, goes back in one step, does it again with a version that cannot start, and
# then puts the test copy beside the real one and takes it out. Every saved file is compared byte for byte each time.
# It makes an account and a firewall rule, so it only runs on a throwaway GitHub runner.
# With -ExpectedSid it is the part that runs as the new user.
param(
    # What people had installed: the setup program built from the commit before step 4.6.
    [string]$Before = "out/people-have/ivaldi-cad-windows-x64-setup.exe",
    [string]$ExpectedSid,
    [string]$Blocked
)

$ErrorActionPreference = "Stop"

. (Join-Path $PSScriptRoot "new-user.ps1")
[Console]::OutputEncoding = [Text.Encoding]::UTF8

if (-not $ExpectedSid) {
    $files = @((Join-Path $PSScriptRoot "smoke-update.mjs"))
    $setups = Join-Path $env:RUNNER_TEMP "setups"
    New-Item -ItemType Directory -Path $setups | Out-Null
    foreach ($setup in @{ before = $Before; newer = "out/desktop/ivaldi-cad-windows-x64-setup.exe"; test = "out/desktop/ivaldi-cad-test-windows-x64-setup.exe"; broken = "out/desktop/broken.exe" }.GetEnumerator()) {
        $files += Join-Path $setups "$($setup.Key).exe"
        Copy-Item -LiteralPath $setup.Value -Destination $files[-1]
        "$($setup.Key): SHA-256 $((Get-FileHash -LiteralPath $files[-1]).Hash.ToLowerInvariant())"
    }
    # As character codes: Windows PowerShell reads this file without its accents otherwise. "Zoe Muller", accented.
    Test-NewUser "Zo$([char]0xEB) M$([char]0xFC)ller $([guid]::NewGuid().ToString("N").Substring(0, 5))" $PSCommandPath $files (Get-BlockedAddress) 9
    return
}

$local = Assert-NewUser $ExpectedSid $Blocked
$clock = [Diagnostics.Stopwatch]::StartNew()
function Say([string]$Text) { Write-Host ("[{0:mm\:ss}] {1}" -f $clock.Elapsed, $Text) }

function Get-Copy([string]$Name, [string]$Id) {
    $menu = Join-Path ([Environment]::GetFolderPath("Programs")) $Name
    [pscustomobject]@{
        Name = $Name
        App = Join-Path $local "Programs\$Name"
        Data = Join-Path $local "$Name\data"
        Door = Join-Path $local "Programs\$Name\packages\desktop\Ivaldi CAD.cmd"
        Shortcut = Join-Path $menu "$Name.lnk"
        Back = Join-Path $menu "Go back to the last version of $Name.lnk"
        Registered = "HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\${Id}_is1"
    }
}
function Get-Target([string]$Shortcut) { (New-Object -ComObject WScript.Shell).CreateShortcut($Shortcut).TargetPath }
function Install([string]$Setup, [string]$Log) { Invoke-Setup (Join-Path $PSScriptRoot "$Setup.exe") "$Log.log" }
function Uninstall($Copy) {
    Invoke-Setup (Join-Path $Copy.App "unins000.exe") "uninstall $($Copy.Name).log"
    # The uninstaller hands over to a copy of itself, which removes the last files just after it returns.
    for ($i = 0; $i -lt 30 -and (Test-Path -LiteralPath (Join-Path $Copy.App "unins000.exe")); $i++) { Start-Sleep -Seconds 1 }
    foreach ($path in $Copy.Shortcut,$Copy.Back,$Copy.Registered,(Join-Path $Copy.App "v"),$Copy.Door) { Assert-True (-not (Test-Path -LiteralPath $path)) "Uninstalling left $path" }
}
function Invoke-Screen([string]$Phase, [string[]]$More = @()) {
    # The version from before the update is there to run the check even when the newest has no Node that runs.
    $node = Join-Path $real.App "runtime\node.exe"
    if (-not (Test-Path -LiteralPath $node)) { $node = Join-Path (Get-Version $real.App) "runtime\node.exe" }
    & $node (Join-Path $PSScriptRoot "smoke-update.mjs") $Phase $Blocked (Get-Target $real.Shortcut) @More
    Assert-True ($LASTEXITCODE -eq 0) "The installed app failed its '$Phase' check"
}
function Assert-Kept([string]$After) {
    Assert-True ((Get-Saved $real.Data) -ceq $script:saved) "$After changed the saved files"
    Assert-True ((Get-Content -Raw -LiteralPath $settings) -ceq $ours) "$After changed the .env file"
    Say "$After left every saved file the same, byte for byte, and the .env file too."
}
# Someone forgot to close the app. Setup cannot close it by itself, and with nobody there to ask it stops.
function Assert-OpenCopyStopsSetup {
    $door = Get-Target $real.Shortcut
    $version = Get-Version $real.App
    $open = Start-Process -FilePath $env:ComSpec -ArgumentList ('/d /s /c ""{0}" --no-browser"' -f $door) -WindowStyle Hidden -PassThru
    for ($i = 0; ; $i++) {
        try { if ((Invoke-WebRequest -UseBasicParsing -Uri "http://127.0.0.1:5999").StatusCode -eq 200) { break } } catch { Assert-True ($i -lt 60) "The copy to install over did not open" }
        Start-Sleep -Milliseconds 500
    }
    $setup = Start-Process -FilePath (Join-Path $PSScriptRoot "broken.exe") -ArgumentList "/VERYSILENT", "/SUPPRESSMSGBOXES", "/NORESTART" -Wait -PassThru
    Assert-True ($setup.ExitCode -eq 5) "Setup over an open copy ended with $($setup.ExitCode)"
    Assert-True ((Invoke-WebRequest -UseBasicParsing -Uri "http://127.0.0.1:5999").StatusCode -eq 200) "Setup stopped the open copy"
    & taskkill.exe /pid $open.Id /t /f | Out-Null
    Assert-True ($open.WaitForExit(10000) -and (Get-Version $real.App) -eq $version) "Setup changed the version under an open copy"
    Assert-Kept "An update refused because the app was open"
}
function Step-Back([string]$To) {
    & (Get-Target $real.Back) --no-pause
    Assert-True ($LASTEXITCODE -eq 0) "Going back failed"
    Assert-True ((Get-Version $real.App) -eq $To) "Going back opened $(Get-Version $real.App), not $To"
    Say "One step back: the shortcut opens $To again."
}

$real = Get-Copy "Ivaldi CAD" "IvaldiCAD-Internal"
$test = Get-Copy "Ivaldi CAD Test" "IvaldiCAD-Test"
foreach ($path in $real.App,$real.Data,$test.App,$test.Data) { Assert-True (-not (Test-Path -LiteralPath $path)) "The new profile already has $path" }
$settings = Join-Path $real.App ".env"
$ours = "PORT=5999`r`nIVALDI_BACKUP=off`r`n"

Install "before" "before"
Assert-True ((Get-Version $real.App) -eq $real.App) "The version from before is not the one from before step 4.6"
[IO.File]::WriteAllText($settings, $ours)
Invoke-Screen "set"
$saved = Get-Saved $real.Data
Assert-True ($saved -match "Sample bed v1\.json") "No saved design in $($real.Data)"
Say "The version from before is in use: a design saved, the settings changed."

# Stopped halfway, as when the power goes: its processes are ended once the first of the big folders is there.
$oldDoor = Get-Content -Raw -LiteralPath $real.Door
$setup = Start-Process -FilePath (Join-Path $PSScriptRoot "newer.exe") -ArgumentList "/VERYSILENT", "/SUPPRESSMSGBOXES", "/NORESTART" -PassThru
for ($i = 0; $i -lt 3000 -and -not (Test-Path (Join-Path $real.App "v\*\node_modules")); $i++) { Start-Sleep -Milliseconds 20 }
& taskkill.exe /pid $setup.Id /t /f | Out-Null
$half = Get-ChildItem -LiteralPath (Join-Path $real.App "v")
Assert-True ($half -and -not (Test-Path -LiteralPath (Join-Path $half.FullName "door.cmd"))) "The update was not stopped halfway"
Say "An update stopped halfway, with $(@(Get-ChildItem -LiteralPath $half.FullName -Recurse -File).Count) of its files there."
Assert-True ((Get-Content -Raw -LiteralPath $real.Door) -ceq $oldDoor) "The stopped update changed what the shortcut opens"
Assert-Kept "The stopped update"
Invoke-Screen "check"

Install "newer" "update"
$newer = Get-Version $real.App
Assert-True ($newer -eq $half.FullName) "The update opens $newer"
Assert-Kept "The update"
Invoke-Screen "more"
# A design as a still newer version would save it. Neither version here can open it, and both must say so and leave it.
$bed = Join-Path $real.Data "designs\Installer test\Smoke\Sample bed v1.json"
$text = [IO.File]::ReadAllText($bed).Replace("gerarden-cad/design@1", "gerarden-cad/design@2").Replace('"Sample bed"', '"Newer bed"')
[IO.File]::WriteAllText((Join-Path (Split-Path $bed) "Newer bed v1.json"), $text)
Invoke-Screen "check"
$saved = Get-Saved $real.Data
Assert-True ($saved -match "Sample bed v2\.json" -and $saved -match "\.pdf") "The newer version saved nothing"

Step-Back $real.App
Assert-Kept "Going back"
Invoke-Screen "check"
Assert-Kept "Opening every design in the version from before"

Install "broken" "broken"
$broken = Get-Version $real.App
Assert-True ($broken -ne $real.App -and $broken -ne $newer) "The version that cannot start is not the one the shortcut opens"
Assert-True (-not (Test-Path -LiteralPath $newer)) "A version nobody can go back to is still there"
Invoke-Screen "broken"
Step-Back $real.App
Assert-Kept "A version that cannot start, and going back from it,"
Invoke-Screen "check"

# Two bad updates in a row: the step back skips the one that never started.
Install "broken" "broken again"
Install "newer" "update after broken"
Step-Back $real.App
Install "newer" "update again"
Assert-Kept "Three more updates"
Invoke-Screen "check"
# From here on the version from before step 4.6 is two updates old, so it goes, and the step back is to the newer one.
Assert-OpenCopyStopsSetup
Install "broken" "broken over newer"
foreach ($folder in "node_modules","runtime") { Assert-True (-not (Test-Path -LiteralPath (Join-Path $real.App $folder))) "The oldest version's $folder is still there" }
Step-Back $newer
Assert-Kept "Going back between two versions made since step 4.6"

Install "test" "test copy"
Assert-True ((Get-Target $test.Shortcut) -eq $test.Door) "The test copy's Start menu entry points elsewhere"
$names = foreach ($copy in $real,$test) { (Get-ItemProperty -LiteralPath $copy.Registered).DisplayName }
Say "In the list of installed programs: $($names -join ', ')."
Assert-True ($names[0] -like "Ivaldi CAD (Internal Test)*" -and $names[1] -like "Ivaldi CAD Test*") "The two copies are not both in the list by their own names"
Invoke-Screen "beside" $test.Door
Assert-Kept "The test copy, open beside the real one,"
$tested = Get-Saved $test.Data
$program = Get-Saved $real.App
Uninstall $test
Assert-True (-not (Test-Path -LiteralPath $test.App)) "Uninstalling left $($test.App)"
Assert-True ((Get-Saved $real.App) -ceq $program) "Taking out the test copy changed the real one's program"
Assert-True ((Get-Saved $test.Data) -ceq $tested) "Taking out the test copy changed its designs"
foreach ($path in $real.Shortcut,$real.Back,$real.Registered) { Assert-True (Test-Path -LiteralPath $path) "Taking out the test copy took $path" }
Assert-Kept "Taking out the test copy"
Invoke-Screen "check"

Uninstall $real
Assert-Kept "Uninstalling"
$left = @(Get-ChildItem -LiteralPath $real.App -Recurse -File -Force | ForEach-Object Name)
Assert-True (($left -join ",") -eq ".env") "Uninstalling left $($left -join ', ')"
Say "Uninstalled: only the person's own .env is left in the program folder."
"PASSED"
