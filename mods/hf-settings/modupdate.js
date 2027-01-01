// 「mods」一页的检查更新:联网只在这个文件里。先 gh、再 curl 的顺序和结果的并合都在 upstreams.js(不 import herdr),
// 这里只做三件事:exec 跑命令、把记录写进数据目录里的一个文件、用 readTextFile 把它读回来。
// 整个过程在后台做,不挡界面;哪一步没成都只当这一项没查到,不弹错误。

import { exec, readTextFile, writeTextFile, appHome } from "herdr";
import { checkAll } from "./upstreams.js";

// 不经过 shell:命令和参数原样交给 exec。网络最多等 30 秒。
export const run = (plan) => exec(plan.cmd, plan.args, { timeout: 30000 });

// 记录文件:<配置目录>/data/hf-settings/mod-updates.json
export const recordPath = () => `${appHome()}/data/hf-settings/mod-updates.json`;

export async function fetchUpdates() {
  return checkAll(run);
}

// 文件不存在(读到 null)、读不了,都当作没有记录。
export async function loadRecord(path, parse) {
  try {
    const text = await readTextFile(path);
    return text ? parse(text) : { checkedAt: null, remote: {} };
  } catch {
    return { checkedAt: null, remote: {} };
  }
}

// 写之前先读一遍,把读到的内容当 expected 交给 writeTextFile:文件被别处改过就不写,不覆盖。
export async function saveRecord(path, record) {
  const write = async () => {
    const current = await readTextFile(path);
    await writeTextFile(path, JSON.stringify(record, null, 2) + "\n", current);
  };
  try {
    await write();
    return true;
  } catch {
    try {
      // 目录都还没有时 writeTextFile 写不进去:建一次目录再试一次。
      await exec("mkdir", ["-p", path.slice(0, path.lastIndexOf("/"))], { timeout: 10000 });
      await write();
      return true;
    } catch {
      return false;
    }
  }
}
