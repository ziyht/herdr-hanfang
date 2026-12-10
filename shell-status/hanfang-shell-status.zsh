# 汉坊·命令结束状态(shell 侧)。由 ~/.zshrc source 一次;只在 Herdr 开的终端里生效
# (有 HC_TERMINAL_ID)且找得到 hc。
#
# 每条命令开始、结束时往这个终端上打一个标签:
#   hanfang.cmd=run:<毫秒时间戳>   命令开始(preexec)
#   hanfang.cmd=ok:<毫秒时间戳>    正常结束,退出码 0(precmd)
#   hanfang.cmd=fail:<毫秒时间戳>  失败,退出码非 0(precmd)
# 标签栏(hanfang-tabs)读它给普通终端的图标上色:成功绿、失败红,看过之后变灰。
#
# 「结束」是后台异步打的(&!),不拖慢出提示符;时间戳让读的一方在意外乱序时只认更新的那条。
# 只按回车不触发 preexec,所以空命令不会被记成一次成功。

(( ${+HC_TERMINAL_ID} )) || return 0
(( ${+functions[_hanfang_shell_status_report]} )) && return 0

_hanfang_shell_status_report() {
  # $1: run / ok / fail。$2 非空 = 前台等它写完(约 20ms),否则放后台、不拖慢出提示符。
  command -v hc >/dev/null 2>&1 || return 0
  local -i ms
  (( ms = EPOCHREALTIME * 1000 ))
  # 重定向要写在 &! 前面:zsh 里「&! >/dev/null」会被拆成两条命令,后半条只有重定向,
  # 会按 NULLCMD 起一个 cat 读终端输入,把整个终端卡住。
  if (( ${2:-0} )); then
    hc label "$HC_TERMINAL_ID" "hanfang.cmd=$1:$ms" >/dev/null 2>&1
  else
    hc label "$HC_TERMINAL_ID" "hanfang.cmd=$1:$ms" >/dev/null 2>&1 &!
  fi
}

_hanfang_shell_status_preexec() {
  HANFANG_CMD_RUNNING=1
  # 「开始」前台写、「结束」后台写:极短的命令两条几乎同时发出,都放后台时「开始」可能晚到,
  # 把「结束」盖掉。前台写保证顺序,代价是每条命令开跑前多等约 20ms。
  _hanfang_shell_status_report run 1
}

_hanfang_shell_status_precmd() {
  # 必须是 precmd 里第一个跑的,才能拿到上一条命令的退出码(见下面对顺序的处理)。
  local code=$?
  (( HANFANG_CMD_RUNNING )) || return 0
  HANFANG_CMD_RUNNING=0
  if (( code == 0 )); then _hanfang_shell_status_report ok; else _hanfang_shell_status_report fail; fi
}

zmodload zsh/datetime 2>/dev/null   # EPOCHREALTIME;zsh 5.0+ 自带
autoload -Uz add-zsh-hook
add-zsh-hook preexec _hanfang_shell_status_preexec
add-zsh-hook precmd _hanfang_shell_status_precmd
# 排到所有 precmd 钩子的最前面:别的钩子(提示符框架等)可能改掉 $?。
precmd_functions=(_hanfang_shell_status_precmd ${precmd_functions:#_hanfang_shell_status_precmd})
typeset -g HANFANG_CMD_RUNNING=0
