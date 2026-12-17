#!/bin/bash
# 给 zsh 装上汉坊的 shell 钩子(shell/hanfang.zsh:按终端保存命令历史 + 命令开始/结束状态)。
# 做两件事:
#   1. 在 ~/.zshrc 末尾加一行,直接 source 仓库里的钩子文件。仓库的约定位置是
#      ~/.config/herdr-app/hanfang,所以这一行在每台机器上都一样;不经别的目录中转。
#      以前分成两个钩子(shell-history/、shell-status/)各加一行的写法,会被一并换成这一行。
#   2. 清掉最早那版装法留下的东西(曾经链接到 ~/.local/share/herdr-hanfang/ 的那一行和链接)。
# 只影响之后新开的 shell;已经开着的终端要重开(或者在里面跑一次 exec zsh -l)。
# 幂等:重复运行只会把那一行规范成现在的写法。回滚:./install.sh --remove
#
# 用法: ./install.sh              安装
#       ./install.sh --status     查看状态
#       ./install.sh --remove     从 ~/.zshrc 去掉那一行
set -euo pipefail

HERE="$(cd "$(dirname "$0")" && pwd)"
HOOK="hanfang.zsh"
FILE="$HERE/$HOOK"
ZSHRC="${ZDOTDIR:-$HOME}/.zshrc"
# 写进 ~/.zshrc 的路径:家目录下的用 $HOME 写,别家目录共享同一份 dotfiles 时也认得。
case "$FILE" in
  "$HOME"/*) SHOWN="\$HOME/${FILE#$HOME/}" ;;
  *) SHOWN="$FILE" ;;
esac
LINE="[ -r \"$SHOWN\" ] && . \"$SHOWN\"  # 汉坊:按终端保存命令历史、命令开始/结束时通知图标(侧栏和标签用)"
# 旧版的两个钩子文件名:它们的行也归这里管。
OLD_HOOKS=("hanfang-shell-history.zsh" "hanfang-shell-status.zsh")
LEGACY_DIR="$HOME/.local/share/herdr-hanfang"

# 把 ~/.zshrc 里所有提到钩子的行去掉(现在的和旧版的两个文件名;有备份)。
strip() {
  [ -f "$ZSHRC" ] || return 0
  local name found=0
  for name in "$HOOK" "${OLD_HOOKS[@]}"; do
    grep -qF "$name" "$ZSHRC" 2>/dev/null && found=1
  done
  (( found )) || return 0
  local bak="$ZSHRC.bak-$(date +%Y%m%d%H%M%S)"
  cp "$ZSHRC" "$bak"
  # 一次扫完:去掉含任一钩子文件名的行。
  awk -v a="$HOOK" -v b="${OLD_HOOKS[0]}" -v c="${OLD_HOOKS[1]}" \
    'index($0, a) == 0 && index($0, b) == 0 && index($0, c) == 0' "$ZSHRC" > "$ZSHRC.tmp"
  mv "$ZSHRC.tmp" "$ZSHRC"
  echo "已从 ~/.zshrc 去掉旧的钩子行(备份: $bak)"
}

state() {
  local a=缺 b=缺
  [ -e "$FILE" ] && a="$FILE"
  grep -qF "$HOOK" "$ZSHRC" 2>/dev/null && b="已加($ZSHRC)"
  echo "钩子文件: $a"
  echo "~/.zshrc: $b"
  [ -e "$LEGACY_DIR" ] && echo "旧装法的残留: $LEGACY_DIR" || true
  command -v hc >/dev/null 2>&1 && echo "hc: $(command -v hc)" || echo "hc: 找不到(命令开始/结束状态不会生效,命令历史不受影响)"
}

case "${1:-}" in
  -h|--help) sed -n '2,14p' "$0"; exit 0 ;;
  --status) state; exit 0 ;;
  --remove)
    strip
    rm -rf "$LEGACY_DIR"
    echo "完成。"
    exit 0 ;;
  "") ;;
  *) echo "未知参数: $1" >&2; sed -n '2,14p' "$0"; exit 2 ;;
esac

[ -r "$FILE" ] || { echo "错误: 找不到钩子文件 $FILE" >&2; exit 1; }
strip
# 末尾不是换行就补一个;不再额外空一行。
if [ -f "$ZSHRC" ] && [ -n "$(tail -c1 "$ZSHRC")" ]; then printf '\n' >> "$ZSHRC"; fi
printf '%s\n' "$LINE" >> "$ZSHRC"
echo "已在 ~/.zshrc 末尾加一行"
rm -rf "$LEGACY_DIR"
echo "完成。新开的终端生效;已经开着的终端里跑一次:exec zsh -l"
state
