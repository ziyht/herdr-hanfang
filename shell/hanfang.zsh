# 汉坊·shell 钩子(全部放在一起)。由 ~/.zshrc source 一次,装法 `shell/install.sh`;只在 Herdr 开的
# 终端里生效(有 HC_TERMINAL_ID),只支持 zsh、只管本机。已经在跑的 shell 要 `exec zsh -l` 一次才生效。
#
# 三件事:
#
# 1. 按终端保存命令历史
#    Herdr 重启、holder 挂了之后,终端里的 shell 会被重建成一个新的,内存里的命令历史随之丢掉。
#    这里让每个终端写自己的历史文件(文件名就是终端编号):重建出来的 shell 读的还是同一个文件,
#    上方向键翻到的仍是这个终端之前敲过的命令。终端之间互不混用(不走 sharehistory)。
#    历史文件是明文,命令里带过的密码之类也会留在里面;每个终端最多留 SAVEHIST 条。
#
# 3. 公共历史(第 1 段建出目录才生效)
#    各记各的以后,新开的终端一上来是空的,上方向键、Ctrl-R 翻不到以前敲过的命令。所以:
#    - 每个 Herdr 终端每跑一条命令,同时追加到公共文件 _all.hist(最多留 HANFANG_POOL_KEEP 行);
#    - 每个 shell 启动时先读公共文件、再读自己那个终端的文件:上方向键先翻到这个终端自己的命令,
#      翻完了接着是公共的;Ctrl-R 两边的都搜得到。公共文件只读进内存,不写进终端自己的文件。
#    公共文件是第一次用到时建的,建的时候把 ~/.zsh_history 最近的命令导入一份(只导入这一次;
#    ~/.zsh_history 之后照旧只有 Herdr 之外的 shell 在写)。公共文件里的行不带时间戳。
#
# 2. 命令开始、结束状态
#    每条命令开始、结束时往这个终端上打一个标签:
#      hanfang.cmd=run:<毫秒时间戳>   命令开始(preexec)
#      hanfang.cmd=ok:<毫秒时间戳>    正常结束,退出码 0(precmd)
#      hanfang.cmd=fail:<毫秒时间戳>  失败,退出码非 0(precmd)
#      hanfang.cmd=end:<毫秒时间戳>   shell 刚启动、还不知道结果(见下面「清掉旧状态」)
#    侧栏(hanfang-sidebar)读它:最新一条是 run 就让图标慢闪烁——Herdr 认不出前台程序时
#    (macOS 的 top 是带特权的程序,读不到它的命令行)也照样闪。标签栏(hanfang-tabs)读它给普通
#    终端的图标上色:成功绿、失败红,看过之后变灰。
#
# 「结束」是后台异步打的(&!),不拖慢出提示符;时间戳让读的一方在意外乱序时只认更新的那条。
# 只按回车不触发 preexec,所以空命令不会被记成一次成功。

# 终端编号只认字母、数字、下划线和短横线,免得拼出奇怪的文件名。
[[ -n "${HC_TERMINAL_ID:-}" && "${HC_TERMINAL_ID}" =~ ^[A-Za-z0-9_-]+$ ]] || return 0

# ---- 1. 按终端保存命令历史 ---------------------------------------------------
# 这一段不能中途 return(后面还有第 2 段),建不出目录就不动历史设置(保持 shell 原来的样子)。
typeset -g HANFANG_HISTORY_DIR="${XDG_STATE_HOME:-$HOME/.local/state}/herdr/hanfang-history"
if [[ ! -d "$HANFANG_HISTORY_DIR" ]]; then
  command mkdir -p -m 700 "$HANFANG_HISTORY_DIR" 2>/dev/null
fi
if [[ -d "$HANFANG_HISTORY_DIR" ]]; then
  typeset -g HISTFILE="$HANFANG_HISTORY_DIR/$HC_TERMINAL_ID.hist"
  # 终端自己的文件最多留 2000 条;内存里还要放下公共历史(第 3 段),所以 HISTSIZE 更大。
  typeset -g HISTSIZE=13000
  typeset -g SAVEHIST=2000
  # 每敲一条就写进文件;满了先丢最旧的重复项。
  setopt appendhistory incappendhistory hist_expire_dups_first
  unsetopt sharehistory
fi

# ---- 3. 公共历史 -------------------------------------------------------------
if [[ -d "$HANFANG_HISTORY_DIR" ]]; then
  typeset -g HANFANG_HISTORY_POOL="$HANFANG_HISTORY_DIR/_all.hist"
  typeset -gi HANFANG_POOL_KEEP=10000

  # 第一次:把 ~/.zsh_history 最近的命令导入(去掉「: 时间:耗时;」前缀)。
  if [[ ! -e "$HANFANG_HISTORY_POOL" ]]; then
    if [[ -r "$HOME/.zsh_history" ]]; then
      command sed -E $'s/^: [0-9]+:[0-9]+;//' "$HOME/.zsh_history" 2>/dev/null \
        | command tail -n "$HANFANG_POOL_KEEP" > "$HANFANG_HISTORY_POOL.import" 2>/dev/null
      command mv -f "$HANFANG_HISTORY_POOL.import" "$HANFANG_HISTORY_POOL" 2>/dev/null
    else
      command touch "$HANFANG_HISTORY_POOL" 2>/dev/null
    fi
  fi

  # 启动时读进内存,只做一次(手动 source ~/.zshrc 不重读,免得内存里出现两份)。
  if (( ! ${+HANFANG_POOL_LOADED} )); then
    typeset -g HANFANG_POOL_LOADED=1
    [[ -r "$HANFANG_HISTORY_POOL" ]] && fc -R "$HANFANG_HISTORY_POOL"
    # 自己的文件排在公共的后面 = 在内存里更新,上方向键先翻到它。
    [[ -n "${HISTFILE:-}" && -r "$HISTFILE" ]] && fc -R "$HISTFILE"
  fi

  if (( ! ${+functions[_hanfang_pool_preexec]} )); then
    _hanfang_pool_preexec() {
      # 多行命令:换行写成「反斜杠 + 换行」,读的一方(read history file)会接回去。
      local nl=$'\n'
      local line="${1//$nl/\\$nl}"
      [[ "$line" == "${HANFANG_POOL_LAST:-}" ]] && return 0
      HANFANG_POOL_LAST="$line"
      print -r -- "$line" >> "$HANFANG_HISTORY_POOL" 2>/dev/null
      # 每 200 条看一次行数,超了就在后台截掉旧的。
      (( ++HANFANG_POOL_COUNT >= 200 )) || return 0
      HANFANG_POOL_COUNT=0
      local -a pool_lines
      pool_lines=("${(@f)$(<"$HANFANG_HISTORY_POOL")}")
      if (( ${#pool_lines} > HANFANG_POOL_KEEP + 1000 )); then
        {
          command tail -n "$HANFANG_POOL_KEEP" "$HANFANG_HISTORY_POOL" > "$HANFANG_HISTORY_POOL.part" 2>/dev/null \
            && command mv -f "$HANFANG_HISTORY_POOL.part" "$HANFANG_HISTORY_POOL"
        } &!
      fi
    }
    add-zsh-hook preexec _hanfang_pool_preexec
  fi
  typeset -gi HANFANG_POOL_COUNT=0
fi

# ---- 2. 命令开始、结束状态 ---------------------------------------------------
# 重复 source(比如手动 source ~/.zshrc)时不重装钩子,免得一条命令报两次。
if (( ! ${+functions[_hanfang_shell_status_report]} )); then
  _hanfang_shell_status_report() {
    # $1: run / ok / fail / end。$2 非空 = 前台等它写完(约 20ms),否则放后台、不拖慢出提示符。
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

  # 清掉旧状态:shell 在命令中途被杀时,precmd 没机会跑,终端上会一直留着 run,读的一方会一直闪。
  # 每个新 shell 一启动就(后台)报一条 end:不算运行中,也没有结果可上色。放后台,不拖慢启动。
  _hanfang_shell_status_report end
fi
