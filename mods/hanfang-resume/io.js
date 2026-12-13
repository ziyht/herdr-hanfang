// 真实操作:读会话库(store.js)、往终端里敲恢复命令。纯逻辑在 core.js / sessions.js。
import { home, hc, exec } from "herdr";
import { list, dshLatest } from "./store.js";
import { sent } from "./core.js";

// send 把命令敲进终端并回车;没敲进去(终端还没准备好等)返回 false,调用方隔一会儿再试。
export function resumeIo(cx) {
  return {
    sleep: (ms) => cx.sleep(ms),
    send: async (address, command) => sent(await hc(["send", address, command])),
    list: (cwd, limit) => list(home(), cwd, limit, exec),
    // dsh-tui 的当前会话(按目录猜,见 store.js 的 dshLatest)和往终端打标签。
    dshLatest: (cwd) => dshLatest(home(), cwd, exec),
    label: async (address, value) => (await hc(["label", address, value])).code === 0,
  };
}
