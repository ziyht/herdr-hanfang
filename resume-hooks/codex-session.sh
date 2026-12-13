#!/bin/sh
# Codex 的 SessionStart hook:把会话 id 打到所在终端的标签上(hanfang-resume 用)。
#   标签:hanfang.session=codex:<会话 id>,由 hc 存进 core 的 terminals.json,core 重启不丢。
#   触发:会话开始(新开或 resume)。
# 只在 Herdr 终端里干活(HC_TERMINAL_ID 由 hc 设);别的环境直接退出。
# 注册:~/.codex/hooks.json 的 hooks.SessionStart 第一组的 hooks 里一条(由 install.sh 追加)
#   { "type": "command", "command": "\"$HOME/.config/herdr-app/hanfang/resume-hooks/codex-session.sh\"" }
# 会话 id 只认 UUID 的形状,对不上就不打标签。
[ -n "${HC_TERMINAL_ID:-}" ] || exit 0
sid=$(sed -nE 's/.*"session_id"[[:space:]]*:[[:space:]]*"([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})".*/\1/p' | head -n 1)
[ -n "$sid" ] || exit 0
HC=$(command -v hc 2>/dev/null || echo "$HOME/.local/bin/hc")
[ -x "$HC" ] || exit 0
"$HC" label "$HC_TERMINAL_ID" "hanfang.session=codex:$sid" >/dev/null 2>&1 || true
exit 0
