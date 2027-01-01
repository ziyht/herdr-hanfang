// move.js 的真实操作。布局文档走 core 的 JSON-RPC(doc.get / doc.set):用 `hc connect`
// 发一行请求、读一行回复;远程机器在请求的 on 里指定。
import { exec, hc, spaces } from "herdr";

const DOC = "herdr-app";

async function rpc(machine, method, params) {
  const request = JSON.stringify({ jsonrpc: "2.0", id: 1, method, params: { name: DOC, ...(machine ? { on: machine } : {}), ...params } });
  const r = await exec("sh", ["-c", 'printf \'%s\\n\' "$1" | hc connect', "herdr-move", request]);
  let reply;
  try {
    reply = JSON.parse(r.stdout.split("\n")[0]);
  } catch {}
  if (r.code !== 0 || !reply) throw new Error((r.stderr || r.stdout || "hc connect 没有回复").trim());
  if (reply.error) throw new Error(reply.error.data?.kind || reply.error.message || "core 拒绝了这次请求");
  return reply.result;
}

function docOf(result) {
  return Array.isArray(result?.value?.spaces) ? { version: result.version, spaces: result.value.spaces } : null;
}

// machine: null 是本机,否则是空间所在的机器名(plan 之后才知道,所以按机器造)。
export function moveIo(cx, machine) {
  return {
    getDoc: async () => docOf(await rpc(machine, "doc.get", {})),
    setDoc: async (list, version) => {
      try {
        await rpc(machine, "doc.set", { value: { spaces: list }, version });
        return null;
      } catch (e) {
        return String(e?.message ?? e);
      }
    },
    // 返回没改成功的个数。hc 认得带机器前缀的地址,会自己转到那台机器上。
    relabel: async (terminals, spaceId) => {
      let failed = 0;
      for (const address of terminals) {
        if ((await hc(["label", address, `herdr.space=${spaceId}`])).code !== 0) failed++;
      }
      return failed;
    },
    spaces,
    sleep: (ms) => cx.sleep(ms),
    now: Date.now,
  };
}
