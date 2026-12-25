# Four times a second, until it is ended: what every program on this computer does, as facts on one line of JSON. What
# they mean is worked out in smoke-app.mjs (understand), which starts this.
#   at    the time
#   idle  for how long each processor has had nothing to do, in ms since Windows started
#   all   for each program: its number, when it started, the number of what started it, the ms it has worked, its threads at
#         work, its threads that stand in line for a processor, the processors it may use ("0": it does not say) and its name
# Windows tells all of this about every program to anyone. Only for the processors a program may use is it asked for a
# right, the most limited one there is, which also a program that lets nobody in gives.
# $Apart: the number of a program. It and all it starts from now on are held to the processors that program has: the
# drawing program of Edge gives itself every one there is, and is put back at the next look. (Windows can also refuse it,
# with a limit on the job, but then Edge waits for ever and draws nothing: run 51832005152.) The watcher itself keeps to the other processors, and goes
# before any other program there, so that it takes nothing from what it watches and a busy machine does not hold it up.
param([int]$Apart)
$ErrorActionPreference = "Stop"
Add-Type @"
using System; using System.Runtime.InteropServices; using System.Text;
public static class Programs {
    [DllImport("ntdll.dll")] static extern int NtQuerySystemInformation(int what, IntPtr room, int size, out int needed);
    [DllImport("kernel32.dll")] static extern IntPtr OpenProcess(int right, bool inherit, int id);
    [DllImport("kernel32.dll")] static extern IntPtr GetCurrentProcess();
    [DllImport("kernel32.dll")] static extern bool CloseHandle(IntPtr handle);
    [DllImport("kernel32.dll")] static extern bool GetProcessAffinityMask(IntPtr process, out UIntPtr may, out UIntPtr all);
    [DllImport("kernel32.dll", SetLastError = true)] static extern IntPtr CreateJobObject(IntPtr security, string name);
    [DllImport("kernel32.dll")] static extern bool IsProcessInJob(IntPtr program, IntPtr job, out bool said);
    [DllImport("kernel32.dll", SetLastError = true)] static extern bool SetProcessAffinityMask(IntPtr program, UIntPtr may);
    [DllImport("kernel32.dll", SetLastError = true)] static extern bool AssignProcessToJobObject(IntPtr job, IntPtr program);
    static int size = 48 << 14; // whole times 48: Windows wants that for the processors
    static IntPtr room = Marshal.AllocHGlobal(size);
    static int Ask(int what) {
        for (;;) {
            int needed, status = NtQuerySystemInformation(what, room, size, out needed);
            if (status == 0) return needed;
            if (status != unchecked((int)0xC0000004)) throw new Exception("Windows does not say what its programs do: " + status.ToString("x"));
            Marshal.FreeHGlobal(room); size *= 2; room = Marshal.AllocHGlobal(size);
        }
    }
    static IntPtr job; // knows all that the held program started, also when what started it has ended
    static UIntPtr held;
    static string May(int id) {
        IntPtr program = OpenProcess(0x1000, false, id); // PROCESS_QUERY_LIMITED_INFORMATION
        if (program == IntPtr.Zero) return "0";
        UIntPtr may, all; bool said = GetProcessAffinityMask(program, out may, out all), ours;
        if (said && job != IntPtr.Zero && may != held && IsProcessInJob(program, job, out ours) && ours) {
            IntPtr back = OpenProcess(0x200, false, id); // PROCESS_SET_INFORMATION
            if (SetProcessAffinityMask(back, held)) may = held;
            CloseHandle(back);
        }
        CloseHandle(program);
        return said ? may.ToUInt64().ToString("x") : "0";
    }
    /// Holds a program and all it starts to the processors it has. Answers with the other ones.
    public static IntPtr Hold(int id) {
        UIntPtr all;
        IntPtr program = OpenProcess(0x1101, false, id);
        if (!GetProcessAffinityMask(program, out held, out all)) throw new Exception("Windows does not say which processors there are");
        job = CreateJobObject(IntPtr.Zero, null);
        if (!AssignProcessToJobObject(job, program)) throw new Exception("Windows does not say what the program starts: " + Marshal.GetLastWin32Error());
        return new IntPtr(unchecked((long)(all.ToUInt64() & ~held.ToUInt64())));
    }
    public static string Look() {
        var line = new StringBuilder("{\"at\":" + DateTimeOffset.UtcNow.ToUnixTimeMilliseconds() + ",\"idle\":[");
        int got = Ask(8); // SystemProcessorPerformanceInformation, 48 bytes for each processor
        for (int i = 0; i < got; i += 48) line.Append(i == 0 ? "" : ",").Append(Marshal.ReadInt64(room, i) / 10000);
        line.Append("],\"all\":[");
        Ask(5); // SystemProcessInformation: 256 bytes for each program, then 80 for each of its threads
        IntPtr at = room;
        for (bool first = true; ; ) {
            int next = Marshal.ReadInt32(at), threads = Marshal.ReadInt32(at, 4), id = (int)Marshal.ReadInt64(at, 80), work = 0, wait = 0;
            if (id != 0) { // 0 is what a processor does when it has nothing to do
                for (int i = 0; i < threads; i++) {
                    int state = Marshal.ReadInt32(at, 256 + 80 * i + 68);
                    if (state == 2) work++; // running
                    else if (state == 1 || state == 3 || state == 7) wait++; // ready, or just given a processor
                }
                string name = Marshal.PtrToStringUni(Marshal.ReadIntPtr(at, 64), (ushort)Marshal.ReadInt16(at, 56) / 2);
                line.Append(first ? "[" : ",[").Append(id).Append(',').Append(Marshal.ReadInt64(at, 32) / 10000).Append(',').Append(Marshal.ReadInt64(at, 88))
                    .Append(',').Append((Marshal.ReadInt64(at, 40) + Marshal.ReadInt64(at, 48)) / 10000).Append(',').Append(work).Append(',').Append(wait)
                    .Append(",\"").Append(May(id)).Append("\",\"").Append(name).Append("\"]");
                first = false;
            }
            if (next == 0) return line.Append("]}").ToString();
            at = IntPtr.Add(at, next);
        }
    }
}
"@
if ($Apart) {
    $me = [Diagnostics.Process]::GetCurrentProcess()
    $me.PriorityClass = "High"
    $rest = [Programs]::Hold($Apart)
    if ($rest -ne [IntPtr]::Zero) { $me.ProcessorAffinity = $rest }
}
[Console]::OutputEncoding = [Text.UTF8Encoding]::new($false)
while ($true) { [Console]::WriteLine([Programs]::Look()); Start-Sleep -Milliseconds 250 }
