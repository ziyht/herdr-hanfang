#!/bin/sh
# 把「报会话 id」的 hook 注册到各 agent 自己的配置里(可重复跑,已经注册过的不动):
#   Claude Code → ~/.claude/settings.json        hooks.SessionStart
#   Codex       → ~/.codex/hooks.json            hooks.SessionStart(文件不存在就新建)
# 作用:每个会话开始时把自己的会话 id 打到终端标签上,hanfang-resume 据此自动/手动恢复会话。
# 只支持本机。改之前先备份 <配置文件>.bak-<时间>。
# Codex 第一次生效前要在 Codex 的界面里确认一次「Hooks need review → Trust all and continue」。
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

# ── Codex ─────────────────────────────────────────────────────────────────
HOOKS="$HOME/.codex/hooks.json"
python3 - "$HOOKS" '"$HOME/.config/herdr-app/hanfang/resume-hooks/codex-session.sh"' <<'PY'
import json, os, shutil, sys, time
path, command = sys.argv[1], sys.argv[2]
data = json.load(open(path, encoding="utf-8")) if os.path.exists(path) else {}
groups = data.setdefault("hooks", {}).setdefault("SessionStart", [])
if any("hanfang/resume-hooks/codex-session.sh" in h.get("command", "") for g in groups for h in g.get("hooks", [])):
    print("已经注册过,没有改动:", path)
    sys.exit(0)
if os.path.exists(path):
    shutil.copy2(path, path + ".bak-" + time.strftime("%Y%m%d-%H%M%S"))
# SessionStart 是「组」的数组,每组带一个 matcher;Codex 的示例把启动类事件放在第一组,
# 这里也往第一组里加,没有组就建一组。
if not groups:
    groups.append({})
# timeout 必须是数字:写成字符串 "5" 会让 Codex 的所有 hook 都失效。
groups[0].setdefault("hooks", []).append({"type": "command", "command": command, "timeout": 5})
os.makedirs(os.path.dirname(path), exist_ok=True)
open(path, "w", encoding="utf-8").write(json.dumps(data, indent=2, ensure_ascii=False) + "\n")
print("已注册 SessionStart hook:", path)
PY
