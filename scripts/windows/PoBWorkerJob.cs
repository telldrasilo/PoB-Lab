// Adapted from the accepted LF WorkerJob at 0127a952897791b8c9c2d05bd8a68926053dd26b.
// PoB uses only process containment; no token-owner or privilege changes.
// Windows worker containment. Use only in a dedicated launcher worker process.
// https://learn.microsoft.com/windows/win32/procthread/job-objects
using System;
using System.ComponentModel;
using System.Runtime.InteropServices;
using System.Diagnostics;

namespace PoBLab {
    public static class WorkerJob {
        private static IntPtr job = IntPtr.Zero;
        [StructLayout(LayoutKind.Sequential)]
        private struct BasicLimits {
            public long PerProcessUserTimeLimit, PerJobUserTimeLimit;
            public uint LimitFlags;
            public UIntPtr MinimumWorkingSetSize, MaximumWorkingSetSize;
            public uint ActiveProcessLimit;
            public UIntPtr Affinity;
            public uint PriorityClass, SchedulingClass;
        }
        [StructLayout(LayoutKind.Sequential)]
        private struct IoCounters {
            public ulong ReadOperationCount, WriteOperationCount, OtherOperationCount;
            public ulong ReadTransferCount, WriteTransferCount, OtherTransferCount;
        }
        [StructLayout(LayoutKind.Sequential)]
        private struct ExtendedLimits {
            public BasicLimits BasicLimitInformation;
            public IoCounters IoInfo;
            public UIntPtr ProcessMemoryLimit, JobMemoryLimit, PeakProcessMemoryUsed, PeakJobMemoryUsed;
        }
        [DllImport("kernel32.dll", SetLastError=true, CharSet=CharSet.Unicode)]
        private static extern IntPtr CreateJobObject(IntPtr attributes, string name);
        [DllImport("kernel32.dll", SetLastError=true)]
        private static extern bool SetInformationJobObject(IntPtr job, int infoClass, ref ExtendedLimits info, uint length);
        [DllImport("kernel32.dll", SetLastError=true)]
        private static extern bool AssignProcessToJobObject(IntPtr job, IntPtr process);
        [DllImport("kernel32.dll")]
        private static extern IntPtr GetCurrentProcess();
        [DllImport("kernel32.dll")]
        private static extern bool CloseHandle(IntPtr handle);

        [DllImport("kernel32.dll", SetLastError=true)]
        private static extern bool IsProcessInJob(IntPtr process, IntPtr job, out bool result);
        public static bool Contains(int pid) {
            if (job == IntPtr.Zero) throw new InvalidOperationException("Job not initialized.");
            using (Process process = Process.GetProcessById(pid)) {
                bool member;
                if (!IsProcessInJob(process.Handle, job, out member))
                    throw new Win32Exception(Marshal.GetLastWin32Error());
                return member;
            }
        }

        // Assign the worker BEFORE it starts any native child, so descendants
        // inherit containment without a launch-to-assignment race. No breakaway
        // flags. The non-inheritable job handle lives until the worker exits.
        public static void AttachCurrentWorker() {
            if (job != IntPtr.Zero) throw new InvalidOperationException("Job already initialized.");
            IntPtr h = CreateJobObject(IntPtr.Zero, null);
            if (h == IntPtr.Zero) throw new Win32Exception(Marshal.GetLastWin32Error());
            try {
                ExtendedLimits limits = new ExtendedLimits();
                limits.BasicLimitInformation.LimitFlags = 0x00002000; // KILL_ON_JOB_CLOSE
                if (!SetInformationJobObject(h, 9, ref limits, (uint)Marshal.SizeOf(typeof(ExtendedLimits))))
                    throw new Win32Exception(Marshal.GetLastWin32Error());
                if (!AssignProcessToJobObject(h, GetCurrentProcess()))
                    throw new Win32Exception(Marshal.GetLastWin32Error());
                job = h;
                h = IntPtr.Zero;
            } finally {
                if (h != IntPtr.Zero) CloseHandle(h);
            }
        }
    }
}
