#!/bin/sh
# 把 Claude Code 的 SessionStart hook 注册到 ~/.claude/settings.json(只动这一处,可重复跑)。
# 作用:每个会话开始时把自己的会话 id 打到终端标签上,hanfang-resume 据此自动/手动恢复会话。
# 只支持本机。改之前先备份 settings.json.bak-<时间>。
set -e
SETTINGS="$HOME/.claude/settings.json"
HOOK='"$HOME/.config/herdr-app/hanfang/resume-hooks/claude-session.sh"'
[ -f "$SETTINGS" ] || { printf '{"hooks": {}}\n' > "$SETTINGS"; }
python3 - "$SETTINGS" "$HOOK" <<'PY'
import json, shutil, sys, time
path, command = sys.argv[1], sys.argv[2]
data = json.load(open(path, encoding="utf-8"))
groups = data.setdefault("hooks", {}).setdefault("SessionStart", [])
if any("hanfang/resume-hooks/claude-session.sh" in h.get("command", "") for g in groups for h in g.get("hooks", [])):
    print("已经注册过,没有改动:", path)
    sys.exit(0)
shutil.copy2(path, path + ".bak-" + time.strftime("%Y%m%d-%H%M%S"))
groups.append({"hooks": [{"type": "command", "command": command, "timeout": 5}]})
open(path, "w", encoding="utf-8").write(json.dumps(data, indent=2, ensure_ascii=False) + "\n")
print("已注册 SessionStart hook:", path)
PY
