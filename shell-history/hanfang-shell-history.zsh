# 汉坊·按终端保存命令历史(shell 侧)。由 ~/.zshrc source 一次;只在 Herdr 开的终端里生效
# (有 HC_TERMINAL_ID)。
#
# Herdr 重启、holder 挂了之后,终端里的 shell 会被重建成一个新的,内存里的命令历史随之丢掉。
# 这里让每个终端写自己的历史文件(文件名就是终端编号):重建出来的 shell 读的还是同一个文件,
# 上方向键翻到的仍是这个终端之前敲过的命令。终端之间互不混用(不走 sharehistory)。
#
# 历史文件是明文,命令里带过的密码之类也会留在里面;每个终端最多留 SAVEHIST 条。

# 终端编号只认字母、数字、下划线和短横线,免得拼出奇怪的文件名。
[[ -n "${HC_TERMINAL_ID:-}" && "${HC_TERMINAL_ID}" =~ ^[A-Za-z0-9_-]+$ ]] || return 0

typeset -g HANFANG_HISTORY_DIR="${XDG_STATE_HOME:-$HOME/.local/state}/herdr/hanfang-history"
# 建不出目录就不动历史设置(保持 shell 原来的样子)。
[[ -d "$HANFANG_HISTORY_DIR" ]] || command mkdir -p -m 700 "$HANFANG_HISTORY_DIR" 2>/dev/null || return 0
[[ -d "$HANFANG_HISTORY_DIR" ]] || return 0

typeset -g HISTFILE="$HANFANG_HISTORY_DIR/$HC_TERMINAL_ID.hist"
typeset -g HISTSIZE=50000
typeset -g SAVEHIST=50000
# 每敲一条就写进文件;满了先丢最旧的重复项。
setopt appendhistory incappendhistory hist_expire_dups_first
unsetopt sharehistory
