# Watches the program $Root and everything it starts, until it is ended. Four times a second it says what they do at that
# moment: "<time> <processors they may use> <their threads at work> <their threads that stand in line for a processor>
# <who else is at work>".
# smoke-app.mjs starts it and does the sum. $Apart: it watches from the processors the others were not given, and before
# any other program there, so that it takes nothing from what it watches and a busy machine does not hold it up.
param([Parameter(Mandatory)][int]$Root, [switch]$Apart)
$ErrorActionPreference = "Stop"
Add-Type @"
using System; using System.Collections.Generic; using System.Diagnostics; using System.Runtime.InteropServices;
public static class Programs {
    [DllImport("ntdll.dll")] static extern int NtQueryInformationProcess(IntPtr process, int what, IntPtr[] basic, int size, IntPtr length);
    static readonly Dictionary<int, bool> known = new Dictionary<int, bool>();
    static readonly int self = Process.GetCurrentProcess().Id;
    static int Parent(int id) {
        // Another person's program may not be looked into, and is not one of ours. Nor is one that has just ended.
        try { using (var p = Process.GetProcessById(id)) { var basic = new IntPtr[6]; return NtQueryInformationProcess(p.Handle, 0, basic, IntPtr.Size * 6, IntPtr.Zero) == 0 ? (int)basic[5] : 0; } }
        catch (Exception) { return 0; }
    }
    static bool Ours(int id, int root) {
        bool ours;
        if (id == root) return true;
        if (id <= 4 || id == self) return false;
        if (known.TryGetValue(id, out ours)) return ours;
        known[id] = false;
        return known[id] = Ours(Parent(id), root);
    }
    public static string Look(int root, int processors) {
        int work = 0, wait = 0; var others = new List<string>();
        foreach (var p in Process.GetProcesses()) using (p) {
            if (p.Id == 0 || p.Id == self) continue;
            bool ours = Ours(p.Id, root);
            foreach (ProcessThread t in p.Threads) {
                if (t.ThreadState == ThreadState.Running) { if (ours) work++; else others.Add(p.ProcessName); }
                else if (ours && (t.ThreadState == ThreadState.Ready || t.ThreadState == ThreadState.Standby)) wait++;
            }
        }
        return DateTimeOffset.UtcNow.ToUnixTimeMilliseconds() + " " + processors + " " + work + " " + wait + " " + string.Join(",", others);
    }
}
"@
$me = [Diagnostics.Process]::GetCurrentProcess()
# As this program was started, so were the others.
$processors = ([Convert]::ToString([long]$me.ProcessorAffinity, 2) -replace "0").Length
if ($Apart) {
    $me.PriorityClass = "High"
    $rest = ([long]1 -shl [int]$env:NUMBER_OF_PROCESSORS) - 1 -band -bnot [long]$me.ProcessorAffinity
    if ($rest) { $me.ProcessorAffinity = $rest }
}
while ($true) { [Console]::WriteLine([Programs]::Look($Root, $processors)); Start-Sleep -Milliseconds 250 }
