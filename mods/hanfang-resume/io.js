// 真实操作:读会话库(store.js)、往终端里敲恢复命令。纯逻辑在 core.js / sessions.js。
import { home, hc, exec } from "herdr";
import { list, dshLatest } from "./store.js";
import { sent, notFound, fileIds } from "./core.js";

// send 把命令敲进终端并回车;没敲进去(终端还没准备好等)返回 false,调用方隔一会儿再试。
export function resumeIo(cx) {
  return {
    sleep: (ms) => cx.sleep(ms),
    send: async (address, command) => sent(await hc(["send", address, command])),
    list: (cwd, limit) => list(home(), cwd, limit, exec),
    // dsh-tui 的当前会话(按目录猜,见 store.js 的 dshLatest)和往终端打标签。
    dshLatest: (cwd) => dshLatest(home(), cwd, exec),
    label: async (address, value) => (await hc(["label", address, value])).code === 0,
    // Herdr 是否明确回答「没有这个终端」。问不出来(抛错、连不上)一律当作没回答。
    gone: async (address) => {
      try {
        return notFound(await hc(["get", address]), address);
      } catch {
        return false;
      }
    },
    // 按终端保存的命令历史放在哪(shell-history/ 的钩子写的);没有这个目录就是没装。
    historyDir: async () => {
      const r = await exec(
        "sh",
        ["-c", 'd="${XDG_STATE_HOME:-$HOME/.local/state}/herdr/hanfang-history"; [ -d "$d" ] && printf %s "$d"', "hanfang-resume"],
        { timeout: 5000 },
      );
      return r.code === 0 ? String(r.stdout ?? "").trim() : null;
    },
    // 历史目录里现有的文件,一行一个终端编号(名字不像编号的不列)。列不出来就是空的。
    historyFiles: async (dir) =>
      fileIds((await exec(
        "sh",
        ["-c", 'for f in "$1"/*.hist; do [ -e "$f" ] && basename "$f" .hist; done', "hanfang-resume", dir],
        { timeout: 5000 },
      )).stdout),
    // 只删 <目录>/<终端编号>.hist 这一个文件;编号由调用方先用 HISTORY_ID 验过。
    dropHistory: async (dir, address) =>
      (await exec("sh", ["-c", 'rm -f -- "$1/$2.hist"', "hanfang-resume", dir, address], { timeout: 5000 })).code === 0,
  };
}
