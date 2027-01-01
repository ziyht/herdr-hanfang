// 一个目录是不是 git 仓库、现在在哪个分支:直接读仓库里的 .git/HEAD,不启动 git 进程。
// 本模块不 import herdr(读文件由调用方传进来),单测在 test/githead.test.js。
//
// 读什么:
//   - <目录>/.git/HEAD:普通仓库。内容 ref: refs/heads/<分支名> 是在某个分支上;只有一串提交号
//     是游离 HEAD(detached),显示短的提交号。
//   - <目录>/.git 是一个文件而不是目录(worktree、子模块):内容 gitdir: <路径> 指向真正的
//     git 目录,HEAD 在那个目录里。路径可以是绝对的,也可以是相对于 <目录> 的。
//   - 目录自己不在仓库里时往上一级找(终端停在仓库的子目录里时,分支是整个仓库的),到根目录为止。
// 读不到、内容认不出,都算「不是仓库」(返回 null),不报错。

export const MAX_UP = 16; // 最多往上找几级(目录再深也不至于比这更深)

// .git/HEAD 的内容 → { branch }、{ detached: 提交号 } 或 null(认不出)。
export function parseHead(text) {
  const head = String(text ?? "").trim();
  if (head.startsWith("ref: ")) {
    const ref = head.slice(5).trim();
    const branch = ref.startsWith("refs/heads/") ? ref.slice(11) : ref.startsWith("refs/") ? ref.slice(5) : "";
    return branch ? { branch } : null;
  }
  return /^[0-9a-f]{40}([0-9a-f]{24})?$/i.test(head) ? { detached: head.toLowerCase() } : null;
}

// .git 文件的内容(gitdir: <路径>)→ 真正 git 目录的路径;相对路径按 <目录> 算;认不出返回 null。
export function gitdirPath(dir, text) {
  const m = /^gitdir:\s*(\S+)\s*$/.exec(String(text ?? ""));
  if (!m) return null;
  let p = m[1];
  if (!p.startsWith("/")) p = `${dir.replace(/\/+$/, "")}/${p}`;
  const out = [];
  for (const seg of p.split("/")) {
    if (!seg || seg === ".") continue;
    if (seg === "..") out.pop();
    else out.push(seg);
  }
  return `/${out.join("/")}`;
}

const read = async (readText, path) => {
  const v = await readText(path).catch(() => null);
  return typeof v === "string" ? v : null;
};

// 这一级目录是不是仓库、在哪个分支;不是返回 null。
export async function repoAt(dir, readText) {
  const dot = `${dir === "/" ? "" : dir}/.git`;
  let head = await read(readText, `${dot}/HEAD`);
  if (head == null) {
    // .git 可能是一个文件(worktree、子模块):顺着它指的 git 目录再读一次
    const gitdir = gitdirPath(dir, await read(readText, dot));
    if (!gitdir || gitdir === dir) return null;
    head = await read(readText, `${gitdir}/HEAD`);
  }
  return parseHead(head);
}

// 一个目录(含它的上级目录)所在的仓库和分支:{ ...parseHead 的结果, root: 仓库根目录 };不是仓库返回 null。
export async function branchOf(dir, readText) {
  if (typeof dir !== "string" || !dir.startsWith("/")) return null;
  for (let d = dir.replace(/\/+$/, "") || "/", up = 0; d && up <= MAX_UP; up++) {
    const info = await repoAt(d, readText);
    if (info) return { ...info, root: d };
    if (d === "/") break;
    d = d.slice(0, d.lastIndexOf("/")) || "/";
  }
  return null;
}

// 标题上显示的字:分支名;游离 HEAD 显示提交号的前 7 位。
export function branchLabel(info) {
  if (!info) return null;
  return info.branch ?? info.detached.slice(0, 7);
}

// 一次刷新里所有目录共用的读取器:同一个(机器, 路径)只读一次(上一级目录会反复查到)。
// readText(path, { on }) 由调用方提供(views/rail.js 传 Herdr 的 readTextFile);machine 为 null 是本机。
// 「等 ms 毫秒」的 promise,用 after 定时(默认 setTimeout,给单测和 Node 用)。
// Herdr 的 mod 运行时里 setTimeout 虽然存在,clearTimeout 却不能调用(一调用就抛错),所以 Herdr 里要传它
// 自己的定时器:views/rail.js 传 (ms, done) => cx.timer.after(ms, done)。
export function sleepOf(after = (ms, done) => setTimeout(done, ms)) {
  return (ms) => new Promise((done) => after(ms, done));
}

// 一次读取最多等 ms 毫秒:超时、出错都算读不到(null)。断连的机器上读文件可能要等很久,不能让一台
// 机器拖住整轮刷新。sleep 坏了(起不了定时器)就不设上限,照等读取本身,不要把还没读完的当成读不到。
export function readIn(promise, ms, sleep = sleepOf()) {
  const wait = sleep(ms).catch(() => new Promise(() => {}));
  return Promise.race([Promise.resolve(promise).catch(() => null), wait.then(() => null)]);
}

export function headReader(readText) {
  const memo = new Map();
  const once = async (machine, path) => {
    const key = `${machine ?? ""}|${path}`;
    if (!memo.has(key)) memo.set(key, readText(path, { on: machine ?? null }));
    return memo.get(key);
  };
  return {
    repoAt: (machine, dir) => repoAt(dir, (p) => once(machine, p)),
    branchOf: (machine, dir) => branchOf(dir, (p) => once(machine, p)),
  };
}
