// 目录 → 当前分支(读 .git/HEAD,不启动 git)的单测:node --test mods/hanfang-sidebar/test/
import { test } from "node:test";
import assert from "node:assert/strict";
import { parseHead, gitdirPath, repoAt, branchOf, branchLabel, headReader, readIn, MAX_UP } from "../githead.js";

const SHA = "3f2a9c14b7e5d8061a2c3b4d5e6f708192a3b4c5"; // 40 位
// 一套假的文件:路径 → 内容(也记下每次读了什么);null 表示读的时候出错(抛异常)。
const filesOf = (files) => {
  const calls = [];
  const readText = async (path, opts) => {
    calls.push([path, opts?.on ?? null]);
    // 别的机器上的文件按「机器|路径」存;没写的就是那台机器上没有这个文件。
    const key = opts?.on ? `${opts.on}|${path}` : path;
    if (!(key in files)) return null;
    if (files[key] === null) throw new Error("io");
    return files[key];
  };
  return { readText, calls };
};

test(".git/HEAD:在分支上、游离 HEAD、认不出的内容", () => {
  assert.deepEqual(parseHead("ref: refs/heads/main\n"), { branch: "main" });
  assert.deepEqual(parseHead("  ref: refs/heads/feat/中文分支 "), { branch: "feat/中文分支" });
  assert.deepEqual(parseHead(`ref: refs/heads/${SHA}`), { branch: SHA }, "rebase 时 refs/heads 下也可能是提交号,照分支名显示");
  assert.deepEqual(parseHead("ref: refs/remotes/origin/main"), { branch: "remotes/origin/main" }, "heads 以外的引用去掉 refs/");
  assert.deepEqual(parseHead("ref: refs/\n"), null);
  assert.deepEqual(parseHead(`${SHA}\n`), { detached: SHA });
  assert.deepEqual(parseHead(`${SHA}${SHA.slice(0, 24)}\n`), { detached: SHA + SHA.slice(0, 24) }, "SHA-256 仓库");
  for (const bad of ["", null, undefined, "main", "ref:", "0123", "<html>"]) assert.equal(parseHead(bad), null);
});

test(".git 文件指向的 git 目录:绝对路径、相对路径、认不出", () => {
  assert.equal(gitdirPath("/w/tree", "gitdir: /r/.git/worktrees/tree\n"), "/r/.git/worktrees/tree");
  assert.equal(gitdirPath("/w/tree", "gitdir: ../.git/worktrees/tree"), "/w/.git/worktrees/tree");
  assert.equal(gitdirPath("/w/sub/mod", "gitdir: ../../.git/modules/mod"), "/w/.git/modules/mod");
  assert.equal(gitdirPath("/w/tree", "gitdir: ."), "/w/tree");
  assert.equal(gitdirPath("/w/tree", "not a gitdir file"), null);
  assert.equal(gitdirPath("/w/tree", "gitdir: "), null);
});

test("普通仓库:读目录自己的 .git/HEAD,只读一次", async () => {
  const { readText, calls } = filesOf({ "/w/proj/.git/HEAD": "ref: refs/heads/main\n" });
  assert.deepEqual(await repoAt("/w/proj", readText), { branch: "main" });
  assert.deepEqual(calls, [["/w/proj/.git/HEAD", null]], "只读这一个文件");
  assert.deepEqual(await branchOf("/w/proj", readText), { branch: "main", root: "/w/proj" });
  assert.equal(calls.length, 2, "找到就停,不再往上一级找");
});

test("游离 HEAD:报提交号,显示前 7 位", async () => {
  const { readText } = filesOf({ "/w/proj/.git/HEAD": `${SHA}\n` });
  const info = await branchOf("/w/proj", readText);
  assert.deepEqual(info, { detached: SHA, root: "/w/proj" });
  assert.equal(branchLabel(info), SHA.slice(0, 7));
  assert.equal(branchLabel({ branch: "dev" }), "dev");
  assert.equal(branchLabel(null), null);
});

test("worktree:.git 是文件,HEAD 在它指向的 git 目录里", async () => {
  const gd = "/w/repo/.git/worktrees/wt";
  const abs = filesOf({ "/w/wt/.git": `gitdir: ${gd}\n`, [`${gd}/HEAD`]: "ref: refs/heads/topic\n" });
  assert.deepEqual(await branchOf("/w/wt", abs.readText), { branch: "topic", root: "/w/wt" });
  assert.deepEqual(abs.calls, [["/w/wt/.git/HEAD", null], ["/w/wt/.git", null], [`${gd}/HEAD`, null]]);
  const rel = filesOf({ "/w/wt/.git": "gitdir: ../repo/.git/worktrees/wt", "/w/repo/.git/worktrees/wt/HEAD": "ref: refs/heads/topic\n" });
  assert.deepEqual(await repoAt("/w/wt", rel.readText), { branch: "topic" });
  // 指向的目录读不到 HEAD:不算仓库
  const gone = filesOf({ "/w/wt/.git": "gitdir: /nowhere/lost\n" });
  assert.equal(await repoAt("/w/wt", gone.readText), null);
});

test("不是仓库:一路读到根目录都是空的,返回 null 不报错", async () => {
  const { readText, calls } = filesOf({});
  assert.equal(await branchOf("/Users/me/a/b", readText), null);
  assert.deepEqual(calls.map((c) => c[0]), [
    "/Users/me/a/b/.git/HEAD", "/Users/me/a/b/.git",
    "/Users/me/a/.git/HEAD", "/Users/me/a/.git",
    "/Users/me/.git/HEAD", "/Users/me/.git",
    "/Users/.git/HEAD", "/Users/.git",
    "/.git/HEAD", "/.git",
  ]);
  const broken = filesOf({ "/w/proj/.git/HEAD": null, "/w/proj/.git": "garbage" });
  assert.equal(await branchOf("/w/proj/", broken.readText), null, "读出错、内容认不出都不抛");
  assert.equal(await branchOf("relative/path", readText), null);
  assert.equal(await branchOf(null, readText), null);
});

test("终端停在仓库的子目录:分支和根目录都是上级那个仓库的", async () => {
  const { readText } = filesOf({ "/w/proj/.git/HEAD": "ref: refs/heads/dev\n" });
  assert.deepEqual(await branchOf("/w/proj/packages/ui/src", readText), { branch: "dev", root: "/w/proj" });
});

test("一层只看最多 MAX_UP 级,不会无限往上找", async () => {
  const { readText, calls } = filesOf({});
  await branchOf(`/${"a/".repeat(40)}x`, readText);
  assert.equal(calls.length, (MAX_UP + 1) * 2);
});

test("一次刷新共用的读取器:同一个(机器, 路径)只读一次,并且带上机器", async () => {
  const { readText, calls } = filesOf({ "/w/proj/.git/HEAD": "ref: refs/heads/main\n", "/h/me/.git/HEAD": "ref: refs/heads/home\n" });
  const r = headReader(readText);
  assert.deepEqual(await r.branchOf(null, "/w/proj/a"), { branch: "main", root: "/w/proj" });
  assert.deepEqual(await r.branchOf(null, "/w/proj/b/c"), { branch: "main", root: "/w/proj" });
  assert.equal(await r.branchOf("box", "/w/proj"), null, "别的机器各读各的");
  const local = calls.filter((c) => c[1] !== "box");
  assert.deepEqual(local.map((c) => c[0]), [
    "/w/proj/a/.git/HEAD", "/w/proj/a/.git",
    "/w/proj/.git/HEAD",
    "/w/proj/b/c/.git/HEAD", "/w/proj/b/c/.git",
    "/w/proj/b/.git/HEAD", "/w/proj/b/.git",
  ]);
  assert.ok(calls.filter((c) => c[1] === "box").length >= 1);
});

test("读取等待有上限:超时或出错都算读不到,不拖住刷新", async () => {
  assert.equal(await readIn(new Promise(() => {}), 20), null, "一直不返回:到时间按读不到算");
  assert.equal(await readIn(Promise.reject(new Error("machine unreachable")), 1000), null, "出错不抛");
  assert.equal(await readIn(Promise.resolve("ref: refs/heads/main"), 1000), "ref: refs/heads/main");
});

test("目录什么时候有分支显示、显示什么(画标题用的判断)", () => {
  // 还没查过(表里没有)→ 没有可显示的分支,但要提醒补查;查过了不是仓库(null)→ 不显示,也不用补查。
  const table = new Map([["|/w/proj", { branch: "main", root: "/w/proj" }], ["|/w/plain", null], ["box|/srv/app", { detached: SHA, root: "/srv" }]]);
  const shown = (machine, path) => {
    if (!table.has(`${machine ?? ""}|${path}`)) return "pending";
    return branchLabel(table.get(`${machine ?? ""}|${path}`));
  };
  assert.equal(shown(null, "/w/proj"), "main");
  assert.equal(shown("box", "/srv/app"), SHA.slice(0, 7), "游离 HEAD 显示短的提交号");
  assert.equal(shown(null, "/w/plain"), null, "不是仓库:不显示分支");
  assert.equal(shown(null, "/w/new"), "pending");
  assert.equal(shown(null, "/srv/app"), "pending", "同一目录在别的机器上各算各的");
});
