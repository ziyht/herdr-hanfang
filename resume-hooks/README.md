# resume-hooks — 让 agent 报出自己的会话 id

`hanfang-resume` 在终端被重建(core 重启丢了 holder、holder 崩溃、机器重启)之后,要把
`<agent> resume <会话 id>` 敲回新的 shell。它得先知道**这个终端上次的会话 id**,所以每个
agent 用自己的 hook 把 id 打到终端标签上:

```
hc label <终端> hanfang.session=<agent>:<会话 id>
```

标签由 hc 存在 core 的 `terminals.json` 里,core 重启不丢。id 过了形状校验才会被拼进命令。

| agent | 怎么记 | 恢复命令 |
|---|---|---|
| Claude Code | `claude-session.sh`(SessionStart hook) | `claude --resume <id>` |
| Hermes | **不用 hook**:它在带 `OSC7577_TOKEN` 的终端里会自己上报恢复命令,core 原生就能恢复 | core 自己跑 `hermes … --resume <id>` |
| Codex | 还没接:它不上报 OSC 7577,要靠 `~/.codex/hooks.json`,需要你同意再改 | `codex resume <id>` |

## Claude

```sh
~/.config/herdr-app/hanfang/resume-hooks/install.sh
```

往 `~/.claude/settings.json` 的 `hooks.SessionStart` 追加一组(已有的不动,先备份):

```json
{ "hooks": [{ "type": "command", "command": "\"$HOME/.config/herdr-app/hanfang/resume-hooks/claude-session.sh\"", "timeout": 5 }] }
```

- 启动、`--resume`、`/resume`、`/clear`、压缩后都会触发;`/clear` 换了新 id,标签跟着换。
- 只在 hc 的终端里生效(靠环境里的 `HC_TERMINAL_ID`),其它地方直接退出。
- 实测(2026-12-11,Claude Code 2.1.345):`claude -p` 和带子 agent 的一次运行,标签都是主会话的 id。
- 卸载:把那一组从 `hooks.SessionStart` 里删掉。

## Hermes

不用做任何事,但有两个前提:

- 终端得是 **hc 建的时候就带 keep** 的(环境里才有 `OSC7577_TOKEN`)。2026-12 之前建的、或
  后来才被 Herdr 认领的老终端没有 token,里面的 Hermes 丢了只能用右键「恢复会话…」手动恢复。
- 会话要被 gateway 确认落盘之后 Hermes 才上报,刚开几秒的那种不算。

hermes-bridge 的 hook 没法用来记会话:共享 gateway 架构下 hook 跑在 gateway 进程底下,
不在终端的进程树里,找不到自己是哪个终端(2026-12-11 试过,已还原)。
