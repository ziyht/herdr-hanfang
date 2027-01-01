// 普通终端的命令开始/结束状态(shell 钩子 shell/hanfang.zsh 打的标签)。纯逻辑,不 import herdr。
// 标签 hanfang.cmd 的值是 <状态>:<毫秒时间戳>,每次只留最新一条:
//   run   命令进行中
//   ok    正常结束,退出码 0
//   fail  失败,退出码非 0
//   end   shell 刚启动,还不知道结果(用来清掉 shell 被杀后留下的 run)
export const CMD_LABEL = "hanfang.cmd";

// 标签里现在的状态;没有钩子、没报过、或写得看不懂时是 null。
export function cmdState(labels) {
  const raw = labels?.[CMD_LABEL];
  if (typeof raw !== "string") return null;
  const cut = raw.lastIndexOf(":");
  const state = raw.slice(0, cut);
  const at = Number(raw.slice(cut + 1));
  if (!["run", "ok", "fail", "end"].includes(state) || !Number.isFinite(at)) return null;
  return state;
}

// 命令在进行中。Herdr 认不出前台程序时(macOS 的 top 带特权,读不到它的命令行)它按 shell 处理,
// 侧栏靠这条标签补上:钩子说在跑就是在跑。
export function commandRunning(labels) {
  return cmdState(labels) === "run";
}
