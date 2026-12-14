#!/bin/sh
# 把「汉坊 mod 维护」提成一个 Orca bot。规则在 MOD-RULES.md,这个脚本只负责发起提议。
# 只能在 bot 的聊天里运行(orca bot create 的要求):在那里执行
#   sh ~/.config/herdr-app/hanfang/orca-bot-hanfang-mod.sh
# 然后 owner 在卡片上点「Create bot」。可以重复运行,已经存在时 Orca 会提示重名。
set -e
cd "$(dirname "$0")"
exec orca bot create --offer --name "hanfang-mod" \
  --purpose "维护 Herdr 汉坊工作台的 mod(仓库在 ~/.config/herdr-app/hanfang),按仓库里的 AGENTS.md 和 MOD-RULES.md 改代码、验证,并用中文如实汇报。" \
  --watches "聊天里提出的 mod 改动需求,以及 Herdr、hc core 或各个 agent 升级后 mod 出现的报错。" \
  --does "按仓库里的 MOD-RULES.md 做事,核心是:纯逻辑单独成模块并有单测;node --test、在 mods/ 目录 herdr-app check、herdr-app do app.restart 依次跑;重启后截图确认界面真的画出来;汇报时分清验证过和没验证的;不主动提交。" \
  --reports "用中文简洁汇报:改了哪些文件、单测和 herdr-app check 的结果、app 重启后界面是否正常,以及哪些没有验证;需要用户决定的事单独列出。"
