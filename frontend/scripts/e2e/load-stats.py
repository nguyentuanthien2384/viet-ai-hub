"""Sample only the three servers spawned by the isolated test harness."""
import json
import os
import sys
import threading

try:
    import psutil
except ImportError:
    print(json.dumps({'available': False}))
    sys.stdin.read()
    sys.exit(0)

done = threading.Event()
threading.Thread(target=lambda: (sys.stdin.read(), done.set()), daemon=True).start()
groups = {}
for name, pid in zip(['api', 'rag', 'next'], sys.argv[1:]):
    proc = psutil.Process(int(pid))
    groups[name] = [proc, *proc.children(recursive=True)]
peak = dict.fromkeys(groups, 0)
peak_cpu = 0
samples = 0
while not done.wait(.25):
    cpu = 0
    for name, processes in groups.items():
        rss = 0
        for proc in processes:
            try:
                rss += proc.memory_info().rss
                cpu += proc.cpu_percent()
            except psutil.Error:
                continue
        peak[name] = max(peak[name], round(rss / 1048576, 1))
    peak_cpu = max(peak_cpu, round(cpu / (os.cpu_count() or 1), 1))
    samples += 1
print(json.dumps({'peakRssMiB': peak, 'peakCpuPercent': peak_cpu, 'samples': samples}))
