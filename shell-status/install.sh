#!/bin/bash
# 给 zsh 装上「命令结束状态」钩子(shell-status/hanfang-shell-status.zsh)。
# 做两件事:
#   1. 在 ~/.zshrc 末尾加一行,直接 source 仓库里的钩子文件。仓库的约定位置是
#      ~/.config/herdr-app/hanfang,所以这一行在每台机器上都一样;不经别的目录中转。
#   2. 清掉旧装法留下的东西(曾经链接到 ~/.local/share/herdr-hanfang/ 的那一行和链接)。
# 只影响之后新开的 shell;已经开着的终端要自己 source 一次,或者重开。
# 幂等:重复运行只会把那一行规范成现在的写法。回滚:./install.sh --remove
#
# 用法: ./install.sh              安装
#       ./install.sh --status     查看状态
#       ./install.sh --remove     从 ~/.zshrc 去掉那一行
set -euo pipefail

HERE="$(cd "$(dirname "$0")" && pwd)"
HOOK="hanfang-shell-status.zsh"
FILE="$HERE/$HOOK"
ZSHRC="${ZDOTDIR:-$HOME}/.zshrc"
# 写进 ~/.zshrc 的路径:家目录下的用 $HOME 写,别家目录共享同一份 dotfiles 时也认得。
case "$FILE" in
  "$HOME"/*) SHOWN="\$HOME/${FILE#$HOME/}" ;;
  *) SHOWN="$FILE" ;;
esac
LINE="[ -r \"$SHOWN\" ] && . \"$SHOWN\"  # 汉坊:命令结束状态(成功/失败给标签图标上色)"
LEGACY_DIR="$HOME/.local/share/herdr-hanfang"

# 把 ~/.zshrc 里所有提到这个钩子的行去掉(有备份)。
strip() {
  [ -f "$ZSHRC" ] || return 0
  grep -qF "$HOOK" "$ZSHRC" || return 0
  local bak="$ZSHRC.bak-$(date +%Y%m%d%H%M%S)"
  cp "$ZSHRC" "$bak"
  grep -vF "$HOOK" "$ZSHRC" > "$ZSHRC.tmp" || true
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
  command -v hc >/dev/null 2>&1 && echo "hc: $(command -v hc)" || echo "hc: 找不到(钩子装了也不会生效)"
}

case "${1:-}" in
  -h|--help) sed -n '2,13p' "$0"; exit 0 ;;
  --status) state; exit 0 ;;
  --remove)
    strip
    rm -rf "$LEGACY_DIR"
    echo "完成。"
    exit 0 ;;
  "") ;;
  *) echo "未知参数: $1" >&2; sed -n '2,13p' "$0"; exit 2 ;;
esac

[ -r "$FILE" ] || { echo "错误: 找不到钩子文件 $FILE" >&2; exit 1; }
strip
# 末尾不是换行就补一个;不再额外空一行。
if [ -f "$ZSHRC" ] && [ -n "$(tail -c1 "$ZSHRC")" ]; then printf '\n' >> "$ZSHRC"; fi
printf '%s\n' "$LINE" >> "$ZSHRC"
echo "已在 ~/.zshrc 末尾加一行"
rm -rf "$LEGACY_DIR"
echo "完成。新开的终端生效;已经开着的终端里跑一次:source $FILE"
state
