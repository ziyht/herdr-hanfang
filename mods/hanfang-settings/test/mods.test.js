import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import {
  MODS, KINDS, SOURCES, bySource, sourceOf, PANEL, mod, needs, usedBy, paths, isKnown, dirState, readState, setEnabled, movedSince,
  find, findAll, blockShown, shownBlocks, panelShowing, panelCommands,
} from "../mods.js";

const NAMES = [
  "hanfang-workspace-chrome", "hanfang-sidebar", "hanfang-tabs", "hanfang-resume", "hanfang-toast", "hanfang-menu", "hanfang-links",
  "hanfang-settings", "hanfang-tip", "hanfang-move", "hanfang-machine-add", "hanfang-picker",
  "hanfang-worktree", "hanfang-pane", "hanfang-new-menu", "hanfang-workspace-status", "herdr-nvim-header", "file-explorer", "git-panel",
  "branch-pr", "branch-issue", "file-editor", "git-diff", "editor-links", "herdr-nvim", "better-icons",
];
const of = (kind) => MODS.filter((m) => m.kind === kind).map((m) => m.name).sort();

// —— 名单、分类、依赖 ——
test("名单正好是汉坊的 26 个 mod,没有重名", () => {
  assert.deepEqual([...MODS.map((m) => m.name)].sort(), [...NAMES].sort());
  assert.equal(new Set(MODS.map((m) => m.name)).size, 26);
});

test("每个 mod 都有中文名和一句中文说明,分类是三种之一", () => {
  for (const m of MODS) {
    assert.match(m.title, /[\u4e00-\u9fff]/, m.name);
    assert.match(m.desc, /[\u4e00-\u9fff]/, m.name);
    assert.ok(KINDS.some((k) => k.id === m.kind), m.name);
    if (m.kind === "block") assert.ok(m.blocks || m.panel, `${m.name} 要写明它在布局里的块`);
    else assert.equal(m.blocks, undefined, m.name);
  }
});

test("分类:界面里的块 8 个,被依赖的 9 个,可以停用 9 个", () => {
  assert.deepEqual(of("block"), ["branch-issue", "branch-pr", "file-explorer", "git-panel", "hanfang-sidebar", "hanfang-tabs", "hanfang-workspace-chrome", "hanfang-workspace-status"]);
  // 按代码核对后从任务说明的分类里改了四处:
  // hanfang-move 被 hanfang-menu 的「移动标签页」菜单项打开;hanfang-pane 的图标被 herdr-nvim-header 读取;
  // herdr-nvim-header 没有被别的 mod 按名字打开,布局里写明它不在时窗格标题换回 hanfang-pane;
  // hanfang-new-menu 是标签栏「新建标签页」按钮打开的菜单。
  assert.deepEqual(of("dep"), ["file-editor", "git-diff", "hanfang-move", "hanfang-new-menu", "hanfang-pane", "hanfang-resume", "hanfang-settings", "hanfang-tip", "herdr-nvim"]);
  assert.deepEqual(of("toggle"), ["better-icons", "editor-links", "hanfang-links", "hanfang-machine-add", "hanfang-menu", "hanfang-picker", "hanfang-toast", "hanfang-worktree", "herdr-nvim-header"]);
  assert.deepEqual(MODS.filter((m) => m.unused).map((m) => m.name).sort(), ["better-icons"]);
});

test("依赖表:用到的都在名单里,不依赖自己", () => {
  for (const m of MODS) {
    assert.ok(needs(m.name).every(isKnown), m.name);
    assert.ok(!needs(m.name).includes(m.name), m.name);
  }
  assert.deepEqual(usedBy("herdr-nvim"), ["hanfang-links", "herdr-nvim-header"]);
  assert.deepEqual(usedBy("file-editor"), ["file-explorer", "git-panel", "editor-links"]);
  assert.deepEqual(usedBy("git-diff"), ["file-explorer", "git-panel", "file-editor"]);
  assert.deepEqual(usedBy("hanfang-resume"), ["hanfang-tabs", "hanfang-menu"]);
  assert.deepEqual(usedBy("hanfang-move"), ["hanfang-menu"]);
  assert.deepEqual(usedBy("better-icons"), []);
  assert.deepEqual(usedBy("hanfang-pane"), ["herdr-nvim-header"]);
  assert.deepEqual(usedBy("hanfang-new-menu"), ["hanfang-tabs"]);
  assert.deepEqual(usedBy("hanfang-menu"), []);
});

test("来源:每个 mod 恰好属于一个来源,同类里按来源的先后分组,组里保持名单的先后", () => {
  for (const m of MODS) assert.ok(sourceOf(m.name), m.name);
  assert.ok(SOURCES.some((s) => s.id === "zh" && s.title.includes("Herdr 自带")), "中文版的来源标题要写明是 Herdr 自带的");
  assert.ok(KINDS.flatMap((k) => bySource(k.id)).flatMap((g) => g.entries).length === 26, "每一行都出现在某个来源组里");
  for (const kind of KINDS) {
    const groups = bySource(kind.id);
    assert.deepEqual(groups.map((g) => g.source.id), SOURCES.map((s) => s.id).filter((id) => groups.some((g) => g.source.id === id)), kind.id);
    for (const g of groups) {
      // 组里的先后就是名单里的先后;整段合起来不多不少是这一类的行。
      assert.deepEqual(g.entries.map((m) => m.name), MODS.filter((m) => m.kind === kind.id && sourceOf(m.name).id === g.source.id).map((m) => m.name), kind.id);
      assert.ok(g.entries.every((m) => sourceOf(m.name).id === g.source.id), kind.id);
    }
    assert.deepEqual(groups.flatMap((g) => g.entries.map((m) => m.name)).toSorted(), MODS.filter((m) => m.kind === kind.id).map((m) => m.name).toSorted(), kind.id);
    assert.ok(groups.every((g) => g.entries.length > 0), kind.id);
  }
  // 名单带 -zh 的是 Herdr 自带 mod 的中文版(名字以 -zh 结尾、cloned_from 记着原 mod)。
  assert.deepEqual(MODS.filter((m) => /-zh$/.test(m.name)).map((m) => sourceOf(m.name).id), MODS.filter((m) => /-zh$/.test(m.name)).map(() => "zh"));
});

test("每行的英文名就是仓库里的目录名", () => {
  for (const m of MODS) assert.ok(existsSync(new URL(`../../${m.name}/mod.json`, import.meta.url)), m.name);
});

const byName = (name) => MODS.find((m) => m.name === name);

test("被依赖的 mod 都不显示停用开关;可以停用的,没有被正在用的汉坊 mod 打开", () => {
  for (const m of MODS) {
    if (m.kind === "dep") assert.ok(usedBy(m.name).length > 0, m.name);
    if (m.kind === "toggle") assert.deepEqual(usedBy(m.name).filter((u) => byName(u).kind !== "toggle"), [], m.name);
  }
});

test("名单里的块都在 hanfang 布局里", () => {
  const layout = JSON.parse(readFileSync(new URL("../../../layouts/hanfang.json", import.meta.url), "utf8"));
  for (const m of MODS) {
    for (const id of m.blocks ?? []) {
      // 只认带着这个 mod 的那个块:hanfang 布局里外层的栏和里面的块都叫 sidebar,id 不唯一。
      const node = findAll(layout, (n) => n.id === id && n.content?.mod === m.name)[0];
      assert.ok(node, `${m.name}: 布局里没有属于它的块 ${id}`);
    }
    if (m.panel) {
      // 面板的块:标签栏按钮的 props 里也有同名的 id(不是块),只认带着这个 mod 的。
      const node = findAll(layout, (n) => n.id === m.panel && n.content?.mod === m.name)[0];
      assert.ok(node, `${m.name}: 布局里没有面板块 ${m.panel}`);
      assert.equal(findAll(layout, (n) => n.id === m.panel).length, 1, m.panel);
    }
    // 同名的块(外层栏和里面的块)之外,id 在布局里是唯一的。
    for (const id of m.blocks ?? []) {
      const n = findAll(layout, (x) => x.id === id).length;
      assert.ok(n === 1 || (m.name === "hanfang-sidebar" && n === 2), `${m.name}: 块 ${id} 有 ${n} 个`);
    }
  }
  assert.ok(find(layout, PANEL.container));
  assert.equal(find(layout, PANEL.stack).type, "stack");
});

// —— 目录在哪、路径 ——
const HOME = "/Users/x/.config/herdr-app";
test("路径:在 mods/ 和 mods-disabled/ 下,末尾的斜杠去掉", () => {
  assert.deepEqual(paths(HOME, "hanfang-menu"), { on: `${HOME}/mods/hanfang-menu`, off: `${HOME}/mods-disabled/hanfang-menu` });
  assert.equal(paths(HOME + "/", "hanfang-menu").on, `${HOME}/mods/hanfang-menu`);
});

test("名单外的名字一律拒绝", () => {
  for (const bad of ["deck", "agents", "menu", "workspace-chrome", "better-files", "", "../x", "hanfang-menu/", "hanfang-settings/x", "MENU-ZH", "mods-disabled"]) {
    assert.equal(isKnown(bad), false, bad);
    assert.throws(() => paths(HOME, bad), /不在汉坊 mod 的名单里/, bad);
  }
  assert.equal(mod("deck"), null);
  assert.equal(mod("hanfang-menu").kind, "toggle");
});

test("状态判定:看两边在不在", () => {
  assert.equal(dirState({ on: true, off: false }), "enabled");
  assert.equal(dirState({ on: false, off: true }), "disabled");
  assert.equal(dirState({ on: true, off: true }), "both");
  assert.equal(dirState({ on: false, off: false }), "missing");
});

// 假的文件系统:「路径 → 在不在」的表。故障开关:failMove = 第几次 move 报错;
// noopMove = 第几次 move 报成功但什么也没动;dupMove = 第几次 move 复制而不是挪动;loseMove = 第几次 move 两边都没留下。
function fake(start) {
  const have = new Map(Object.entries(start).map(([k, v]) => [k, !!v]));
  const calls = [];
  let n = 0;
  const io = {
    appHome: HOME,
    names: async (d) => {
      calls.push(["names", d]);
      return [...have].filter(([p, v]) => v && p.startsWith(`${d}/`)).map(([p]) => p.slice(d.length + 1));
    },
    mkdir: async (p) => {
      calls.push(["mkdir", p]);
    },
    move: async (from, to) => {
      calls.push(["move", from, to]);
      n += 1;
      if (io.failMove === n) throw new Error("permission denied");
      if (io.noopMove === n) return;
      have.set(to, true);
      if (io.dupMove === n) return;
      have.set(from, false);
      if (io.loseMove === n) have.set(to, false);
    },
  };
  return { io, calls, have };
}
const ON = `${HOME}/mods/`, OFF = `${HOME}/mods-disabled/`;
const both = (name, on, off) => ({ [`${ON}${name}`]: on, [`${OFF}${name}`]: off });
const OK = (name, state, moved) => ({ name, state, moved, error: null });

test("停用:把 mods/ 下的挪到 mods-disabled/,先建好目标目录", async () => {
  const f = fake(both("hanfang-new-menu", true, false));
  const r = await setEnabled("hanfang-new-menu", false, f.io);
  assert.deepEqual(r, OK("hanfang-new-menu", "disabled", true));
  assert.equal(f.have.get(`${OFF}hanfang-new-menu`), true);
  assert.equal(f.have.get(`${ON}hanfang-new-menu`), false);
  assert.deepEqual(f.calls.map((c) => c[0]), ["names", "names", "mkdir", "move", "names", "names"]);
  assert.equal(f.calls[2][1], OFF.slice(0, -1));
});

test("启用:挪回 mods/", async () => {
  const f = fake(both("hanfang-new-menu", false, true));
  assert.deepEqual(await setEnabled("hanfang-new-menu", true, f.io), OK("hanfang-new-menu", "enabled", true));
  assert.equal(f.have.get(`${ON}hanfang-new-menu`), true);
  assert.equal(f.have.get(`${OFF}hanfang-new-menu`), false);
});

test("已经是要的状态时不挪", async () => {
  const a = fake(both("hanfang-menu", true, false));
  assert.deepEqual(await setEnabled("hanfang-menu", true, a.io), OK("hanfang-menu", "enabled", false));
  const b = fake(both("hanfang-menu", false, true));
  assert.deepEqual(await setEnabled("hanfang-menu", false, b.io), OK("hanfang-menu", "disabled", false));
  assert.equal(b.calls.some((c) => c[0] === "move"), false);
});

test("两边都有、或者两边都没有:不动,报出来", async () => {
  const dup = fake(both("hanfang-menu", true, true));
  const a = await setEnabled("hanfang-menu", false, dup.io);
  assert.equal(a.state, "both");
  assert.match(a.error, /都有/);
  assert.equal(dup.calls.some((c) => c[0] === "move"), false);
  assert.equal(dup.have.get(`${ON}hanfang-menu`), true);
  const none = fake(both("hanfang-menu", false, false));
  const b = await setEnabled("hanfang-menu", true, none.io);
  assert.equal(b.state, "missing");
  assert.match(b.error, /找不到/);
});

test("挪动报错:什么都没变", async () => {
  const f = fake(both("hanfang-menu", true, false));
  f.io.failMove = 1;
  const r = await setEnabled("hanfang-menu", false, f.io);
  assert.equal(r.moved, false);
  assert.match(r.error, /没能挪动/);
  assert.equal(f.have.get(`${ON}hanfang-menu`), true);
  assert.equal(f.have.get(`${OFF}hanfang-menu`), false);
});

test("挪动报了成功却没动:说明还在原处", async () => {
  const f = fake(both("hanfang-menu", true, false));
  f.io.noopMove = 1;
  const r = await setEnabled("hanfang-menu", false, f.io);
  assert.equal(r.state, "enabled");
  assert.match(r.error, /还在原来的位置/);
  assert.equal(f.calls.filter((c) => c[0] === "move").length, 1);
});

test("挪动后两边都有(复制而不是挪):不算成功,原处的不动,报出来", async () => {
  const f = fake(both("hanfang-menu", true, false));
  f.io.dupMove = 1;
  const r = await setEnabled("hanfang-menu", false, f.io);
  assert.equal(r.state, "both");
  assert.equal(r.moved, false);
  assert.match(r.error, /没能退回/);
  assert.equal(f.have.get(`${ON}hanfang-menu`), true);
});

test("启用时目标没到位、原来的也没了:报出来,不留下「挪动成功」的假象", async () => {
  const f = fake(both("hanfang-menu", false, true));
  f.io.loseMove = 1;
  const r = await setEnabled("hanfang-menu", true, f.io);
  assert.equal(r.state, "missing");
  assert.equal(r.moved, false);
  assert.match(r.error, /没能退回/);
});

test("读目录时出错:原样抛出,不当作「不存在」", async () => {
  const io = { appHome: HOME, names: async () => { throw new Error("EACCES"); }, mkdir: async () => {}, move: async () => {} };
  await assert.rejects(setEnabled("hanfang-menu", false, io), /EACCES/);
});

test("名单外的名字不能挪", async () => {
  const f = fake({});
  await assert.rejects(setEnabled("deck", false, f.io), /不在汉坊 mod 的名单里/);
  assert.equal(f.calls.length, 0);
});

// —— 布局里的块 ——
const LAYOUT = {
  id: "root",
  type: "row",
  children: [
    { id: "side-col", type: "column", children: [{ id: "brand", type: "block" }, { id: "rail", type: "block", hidden: true }, { id: "sidebar-footer", type: "block" }] },
    { id: "panel", type: "column", hidden: true, children: [{ id: "panel-body", type: "stack", active: "changes", children: [{ id: "files" }, { id: "changes" }] }] },
    { id: "status", type: "block" },
  ],
};
const shown = (name) => shownBlocks(byName(name), LAYOUT);
test("找块:按 id,嵌套多深都找得到", () => {
  assert.equal(find(LAYOUT, "brand").id, "brand");
  assert.equal(find(LAYOUT, "panel-body").active, "changes");
  assert.equal(find(LAYOUT, "nope"), null);
  assert.equal(find(null, "brand"), null);
});

test("块露不露出来:自己没藏、上级也没藏才算露出", () => {
  assert.equal(blockShown(LAYOUT, "brand"), true);
  assert.equal(blockShown(LAYOUT, "rail"), false); // 自己藏着
  assert.equal(blockShown(LAYOUT, "changes"), false); // 上级那一栏藏着
  assert.equal(blockShown(LAYOUT, "status"), true);
  assert.equal(blockShown(LAYOUT, "nope"), null);
});

test("没有这样的块时 blockShown 是 null;props 里同 id 的按钮不算块", () => {
  const tree = { id: "root", children: [{ id: "tabs", props: { buttons: [{ id: "files" }] } }] };
  assert.equal(blockShown(tree, "nope"), null);
  assert.equal(blockShown(tree, "files"), null);
  assert.equal(find(tree, "files"), null);
});

test("hanfang 布局里有两处 id 都叫 sidebar:外层的栏和里面的块。藏了任何一处,块都算藏了", () => {
  const layout = JSON.parse(readFileSync(new URL("../../../layouts/hanfang.json", import.meta.url), "utf8"));
  assert.equal(blockShown(layout, "sidebar"), true);
  const inner = findAll(layout, (n) => n.id === "sidebar" && n.content?.mod === "hanfang-sidebar")[0];
  const outer = findAll(layout, (n) => n.id === "sidebar" && n.type === "column")[0];
  inner.hidden = true;
  assert.equal(blockShown(layout, "sidebar"), false);
  delete inner.hidden;
  outer.hidden = true;
  assert.equal(blockShown(layout, "sidebar"), false);
});

test("hanfang-workspace-chrome 的两个块一起算,藏了一个就是隐藏", () => {
  assert.deepEqual(shown("hanfang-workspace-status"), { known: true, shown: true });
  assert.deepEqual(shown("hanfang-workspace-chrome"), { known: true, shown: true });
  find(LAYOUT, "brand").hidden = true;
  assert.deepEqual(shown("hanfang-workspace-chrome"), { known: true, shown: false });
  delete find(LAYOUT, "brand").hidden;
});

test("当前布局里没有这个块时,known 为假,不给开关", () => {
  assert.deepEqual(shownBlocks(byName("hanfang-tabs"), LAYOUT), { known: false, shown: false });
  assert.deepEqual(shownBlocks(byName("hanfang-menu"), { id: "root" }), { known: true, shown: true }); // 没有块的 mod 不受影响
  assert.deepEqual(shownBlocks(byName("hanfang-tabs"), null), { known: false, shown: false });
});

test("四个面板共用外面那一栏:栏露出来并且选中的是它,才算显示", () => {
  assert.equal(panelShowing(LAYOUT, "changes"), false);
  delete find(LAYOUT, PANEL.container).hidden;
  assert.equal(panelShowing(LAYOUT, "changes"), true);
  assert.equal(panelShowing(LAYOUT, "files"), false);
  assert.equal(panelShowing({}, "files"), null);
});

test("面板的显示和隐藏走标签栏用的同两条命令", () => {
  assert.deepEqual(panelCommands(true, "files"), [
    { name: "layout.select", args: { stack: "panel-body", child: "files" } },
    { name: "layout.show", args: { id: "panel" } },
  ]);
  assert.deepEqual(panelCommands(false, "files"), [{ name: "layout.hide", args: { id: "panel" } }]);
});

const listIo = (mods, disabled) => {
  const dirs = { [HOME + "/mods"]: mods, [HOME + "/mods-disabled"]: disabled };
  const seen = [];
  return { io: { appHome: HOME + "/", names: async (d) => (seen.push(d), dirs[d] ?? []) }, seen };
};

test("movedSince:只算窗口开着时从一边挪到另一边的;挪回去的不算,两边都有或都没有的不算", () => {
  const s = (menu, picker, worktree, move) => ({ ...Object.fromEntries(MODS.map((m) => [m.name, "enabled"])), "hanfang-menu": menu, "hanfang-picker": picker, "hanfang-worktree": worktree, "hanfang-move": move });
  assert.deepEqual(movedSince(s("enabled", "enabled", "enabled", "enabled"), s("disabled", "enabled", "enabled", "enabled")), ["hanfang-menu"]);
  assert.deepEqual(movedSince(s("enabled", "enabled", "enabled", "both"), s("disabled", "enabled", "enabled", "missing")), ["hanfang-menu"]);
  assert.deepEqual(movedSince(s("enabled", "enabled", "enabled", "enabled"), s("enabled", "enabled", "enabled", "enabled")), []);
  assert.deepEqual(movedSince(s("disabled", "enabled", "enabled", "enabled"), s("enabled", "enabled", "enabled", "enabled")), ["hanfang-menu"]);
  assert.deepEqual(movedSince(null, { x: 1 }), []);
});

test("readState:各列一次 mods/ 和 mods-disabled/ 就知道每个 mod 在哪;不是名单里的名字不看", async () => {

  const { io, seen } = listIo(["hanfang-menu", "hanfang-new-menu", "deck", "herdr-nvim"], ["hanfang-picker", "agents"]);
  const s = await readState(io);
  assert.equal(Object.keys(s).length, MODS.length);
  assert.deepEqual([...new Set(Object.values(s))].sort(), ["disabled", "enabled", "missing"]);
  assert.equal(s["hanfang-picker"], "disabled");
  assert.equal(s["hanfang-menu"], "enabled");
  assert.equal(s["herdr-nvim"], "enabled");
  assert.equal(s["hanfang-toast"], "missing");
  assert.equal(s.deck, undefined);
  assert.equal(s.agents, undefined);
  assert.deepEqual(seen.slice().sort(), [HOME + "/mods", HOME + "/mods-disabled"]);
  // 两边都有
  const bothS = await readState(listIo(["hanfang-menu"], ["hanfang-menu"]).io);
  assert.equal(bothS["hanfang-menu"], "both");
});

test("readState:mods-disabled/ 还没建时当它是空的;列目录出错时照常抛出", async () => {
  const s = await readState(listIo(["hanfang-menu"], undefined).io);
  assert.equal(s["hanfang-menu"], "enabled");
  assert.equal(s["hanfang-worktree"], "missing");
  await assert.rejects(readState({ appHome: HOME, names: async (d) => (d.endsWith("mods") ? [] : Promise.reject(new Error("EACCES"))) }), /EACCES/);
});
