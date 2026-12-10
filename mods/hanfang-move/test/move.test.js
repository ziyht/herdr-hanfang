// 移动标签页纯逻辑的单测:node --test mods/hanfang-move/test/
// io 是假的:布局文档放在一个对象里,setDoc 模拟 core 的版本检查。
import { test } from "node:test";
import assert from "node:assert/strict";
import { machineOf, localId, plan, move } from "../move.js";

// 夹具:本机两个空间;远程机器 zw6-8 两个空间。tbA 是要移的标签页:三个窗格(含一个模块窗格),名字是起过的。
const world = () => ({
  version: 300,
  writes: 0,
  doc: {
    spaces: [
      { id: "sp1", name: "local", folder: "~", tabs: [
        { id: "tbX", name: "", root: { type: "row", children: [{ type: "block", content: { terminal: "t1" } }] } },
        { id: "tbA", name: "开发", root: { type: "row", children: [
          { type: "block", id: "pa1", content: { terminal: "t2" } },
          { type: "column", children: [{ type: "block", id: "pa2", content: { terminal: "t3" } }, { type: "block", id: "pa3", content: { mod: "files-zh" } }] },
        ] } },
      ] },
      { id: "sp2", name: "cms", folder: "~/x", tabs: [{ id: "tbB", name: "", root: { type: "row", children: [{ type: "block", content: { terminal: "t4" } }] } }] },
      { id: "sp3", name: "yht", folder: "~", tabs: [{ id: "tbC", name: "", root: { type: "row", children: [] } }] },
      { id: "sp4", name: "ops", folder: "~", tabs: [{ id: "tbD", name: "", root: { type: "row", children: [] } }] },
    ],
  },
  spaces: [
    { id: "sp1", name: "local", machine: null, active: true, tabs: [
      { id: "tbX", name: "1", named: false, panes: 1, active: false, settled: false },
      { id: "tbA", name: "开发", named: true, panes: 3, active: true, settled: true }] },
    { id: "sp2", name: "cms", machine: null, active: false, tabs: [{ id: "tbB", name: "1", named: false, panes: 1, active: true, settled: false }] },
    { id: "zw6-8/sp3", name: "yht", machine: "zw6-8", active: false, tabs: [{ id: "zw6-8/tbC", name: "1", named: false, panes: 1, active: true, settled: false }] },
    { id: "zw6-8/sp4", name: "ops", machine: "zw6-8", active: false, tabs: [{ id: "zw6-8/tbD", name: "1", named: false, panes: 1, active: true, settled: false }] },
  ],
  panes: [
    { pane: "px", terminal: "t1", tab: "tbX" },
    { pane: "pa1", terminal: "t2", tab: "tbA", name: "编译" },
    { pane: "pa2", terminal: "t3", tab: "tbA", name: null },
    { pane: "pa3", terminal: null, mod: "files-zh", tab: "tbA" },
    { pane: "pb", terminal: "t4", tab: "tbB" },
    { pane: "pc", terminal: "zw6-8/t1", tab: "zw6-8/tbC" },
  ],
  labels: [],
});

// 假 io:文档写进去之后,应用那边的 spaces() 要晚两拍才跟上(和真实一样是异步通知)。
// follow 是 [标签页 id, 目标空间 id](应用那边的写法),用来模拟这一步;不给就永不跟上。
function fakeIo(w, { conflictOnce = false, follow, labelFails = 0 } = {}) {
  let clock = 0, pending = 0, stale = conflictOnce;
  return {
    // conflictOnce: 第一次读到的版本号是旧的(期间别人写过一次)。
    getDoc: async () => {
      const doc = structuredClone({ version: w.version - (stale ? 1 : 0), spaces: w.doc.spaces });
      stale = false;
      return doc;
    },
    setDoc: async (spaces, version) => {
      if (version !== w.version) return "version mismatch";
      w.writes++;
      w.doc.spaces = spaces;
      w.version++;
      pending = 2;
      return null;
    },
    relabel: async (terminals, spaceId) => {
      let failed = 0;
      for (let i = 0; i < terminals.length; i++) {
        if (i < labelFails) failed++;
        else w.labels.push([terminals[i], spaceId]);
      }
      return failed;
    },
    spaces: () => w.spaces,
    sleep: async () => {
      clock += 100;
      if (follow && pending > 0 && --pending === 0) {
        const [tabId, dstId] = follow;
        const tab = w.spaces.flatMap((s) => s.tabs).find((t) => t.id === tabId);
        const src = w.spaces.find((s) => s.tabs.includes(tab));
        src.tabs = src.tabs.filter((t) => t !== tab);
        w.spaces.find((s) => s.id === dstId).tabs.push(tab);
      }
    },
    now: () => clock,
  };
}

const P = (w, extra = {}) => plan({ spaces: w.spaces, panes: w.panes, ...extra });
const tabIn = (w, spaceId) => w.spaces.find((s) => s.id === spaceId).tabs.map((t) => t.id);

test("machineOf / localId: 远程地址带机器前缀,本机不带", () => {
  assert.equal(machineOf("t5"), null);
  assert.equal(machineOf("zw6-8/t1"), "zw6-8");
  assert.equal(localId("zw6-8/sp3", "zw6-8"), "sp3");
  assert.equal(localId("sp3", "zw6-8"), "sp3");
  assert.equal(localId("sp2", null), "sp2");
});

test("plan: 按标签页为单位,记下页里的终端、是否正显示、是否原空间最后一页", () => {
  const w = world();
  const p = P(w, { tab: "tbA" });
  assert.deepEqual(p.terminals, ["t2", "t3"]);
  assert.equal(p.panes, 3);
  assert.equal(p.shown, true);
  assert.equal(p.last, false);
  assert.equal(p.name, "开发");
  assert.deepEqual(p.targets.map((s) => s.id), ["sp2"]);
  assert.deepEqual(p.from, { id: "sp1", name: "local" });
});

test("plan: 只给窗格 id 时反查它所在的标签页", () => {
  const w = world();
  assert.equal(P(w, { pane: "pa2" }).tab, "tbA");
  assert.equal(P(w, { pane: "pa3" }).tab, "tbA");
});

test("plan: 远程标签页只列同一台远程机器的空间,id 用本地的", () => {
  const w = world();
  const p = P(w, { tab: "zw6-8/tbC" });
  assert.equal(p.machine, "zw6-8");
  assert.equal(p.tabIdLocal, "tbC");
  assert.deepEqual(p.targets.map((s) => s.id), ["zw6-8/sp4"]);
});

test("plan: 找不到标签页返回 null", () => {
  const w = world();
  assert.equal(P(w, { tab: "tbNope" }), null);
  assert.equal(P(w, {}), null);
});

test("move: 文档里整页挪过去,分屏树和窗格 id 原样,再补 herdr.space 标签", async () => {
  const w = world();
  const before = JSON.stringify(w.doc.spaces[0].tabs[1]);
  const p = P(w, { tab: "tbA" });
  const r = await move(p, p.targets[0], fakeIo(w, { follow: ["tbA", "sp2"] }));
  assert.equal(r.tab, "tbA");
  assert.equal(r.stale, 0);
  assert.equal(JSON.stringify(w.doc.spaces.find((s) => s.id === "sp2").tabs[1]), before);
  assert.deepEqual(tabIn(w, "sp1"), ["tbX"]);
  assert.deepEqual(tabIn(w, "sp2"), ["tbB", "tbA"]);
  assert.deepEqual(w.labels, [["t2", "sp2"], ["t3", "sp2"]]);
});

test("move: 写入因版本不符被拒时,重读文档再试", async () => {
  const w = world();
  const p = P(w, { tab: "tbA" });
  const io = fakeIo(w, { conflictOnce: true, follow: ["tbA", "sp2"] });
  await move(p, p.targets[0], io);
  assert.equal(w.writes, 1);
  assert.deepEqual(tabIn(w, "sp2"), ["tbB", "tbA"]);
});

test("move: 一直写不进去就报错,文档不动", async () => {
  const w = world();
  const io = fakeIo(w, { follow: ["tbA", "sp2"] });
  io.setDoc = async () => "machine unreachable";
  await assert.rejects(move(P(w, { tab: "tbA" }), { id: "sp2" }, io), /没有写成:machine unreachable/);
  assert.deepEqual(tabIn(w, "sp1"), ["tbX", "tbA"]);
});

test("move: Herdr 没把标签页显示到目标空间时报错", async () => {
  const w = world();
  await assert.rejects(move(P(w, { tab: "tbA" }), { id: "sp2" }, fakeIo(w)), /没有把标签页显示到目标空间/);
});

test("move: 标签页或目标空间在文档里找不到了,报错", async () => {
  const w = world();
  await assert.rejects(move(P(w, { tab: "tbA" }), { id: "spNope" }, fakeIo(w)), /找不到这个标签页或目标空间/);
});

test("move: 读不到文档时报错", async () => {
  const w = world();
  const io = fakeIo(w);
  io.getDoc = async () => null;
  await assert.rejects(move(P(w, { tab: "tbA" }), { id: "sp2" }, io), /读不到这台机器的布局文档/);
});

test("move: 远程机器的标签页,文档和标签都用本地 id,窗格一个不少", async () => {
  const w = world();
  w.panes.push({ pane: "pd", terminal: "zw6-8/t2", tab: "zw6-8/tbC" });
  const p = P(w, { tab: "zw6-8/tbC" });
  assert.deepEqual(p.terminals, ["zw6-8/t1", "zw6-8/t2"]);
  await move(p, p.targets[0], fakeIo(w, { follow: ["zw6-8/tbC", "zw6-8/sp4"] }));
  assert.deepEqual(tabIn(w, "zw6-8/sp4"), ["zw6-8/tbD", "zw6-8/tbC"]);
  assert.deepEqual(w.labels, [["zw6-8/t1", "sp4"], ["zw6-8/t2", "sp4"]]);
});

test("move: 标签没改成不算失败,只报告个数", async () => {
  const w = world();
  const r = await move(P(w, { tab: "tbA" }), { id: "sp2" }, fakeIo(w, { follow: ["tbA", "sp2"], labelFails: 1 }));
  assert.equal(r.stale, 1);
  assert.deepEqual(tabIn(w, "sp2"), ["tbB", "tbA"]);
});
