"""Build LoopForge on Windows for loopback development. Keep upstream Unix paths intact."""
import json, os, re, subprocess, sys
from pathlib import Path

root = Path(__file__).resolve().parents[1]
out = Path(sys.argv[1]).resolve()
out.mkdir(parents=True, exist_ok=True)
overlay = {}


def replace(path, text):
    target = out / "overlay" / path
    target.parent.mkdir(exist_ok=True, parents=True)
    target.write_text(text, encoding="utf8")
    overlay[str(root / path)] = str(target)


# Go's non-portable Unix operations are isolated in the build overlay.
# Unsupported ownership / tty / Unix process-group checks must not grant access.
for p in (root/"internal").rglob("*.go"):
    if p.name != 'browser_agent_test.go' and p.name.endswith(("_test.go", "_unix.go", "_linux.go", "_darwin.go")):
        continue
    old = p.read_text("utf8")
    s = old
    if p.name == 'review_objects.go':
        s = re.sub(r'if runtime.GOOS == "linux" \{.*?\n\t\}', '', s, flags=re.S)
        for imp in ('runtime','strconv','golang.org/x/sys/unix'):
            s = s.replace('\n\t"'+imp+'"','')
    if p.name == 'workspace_terminal.go':
        s = re.sub(r'fg, _ := unix.IoctlGetInt.*?if s.release', 's.file.Close()\n\t\tif s.cmd.Process != nil { _ = s.cmd.Process.Kill() }\n\t\tif s.release',s,flags=re.S)
        s = s.replace('"golang.org/x/sys/unix"','')
    for call in ('Flock','LOCK_UN','LOCK_SH','LOCK_EX','LOCK_NB','Kill','Stat_t'):
        s = s.replace("syscall."+call, "winhost."+call)
    s = s.replace('cmd.SysProcAttr.Setpgid = true', 'cmd.SysProcAttr.HideWindow = true')
    s = s.replace('cmd.SysProcAttr.Setpgid {', 'cmd.SysProcAttr.HideWindow {')
    s = s.replace('Setpgid: true','HideWindow: true')
    s = re.sub(r'(\w+)\.OpenFile\((\w+), os.O_RDONLY\|syscall.O_NOFOLLOW\|syscall.O_NONBLOCK, 0\)',lambda m: 'winhost.ReadRegular('+('nil' if m[1]=='os' else m[1])+', '+m[2]+')',s)
    s = s.replace('os.O_RDONLY|syscall.O_NONBLOCK','os.O_RDONLY')
    if old == s: continue
    if 'winhost.' in s:
        s=s.replace('import (','import (\n\t"agentflow/internal/winhost"',1)
    if 'syscall.' not in s: s=s.replace('\n\t"syscall"\n','\n')
    replace(p.relative_to(root),s)
definition=out/"windows.json"
definition.write_text(json.dumps({"Replace":overlay}),encoding="utf8")
subprocess.run(["go","build","-overlay",str(definition),"-o",str(out/'agentflow.exe'),"agentflow/cmd/agentflow"],cwd=root,check=True)
