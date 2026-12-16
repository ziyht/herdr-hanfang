#!/bin/bash
# 给 zsh 装上「按终端保存命令历史」钩子(shell-history/hanfang-shell-history.zsh)。
# 做一件事:
#   在 ~/.zshrc 末尾加一行,直接 source 仓库里的钩子文件。仓库的约定位置是
#      ~/.config/herdr-app/hanfang,所以这一行在每台机器上都一样;不经别的目录中转。
# 只影响之后新开的 shell;已经开着的终端要重开(或者在里面跑一次 exec zsh -l)。
# 幂等:重复运行只会把那一行规范成现在的写法。回滚:./install.sh --remove
#
# 用法: ./install.sh              安装
#       ./install.sh --status     查看状态
#       ./install.sh --remove     从 ~/.zshrc 去掉那一行
set -euo pipefail

HERE="$(cd "$(dirname "$0")" && pwd)"
HOOK="hanfang-shell-history.zsh"
FILE="$HERE/$HOOK"
ZSHRC="${ZDOTDIR:-$HOME}/.zshrc"
# 写进 ~/.zshrc 的路径:家目录下的用 $HOME 写,别家目录共享同一份 dotfiles 时也认得。
case "$FILE" in
  "$HOME"/*) SHOWN="\$HOME/${FILE#$HOME/}" ;;
  *) SHOWN="$FILE" ;;
esac
LINE="[ -r \"$SHOWN\" ] && . \"$SHOWN\"  # 汉坊:按终端保存命令历史(重建 shell 后还能翻到之前的命令)"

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
  command -v zsh >/dev/null 2>&1 && echo "zsh: $(command -v zsh)" || echo "zsh: 找不到"
}

case "${1:-}" in
  -h|--help) sed -n '2,13p' "$0"; exit 0 ;;
  --status) state; exit 0 ;;
  --remove)
    strip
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
echo "完成。新开的终端生效;已经开着的终端里跑一次:source $FILE"
state
