# As a brand new Windows user with no network: installs the version from before step 4.6, saves a design and changes the
# settings, stops an update halfway, updates, goes back in one step, does it again with a version that cannot start, and
# then puts the test copy beside the real one and takes it out. Every saved file is compared byte for byte each time.
# The worst place there is, all the way through: a program folder with & and % in its name, and the designs and their
# backup inside it, in the folder where Setup keeps the versions.
# It makes an account and a firewall rule, so it only runs on a throwaway GitHub runner.
# Two such users, beside each other to save time, each with a copy of the version from before: "update" is the updates and
# the steps back, "beside" is what Setup refuses, two bad updates in a row, and the test copy.
# With -ExpectedSid it is the part that runs as the new user.
param(
    # What people had installed: the setup program built from the commit before step 4.6.
    [string]$Before = "out/people-have/ivaldi-cad-windows-x64-setup.exe",
    [string]$ExpectedSid,
    [string]$Blocked,
    [string]$Part
)

$ErrorActionPreference = "Stop"

. (Join-Path $PSScriptRoot "new-user.ps1")
[Console]::OutputEncoding = [Text.Encoding]::UTF8
# Whoever has this file open has the turn: two browsers drawing in 3D at once are too much for one runner.
$turn = Join-Path $env:PUBLIC "ivaldi-screen-turn"
# The shop files the new users make are handed over here, for shop-set.mjs to compare on Linux.
$sets = Join-Path $env:PUBLIC "ivaldi-shop-sets"

if (-not $ExpectedSid) {
    $files = @("smoke-update.mjs", "shop-designs.mjs" | ForEach-Object { Join-Path $PSScriptRoot $_ })
    $setups = Join-Path $env:RUNNER_TEMP "setups"
    New-Item -ItemType Directory -Path $setups | Out-Null
    foreach ($setup in @{ before = $Before; newer = "out/desktop/ivaldi-cad-windows-x64-setup.exe"; test = "out/desktop/ivaldi-cad-test-windows-x64-setup.exe"; broken = "out/desktop/broken.exe" }.GetEnumerator()) {
        $files += Join-Path $setups "$($setup.Key).exe"
        Copy-Item -LiteralPath $setup.Value -Destination $files[-1]
        "$($setup.Key): SHA-256 $((Get-FileHash -LiteralPath $files[-1]).Hash.ToLowerInvariant())"
    }
    New-Item -ItemType File -Path $turn | Out-Null
    Invoke-Acl @($turn, "/grant", "*S-1-5-32-545:M")
    New-Item -ItemType Directory -Path $sets | Out-Null
    Invoke-Acl @($sets, "/grant", "*S-1-5-32-545:(OI)(CI)M")
    $address = Get-BlockedAddress
    "update", "beside" | ForEach-Object -ThrottleLimit 2 -Parallel {
        $part = $_
        Set-Location $using:PWD
        $ErrorActionPreference = "Stop"
        . (Join-Path $using:PSScriptRoot "new-user.ps1")
        # As character codes: Windows PowerShell reads this file without its accents otherwise. "Zoe Muller", accented.
        try { Test-NewUser "Zo$([char]0xEB) M$([char]0xFC)ller $([guid]::NewGuid().ToString("N").Substring(0, 5))" $using:PSCommandPath $using:files $using:address 8 "-Part $part" }
        catch { "FAILED, part ${part}: $($_.Exception.Message) $($_.ScriptStackTrace)" }
    } | Tee-Object -Variable said
    Assert-True (@([regex]::Matches(($said -join "`n"), "(?m)^PASSED\r?$")).Count -eq 2) "The two parts did not both pass"
    Copy-Item -LiteralPath $sets -Destination "out/shop-sets" -Recurse
    return
}

$local = Assert-NewUser $ExpectedSid $Blocked
$clock = [Diagnostics.Stopwatch]::StartNew()
function Say([string]$Text) { Write-Host ("[{0:mm\:ss}] {1}" -f $clock.Elapsed, $Text) }

function Get-Copy([string]$Name, [string]$Id, [string]$App, [string]$Data) {
    $menu = Join-Path ([Environment]::GetFolderPath("Programs")) $Name
    [pscustomobject]@{
        Name = $Name
        App = $App
        Data = $Data
        Door = Join-Path $App "packages\desktop\Ivaldi CAD.cmd"
        Shortcut = Join-Path $menu "$Name.lnk"
        Back = Join-Path $menu "Go back to the last version of $Name.lnk"
        Registered = "HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\${Id}_is1"
    }
}
function Get-Target([string]$Shortcut) { (New-Object -ComObject WScript.Shell).CreateShortcut($Shortcut).TargetPath }
function Install([string]$Setup, [string]$Log, [string]$Folder, [int]$Ends = 0) { Invoke-Setup (Join-Path $PSScriptRoot "$Setup.exe") "$Log.log" $Folder $Ends }
function Uninstall($Copy) {
    Invoke-Setup (Join-Path $Copy.App "unins000.exe") "uninstall $($Copy.Name).log"
    # The uninstaller hands over to a copy of itself, which removes the last files just after it returns.
    for ($i = 0; $i -lt 30 -and (Test-Path -LiteralPath (Join-Path $Copy.App "unins000.exe")); $i++) { Start-Sleep -Seconds 1 }
    foreach ($path in $Copy.Shortcut,$Copy.Back,$Copy.Registered,$Copy.Door) { Assert-True (-not (Test-Path -LiteralPath $path)) "Uninstalling left $path" }
}
# Ends a program and what it started, and sees that they have ended. What does the work of Setup is a program Setup starts.
function Stop-Program($Program, [string]$Name) {
    # Windows gives old numbers out again, so only what is younger than the program can be its own.
    $since = $Program.StartTime
    $took = [Diagnostics.Stopwatch]::StartNew()
    if (-not $Program.HasExited) { & taskkill.exe /pid $Program.Id /t /f | Out-Null }
    do {
        $under = @(Get-CimInstance Win32_Process -Filter "ParentProcessId = $($Program.Id)" | Where-Object CreationDate -ge $since)
        $under | ForEach-Object { & taskkill.exe /pid $_.ProcessId /t /f | Out-Null }
        $ended = $Program.HasExited -and -not $under
        Assert-True ($ended -or $took.Elapsed.TotalSeconds -lt 10) "$Name did not end in 10 s"
    } until ($ended)
}
function Invoke-Screen([string]$Phase, [string[]]$More = @()) {
    # The version from before the update is there to run the check even when the newest has no Node that runs.
    $node = Join-Path $real.App "runtime\node.exe"
    if (-not (Test-Path -LiteralPath $node)) { $node = Join-Path (Get-Version $real.App) "runtime\node.exe" }
    $held = $null
    $took = [Diagnostics.Stopwatch]::StartNew()
    while (-not $held) { try { $held = [IO.File]::Open($turn, "Open", "ReadWrite", "None") } catch [IO.IOException] { Assert-True ($took.Elapsed.TotalMinutes -lt 5) "The other part kept the screen for 5 minutes"; Start-Sleep -Milliseconds 200 } }
    try { & $node (Join-Path $PSScriptRoot "smoke-update.mjs") $Phase $Blocked (Get-Target $real.Shortcut) $port $real.Data @More } finally { $held.Dispose() }
    Say "Screen check '$Phase' done."
    Assert-True ($LASTEXITCODE -eq 0) "The installed app failed its '$Phase' check"
}
# All that Windows lets a person set without a download or a restart: the words of Windows itself in another language are a
# download, and the code page of programs that know no Unicode is the whole computer's and needs a restart. New programs
# have it from their start. The last line says what one sees.
function Set-Language([string]$Language, [int]$Country, [int]$CodePage) {
    Set-Culture $Language
    Set-WinHomeLocation $Country
    Set-WinUserLanguageList $Language -Force
    Set-WinUILanguageOverride $Language
    if (-not (Test-Path "HKCU:\Console")) { New-Item "HKCU:\Console" | Out-Null }
    Set-ItemProperty "HKCU:\Console" CodePage $CodePage -Type DWord
    $said = Join-Path $PSScriptRoot "language.txt"
    $ask = "'{0}; one and a half is {1}; today is {2}; words in {3}; input {4}; country {5}; ' -f (Get-Culture), 1.5, (Get-Date).ToString('d'), (Get-UICulture), (((Get-WinUserLanguageList) | ForEach-Object { `$_.LanguageTag + ' ' + `$_.InputMethodTips }) -join ' '), (Get-WinHomeLocation).HomeLocation; 'the console has code page ' + [Console]::OutputEncoding.CodePage + ', old programs ' + [Text.Encoding]::Default.CodePage + '; Windows has words in ' + (Get-CimInstance Win32_OperatingSystem).MUILanguages"
    # In a window of its own, which is hidden: the code page is read when a window opens.
    Start-Process powershell.exe -WindowStyle Hidden -Wait -ArgumentList "-NoProfile", "-NonInteractive", "-Command", ('"& {{ {0} }} | Out-File -LiteralPath ''{1}'' -Encoding utf8"' -f $ask, $said)
    $now = (Get-Content -LiteralPath $said -Encoding utf8) -join ""
    Say "Windows for this user is now ${now}."
    Assert-True ($now -like "$Language;*") "Windows did not take $Language"
}
function Save-Sets {
    $to = New-Item -ItemType Directory -Path (Join-Path $sets $Part)
    Copy-Item -LiteralPath (Join-Path $real.Data "shop"),(Join-Path $real.Data "journal") -Destination $to.FullName -Recurse
}
function Assert-Kept([string]$After) {
    Assert-True ((Get-Saved $mine) -ceq $script:saved) "$After changed the saved files"
    Assert-True ((Get-Content -Raw -LiteralPath $settings) -ceq $ours) "$After changed the .env file"
    Say "$After left every saved file the same, byte for byte, and the .env file too."
}
function Install-WhileOpen([string[]]$More, [string]$Log) {
    $arguments = @("/VERYSILENT", "/SUPPRESSMSGBOXES", "/NORESTART", ('/LOG="{0}"' -f (Join-Path $PSScriptRoot "$Log.log"))) + $More
    (Start-Process -FilePath (Join-Path $PSScriptRoot "broken.exe") -ArgumentList $arguments -Wait -PassThru).ExitCode
}
# As from the Start menu, where Windows itself puts the name of the folder in a command.
function Open-Real {
    $open = Start-Process -FilePath $real.Shortcut -ArgumentList "--no-browser" -WindowStyle Hidden -PassThru
    $took = [Diagnostics.Stopwatch]::StartNew()
    while ($true) {
        # As in smoke-app.mjs: waited for as long as it runs, 2 minutes at most.
        $status = try { (Invoke-WebRequest -UseBasicParsing -TimeoutSec 10 -Uri "http://127.0.0.1:$port").StatusCode } catch { $_.Exception.Message }
        if ($status -eq 200) { break }
        if ($open.HasExited -or $took.Elapsed.TotalSeconds -ge 120) {
            $why = "The copy to install over did not open in $([int]$took.Elapsed.TotalSeconds) s (stopped by itself: $($open.HasExited)): $status"
            Stop-Program $open $why
            throw $why
        }
        Start-Sleep -Milliseconds 500
    }
    Say "The copy to install over opened in $([int]$took.Elapsed.TotalSeconds) s."
    $open
}
function Close-Real($Open) {
    Assert-True ((Invoke-WebRequest -UseBasicParsing -Uri "http://127.0.0.1:$port").StatusCode -eq 200) "Setup stopped the open copy"
    Stop-Program $Open "The open copy"
}
# The window of the version somebody went back from is still open, and the next Setup is told to close nothing.
function Assert-OpenVersionStays {
    $version = Get-Version $real.App
    $open = Open-Real
    Step-Back $real.App
    $whole = Get-Saved $version
    Assert-True ((Install-WhileOpen "/NOCLOSEAPPLICATIONS" "beside an open version") -eq 0) "Setup beside an open version failed"
    Assert-True ((Get-Saved $version) -ceq $whole) "Setup took files from a version that was open"
    Close-Real $open
    Assert-Kept "An update while the version from before the step back was still open"
}
# Someone forgot to close the app. Setup cannot close it by itself, and with nobody there to ask it stops with 5. When a
# program of Windows' own has one of our files open just then, Setup does not ask at all, and installs beside the open one.
function Assert-OpenCopyStopsSetup {
    $version = Get-Version $real.App
    $open = Open-Real
    $ends = Install-WhileOpen @() "over an open copy"
    if ($ends -eq 0) {
        $why = Get-Content -LiteralPath (Join-Path $PSScriptRoot "over an open copy.log") | Select-String "found an application|avoid reboot" | ForEach-Object Line
        Assert-True (($why -join " ") -match "avoid reboot\? No") "Setup went on over an open copy: $($why -join ' ')"
        Say "Windows could not be asked to close the open copy: $($why -join ' ')"
        Step-Back $version
    } else { Assert-True ($ends -eq 5) "Setup over an open copy ended with $ends" }
    Close-Real $open
    Assert-True ((Get-Version $real.App) -eq $version) "Setup changed the version under an open copy"
    Assert-Kept "An update while the app was open (Setup ended with $ends)"
}
# The one folder two copies must never share. Nobody is there to choose another, so Setup ends with 7.
function Assert-Refused([string]$Setup, $Holder, [string[]]$Folders) {
    $program = Get-Saved $Holder.App
    foreach ($folder in $Folders) {
        Install $Setup "refused" $folder -Ends 7
        Assert-True ((Get-Content -Raw -LiteralPath (Join-Path $PSScriptRoot "refused.log")) -match "This folder has $($Holder.Name) in it, or is inside it or around it\.") "Setup did not say why it refused $folder"
    }
    Assert-True ((Get-Saved $Holder.App) -ceq $program) "A refused Setup changed $($Holder.App)"
    Say "The other copy's Setup refused, and changed nothing in: $($Folders -join ', ')"
}
# While somebody has the file the shortcut opens in hand, Setup waits 5 seconds between writing the new one and moving it
# into place. Stopped just then, or left to give up, the shortcut opens what it did, and the version before is still known.
function Assert-SwapStops {
    $version = Get-Version $real.App
    $written = Join-Path $real.App "packages\desktop\door.tmp"
    $hand = [IO.File]::Open($real.Door, "Open", "Read", "Read")
    try {
        $setup = Start-Process -FilePath (Join-Path $PSScriptRoot "broken.exe") -ArgumentList "/VERYSILENT", "/SUPPRESSMSGBOXES", "/NORESTART" -PassThru
        for ($i = 0; $i -lt 3000 -and -not (Test-Path -LiteralPath $written); $i++) { Start-Sleep -Milliseconds 20 }
        Start-Sleep -Seconds 1
        Assert-True ((Test-Path -LiteralPath $written) -and -not $setup.HasExited) "Setup was not between the two steps"
        Stop-Program $setup "Setup"
        Assert-True ((Get-Version $real.App) -eq $version) "The stopped swap changed what the shortcut opens"
        Assert-Kept "An update stopped between writing the new shortcut file and moving it into place"
        Install "broken" "swap failed" -Ends 9
    } finally { $hand.Dispose() }
    Assert-True ((Get-Version $real.App) -eq $version) "The failed swap changed what the shortcut opens"
    Assert-Kept "An update that could not replace the shortcut file"
}
function Step-Back([string]$To) {
    $back = Start-Process -FilePath $real.Back -ArgumentList "--no-pause" -WindowStyle Hidden -Wait -PassThru
    Assert-True ($back.ExitCode -eq 0) "Going back failed"
    Assert-True ((Get-Version $real.App) -eq $To) "Going back opened $(Get-Version $real.App), not $To"
    Say "One step back: the shortcut opens $To again."
}

$folder = Join-Path $local "Programs\Shop & 50% off, 100% (1)"
$real = Get-Copy "Ivaldi CAD" "IvaldiCAD-Internal" $folder (Join-Path $folder "v\My designs")
$test = Get-Copy "Ivaldi CAD Test" "IvaldiCAD-Test" (Join-Path $local "Programs\Ivaldi CAD Test") (Join-Path $local "Ivaldi CAD Test\data")
# All of it inside the folder with the versions: the designs, their backup, and a folder that only looks like a version.
$mine = @($real.Data, (Join-Path $real.App "v\My backup"), (Join-Path $real.App "v\12345678"))
foreach ($path in $real.App,$real.Data,$test.App,$test.Data) { Assert-True (-not (Test-Path -LiteralPath $path)) "The new profile already has $path" }
$settings = Join-Path $real.App ".env"
$port = if ($Part -eq "beside") { 5998 } else { 5999 }
$ours = "PORT=$port`r`nIVALDI_DATA=v\My designs`r`nIVALDI_BACKUP=v\My backup`r`n"

Install "before" "before" $real.App
Assert-True ((Get-Version $real.App) -eq $real.App) "The version from before is not the one from before step 4.6"
[IO.File]::WriteAllText($settings, $ours)
New-Item -ItemType Directory -Path $mine | Out-Null
[IO.File]::WriteAllText((Join-Path $mine[2] "notes.txt"), "Not a version of Ivaldi CAD")
Invoke-Screen "set"
$saved = Get-Saved $mine
Assert-True ($saved -match "My designs\\.*Sample bed v1\.json" -and $saved -match "My backup\\") "No saved design in $($real.Data), or no backup of it"
Say "The version from before is in use: a design saved, the settings changed."

if ($Part -eq "beside") {
    Assert-Refused "test" $real $real.App, (Join-Path $real.App "Test copy"), (Join-Path $local "Programs")
    Assert-True (-not (Test-Path -LiteralPath $test.Registered)) "The refused test copy is in the list of installed programs"
    Install "newer" "update"
    Assert-OpenVersionStays
    # That was a bad update, and now another: the step back skips the one that never started.
    Install "newer" "update after broken"
    # Every part this takes out is there again after the next Setup: the version is opened below.
    Invoke-Screen "missing" (Get-Version $real.App)
    Step-Back $real.App
    Install "newer" "update again"
    Assert-Kept "Four updates and two steps back"
    Assert-OpenCopyStopsSetup
    Assert-Refused "test" $real $real.App
    Install "test" "test copy"
    Assert-True ((Get-Target $test.Shortcut) -eq $test.Door) "The test copy's Start menu entry points elsewhere"
    $names = foreach ($copy in $real,$test) { (Get-ItemProperty -LiteralPath $copy.Registered).DisplayName }
    Say "In the list of installed programs: $($names -join ', ')."
    Assert-True ($names[0] -like "Ivaldi CAD (Internal Test)*" -and $names[1] -like "Ivaldi CAD Test*") "The two copies are not both in the list by their own names"
    Invoke-Screen "beside" $test.Door
    Assert-Kept "The test copy, open beside the real one,"
    Assert-Refused "newer" $test $test.App, (Join-Path $test.App "v")
    $tested = Get-Saved $test.Data
    $program = Get-Saved $real.App
    Uninstall $test
    Assert-True (-not (Test-Path -LiteralPath $test.App)) "Uninstalling left $($test.App)"
    Assert-True ((Get-Saved $real.App) -ceq $program) "Taking out the test copy changed the real one's program"
    Assert-True ((Get-Saved $test.Data) -ceq $tested) "Taking out the test copy changed its designs"
    foreach ($path in $real.Shortcut,$real.Back,$real.Registered) { Assert-True (Test-Path -LiteralPath $path) "Taking out the test copy took $path" }
    Assert-Kept "Taking out the test copy"
    Invoke-Screen "check"
    # Last, because the version from before cannot open these.
    Set-Language "ja-JP" 122 932
    Invoke-Screen "shop"
    Invoke-Screen "draw" "ja-JP"
    Save-Sets
    "PASSED"
    return
}

# Stopped halfway, as when the power goes: its processes are ended once the first of the big folders is there. Setup writes
# .ivaldi-files first, runtime\node.exe near the end and door.cmd last. As soon as the first is there, this test makes and
# holds the second, so a fast computer cannot get to the end either: Setup tries a held file for 4 seconds and then gives up.
# When it got past that all the same, the version from before is put back and the moment set up again, 3 times in all. But
# first every try, however it ended, must have left the old copy whole: putting it back would wipe the fault away.
# Setup opens the new version last of all, so one ended after door.cmd but before that was stopped halfway too.
# The old copy's own program: all but what every Setup writes there itself, and the versions beside it ($mine is in there).
function Get-Program {
    @((Get-Saved $real.App) -split "`n" | Where-Object { $_ -notmatch ([regex]::Escape($real.App) + '\\(v\\|unins000\.|Go back\.cmd$)|\\desktop\\(Ivaldi CAD\.cmd|Old launcher\.cmd|door\.tmp)$|\\is-[^\\]*\.tmp$') }) -join "`n"
}
$oldDoor = Get-Content -Raw -LiteralPath $real.Door
for ($try = 1; ; $try++) {
    $program = Get-Program
    $half = $hand = $null
    $setup = Start-Process -FilePath (Join-Path $PSScriptRoot "newer.exe") -ArgumentList "/VERYSILENT", "/SUPPRESSMSGBOXES", "/NORESTART" -PassThru
    # Windows PowerShell keeps the exit code only for whoever asked for the handle in time.
    $setup.Handle | Out-Null
    $took = [Diagnostics.Stopwatch]::StartNew()
    try {
        while (-not $half -and -not $setup.HasExited) {
            Assert-True ($took.Elapsed.TotalSeconds -lt 120) "In 2 minutes Setup did not begin on the new version's folder"
            Start-Sleep -Milliseconds 20
            $half = (Get-Item (Join-Path $real.App "v\*\.ivaldi-files")).DirectoryName
        }
        if ($half) {
            New-Item -ItemType Directory -Force -Path (Join-Path $half "runtime") | Out-Null
            # Only when Setup has not made it yet, and gone again once it is let go.
            try { $hand = [IO.FileStream]::new((Join-Path $half "runtime\node.exe"), [IO.FileMode]::CreateNew, [IO.FileAccess]::Write, [IO.FileShare]::None, 4096, [IO.FileOptions]::DeleteOnClose) } catch [IO.IOException] { Say "Setup was past runtime\node.exe already." }
        }
        while ($hand -and -not $setup.HasExited -and -not (Test-Path -LiteralPath (Join-Path $half "node_modules"))) {
            Assert-True ($took.Elapsed.TotalSeconds -lt 120) "In 2 minutes Setup did not come to the first of the big folders"
            Start-Sleep -Milliseconds 20
        }
    } finally {
        # Whatever went wrong above: a Setup that still runs must never find the file free. If it does not end, it stays held.
        $cut = -not $setup.HasExited
        Stop-Program $setup "Setup"
        if ($hand) { $hand.Dispose() }
    }
    $done = $setup.ExitCode -eq 0
    $all = $half -and (Test-Path -LiteralPath (Join-Path $half "door.cmd"))
    # Only once all of it is there may the shortcut open the new version, and then the old launcher is kept beside it.
    $opened = $all -and (Get-Version $real.App) -eq $half
    $how = if ($done) { "Setup was done" } elseif ($opened) { "Setup was ended after it had opened the new version" } elseif (-not $cut) { "Setup gave up with $($setup.ExitCode)" } elseif ($all) { "Setup was ended after its last file, before it opened the new version" } else { "Setup was ended among its files" }
    Say "Try ${try}: $how."
    Assert-True ($opened -or -not $done) "Setup was done, and the shortcut does not open the new version"
    $launcher = if ($opened) { Join-Path (Split-Path $real.Door) "Old launcher.cmd" } else { $real.Door }
    Assert-True ((Get-Target $real.Shortcut) -eq $real.Door -and (Get-Content -Raw -LiteralPath $launcher) -ceq $oldDoor) "The update changed what the shortcut opens ($how)"
    Assert-True ((Get-Program) -ceq $program) "The update changed the program files of the version from before ($how)"
    Assert-Kept "The update of try $try"
    if ($cut -and -not $opened -and (Test-Path -LiteralPath (Join-Path $half ".ivaldi-files"))) { break }
    Assert-True ($try -lt 3) "The update was not stopped halfway in 3 tries"
    Uninstall $real
    Install "before" "before again" $real.App
    Assert-Kept "Putting the version from before back"
}
Say "An update stopped halfway on try $try, with $(@(Get-ChildItem -LiteralPath $half -Recurse -File).Count) of its files there."
Invoke-Screen "check"

Install "newer" "update"
$newer = Get-Version $real.App
Assert-True ($newer -eq $half) "The update opens $newer"
Assert-Kept "The update"
Invoke-Screen "more"
# A design as a still newer version would save it. Neither version here can open it, and both must say so and leave it.
$bed = Join-Path $real.Data "designs\Installer test\Smoke\Sample bed v1.json"
$text = [IO.File]::ReadAllText($bed).Replace("gerarden-cad/design@1", "gerarden-cad/design@2").Replace('"Sample bed"', '"Newer bed"')
[IO.File]::WriteAllText((Join-Path (Split-Path $bed) "Newer bed v1.json"), $text)
Invoke-Screen "check"
# A person's own file in a version's folder outlives that version.
$mine += Join-Path $newer "my drawing.dxf"
[IO.File]::WriteAllText($mine[3], "Not a file of Ivaldi CAD")
$saved = Get-Saved $mine
Assert-True ($saved -match "Sample bed v2\.json" -and $saved -match "\.pdf") "The newer version saved nothing"

Assert-SwapStops
Step-Back $real.App
Assert-Kept "Going back"
Invoke-Screen "check"
Assert-Kept "Opening every design in the version from before"

Install "broken" "broken"
$broken = Get-Version $real.App
Assert-True ($broken -ne $real.App -and $broken -ne $newer) "The version that cannot start is not the one the shortcut opens"
Assert-True ((Get-ChildItem -LiteralPath $newer -Recurse -File -Force).FullName -eq $mine[3]) "Of a version nobody can go back to, more than the person's own file is still there"
Invoke-Screen "broken"
Step-Back $real.App
Assert-Kept "A version that cannot start, and going back from it,"
Invoke-Screen "check"

Install "newer" "update again"
Assert-Kept "The update, once more,"
Invoke-Screen "check"
Set-Language "de-DE" 94 850
Invoke-Screen "draw" "de-DE"
Save-Sets
$saved = Get-Saved $mine
# From here on the version from before step 4.6 is two updates old, and the step back is to the newer one.
Install "broken" "broken over newer"
Step-Back $newer
Assert-Kept "Going back between two versions made since step 4.6"

Uninstall $real
Assert-Kept "Uninstalling"
# A stopped Setup leaves its own half-written files, under names it made up. It has them in no list, so they stay.
$left = @(Get-ChildItem -LiteralPath $real.App -Recurse -File -Force | Where-Object Name -notlike "is-*.tmp" | ForEach-Object FullName | Sort-Object)
$own = @(@($settings) + @(Get-ChildItem -LiteralPath $mine -Recurse -File | ForEach-Object FullName) | Sort-Object)
Assert-True (($left -join "`n") -ceq ($own -join "`n")) "Uninstalling left $($left -join ', ')"
Assert-True ((Get-Content -Raw -LiteralPath (Join-Path $PSScriptRoot "uninstall Ivaldi CAD.log")) -match "Not everything in this folder was put there by Setup") "The uninstaller did not say what it left"
Say "Uninstalled, and it said so: only the person's own $($own.Count) files are left in the program folder, and $(@(Get-ChildItem -LiteralPath $real.App -Recurse -File -Force -Filter 'is-*.tmp').Count) half-written ones of the stopped Setups."
"PASSED"
