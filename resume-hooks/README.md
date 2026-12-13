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
| Codex | `codex-session.sh`(SessionStart hook) | `codex resume <id>` |
| pi | **不用 hook**:发过一条消息后自己上报 `pi --session <id>` | core 自己跑 `pi --session <id>` |
| omp | **不用 hook**:启动时就上报自己的路径(不带会话 id) | `omp --resume <id>`(只能右键手动) |
| dsh-tui | **不用 hook**:不上报也没有可用的 hook,mod 按「同目录最新的会话」猜,打到标签上 | `dsh-tui --resume <id>` |

## 一键

```sh
~/.config/herdr-app/hanfang/resume-hooks/install.sh
```

注册 Claude 和 Codex 两家的 hook;pi、omp、dsh-tui 不用配置。

## Claude

往 `~/.claude/settings.json` 的 `hooks.SessionStart` 追加一组(已有的不动,先备份):

```json
{ "hooks": [{ "type": "command", "command": "\"$HOME/.config/herdr-app/hanfang/resume-hooks/claude-session.sh\"", "timeout": 5 }] }
```

- 启动、`--resume`、`/resume`、`/clear`、压缩后都会触发;`/clear` 换了新 id,标签跟着换。
- 只在 hc 的终端里生效(靠环境里的 `HC_TERMINAL_ID`),其它地方直接退出。
- 实测(2026-12-11,Claude Code 2.1.345):`claude -p` 和带子 agent 的一次运行,标签都是主会话的 id。
- 卸载:把那一组从 `hooks.SessionStart` 里删掉。

## Codex

往 `~/.codex/hooks.json` 的 `hooks.SessionStart` 第一组里追加一条(先备份;文件不存在就新建):

```json
{ "hooks": [{ "type": "command", "command": "\"$HOME/.config/herdr-app/hanfang/resume-hooks/codex-session.sh\"", "timeout": 5 }] }
```

- `timeout` 必须是数字。写成字符串 `"5"` 时 Codex 会报 `invalid type: string "5", expected u64`,**所有** hook 都不执行。
- 注册后第一次开 Codex 会提示「Hooks need review」,选 **Trust all and continue** 才生效
  (确认记在 `~/.codex/config.toml` 的 `[hooks.state.…]` 里)。
- 实测(2026-12-12,Codex 0.177.3):新会话开始后标签是 `codex:<session id>`,和 `~/.codex/sessions` 里的对得上。
- 卸载:把那条从 `hooks.SessionStart` 里删掉。

## pi / omp

不用做任何事,但它们**自己上报**恢复命令,所以走的是 core 的原生恢复,不经过这个 mod:
终端丢了以后 core 直接跑上报的那条命令。前提和 Hermes 一样:终端建立时就带 keep(有 `OSC7577_TOKEN`)。

- pi:发第一条消息之后才上报(`pi --session <id>`),刚打开还没说话的终端丢了恢复不了。
- omp:上报的只有自己的路径,不带会话 id ——丢了不会被自动恢复,只能右键「恢复会话…」手动选。

## dsh-tui

没有 hook,也不上报,只能猜:某个目录下**只有一个** dsh-tui 终端、而且它还没有 dsh 的标签时,
mod 把这个目录下最新的会话 id 打到标签上(每 10 秒看一次)。之后丢了就和别家一样自动恢复。

- 同一目录开两个以上 dsh-tui 终端时分不清是谁的,不猜(不自动恢复,右键手动选)。
- 猜错的后果:恢复成同目录的另一个会话。
- 在 dsh-tui 里用 `/resume` 换了会话,标签不会跟着换。

## Hermes

不用做任何事,但有两个前提:

- 终端得是 **hc 建的时候就带 keep** 的(环境里才有 `OSC7577_TOKEN`)。2026-12 之前建的、或
  后来才被 Herdr 认领的老终端没有 token,里面的 Hermes 丢了只能用右键「恢复会话…」手动恢复。
- 会话要被 gateway 确认落盘之后 Hermes 才上报,刚开几秒的那种不算。

hermes-bridge 的 hook 没法用来记会话:共享 gateway 架构下 hook 跑在 gateway 进程底下,
不在终端的进程树里,找不到自己是哪个终端(2026-12-11 试过,已还原)。
