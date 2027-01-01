import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import {
  MODS, GROUPS, byGroup, groupOf, searchMods, readVersion, PANEL, mod, needs, usedBy, paths, isKnown, dirState, readState, setEnabled, movedSince,
  find, findAll, blockShown, shownBlocks, panelShowing, panelCommands,
  featuresOf, settingsPage, SETTINGS_PAGE, editsOf, HANFANG_EDITS, sources, splitRepo, sourceHint, searchBoth, loadGroup, saveGroup, GROUP_KEY,
} from "../mods.js";
import { PAGES } from "../layout.js";
import { UPSTREAMS } from "../upstreams.js";

const NAMES = [
  "hf-workspace-chrome", "hf-sidebar", "hf-tabs", "hf-resume", "hf-toast", "hf-menu",
  "hf-settings", "hf-tip", "hf-move", "hf-machine-add", "hf-picker",
  "hf-worktree", "hf-pane", "hf-new-menu", "hf-workspace-status", "file-explorer", "git-panel",
  "branch-pr", "branch-issue", "file-editor", "git-diff", "editor-links", "better-icons",
];
const of = (kind) => MODS.filter((m) => m.kind === kind).map((m) => m.name).sort();
const MODS_DIR = new URL("../../", import.meta.url);
const byName = (name) => MODS.find((m) => m.name === name);

// —— 名单、分组、依赖、搜索、版本 ——

test("名单正好是汉坊的 23 个 mod,没有重名", () => {
  assert.deepEqual([...MODS.map((m) => m.name)].sort(), [...NAMES].sort());
  assert.equal(new Set(MODS.map((m) => m.name)).size, 23);
  // herdr-nvim、herdr-nvim-header 和 hf-links 已于 2027-01-01 从汉坊删掉,不要再列进来。
  for (const gone of ["herdr-nvim", "herdr-nvim-header", "hf-links"]) for (const table of [MODS, UPSTREAMS]) assert.ok(!JSON.stringify(table).includes(gone), `${gone} 还在名单或上游记录里`);
});

test("每个 mod 都有中文名和一句中文说明,分类是三种之一", () => {
  for (const m of MODS) {
    assert.match(m.title, /[\u4e00-\u9fff]/, m.name);
    assert.match(m.desc, /[\u4e00-\u9fff]/, m.name);
    assert.ok(["block", "dep", "toggle"].includes(m.kind), m.name);
    if (m.kind === "block") assert.ok(m.blocks || m.panel, `${m.name} 要写明它在布局里的块`);
    else assert.equal(m.blocks, undefined, m.name);
  }
});

test("分组:按目录名分成「汉坊 mod」15 个(hf- 开头)和「社区 mod」8 个,每个 mod 只在一组里,组里保持名单的先后", () => {
  assert.deepEqual(GROUPS.map((g) => g.id), ["hanfang", "community"]);
  assert.deepEqual(GROUPS.map((g) => g.title), ["汉坊 mod", "社区 mod"]);
  const groups = byGroup();
  assert.deepEqual(groups.map((g) => g.entries.length), [15, 8]);
  for (const g of groups) assert.ok(g.entries.every((m) => groupOf(m.name) === g.id), g.id);
  assert.deepEqual(groups.map((g) => g.entries.map((m) => m.name)).flat().toSorted(), [...NAMES].sort());
  assert.deepEqual(groups[0].entries.map((m) => m.name), MODS.filter((m) => m.name.startsWith("hf-")).map((m) => m.name));
  assert.deepEqual(groups[1].entries.map((m) => m.name), MODS.filter((m) => !m.name.startsWith("hf-")).map((m) => m.name));
  // 目录以 hf- 开头的就算汉坊 mod,哪怕它是从社区的 mod 改写来的。
  for (const name of ["hf-tabs", "hf-toast"]) assert.equal(groupOf(name), "hanfang", name);
  assert.equal(groupOf("editor-links"), "community");
});

test("分类:界面里的块 8 个,被用到的 12 个,可以停用 4 个", () => {
  assert.deepEqual(of("block"), ["branch-issue", "branch-pr", "file-explorer", "git-panel", "hf-sidebar", "hf-tabs", "hf-workspace-chrome", "hf-workspace-status"]);
  // 被别的汉坊 mod 打开或用到的不能停用。按代码核对后,比最初的任务说明多出四个:
  // 右键菜单(hf-menu)被侧栏、标签栏打开;hf-worktree 被 hf-menu、hf-new-menu 打开;
  // hf-machine-add、hf-picker 被侧栏的按钮栏打开。
  // hf-pane(hf-) 不被别的 mod 引用,但当前布局里每个窗格的标题栏都是它画的,所以同样不能停用。
  assert.deepEqual(of("dep"), [
    "file-editor", "git-diff", "hf-machine-add", "hf-menu", "hf-move", "hf-new-menu", "hf-pane", "hf-picker", "hf-resume", "hf-settings", "hf-tip", "hf-worktree",
  ]);
  assert.deepEqual(of("toggle"), ["better-icons", "editor-links", "hf-toast"]);
  assert.deepEqual(MODS.filter((m) => m.unused).map((m) => m.name).sort(), ["better-icons"]);
});

test("依赖表:用到的都在名单里,不依赖自己,两个方向都对得上", () => {
  for (const m of MODS) {
    assert.ok(needs(m.name).every(isKnown), m.name);
    assert.ok(!needs(m.name).includes(m.name), m.name);
  }
  assert.deepEqual(usedBy("file-editor"), ["file-explorer", "git-panel", "git-diff", "editor-links"]);
  assert.deepEqual(usedBy("git-diff"), ["file-explorer", "git-panel", "file-editor"]);
  assert.deepEqual(usedBy("hf-resume"), ["hf-tabs", "hf-menu"]);
  assert.deepEqual(usedBy("hf-move"), ["hf-menu"]);
  assert.deepEqual(usedBy("better-icons"), []);
  // 没有别的 mod 依赖 hf-pane:它由布局直接用到(窗格标题栏)。
  assert.deepEqual(usedBy("hf-pane"), []);
  assert.deepEqual(usedBy("hf-new-menu"), ["hf-tabs"]);
  // 2027-01-01 对照代码补上的引用。
  assert.deepEqual(usedBy("hf-menu"), ["hf-sidebar", "hf-tabs"]);
  assert.deepEqual(usedBy("hf-worktree"), ["hf-menu", "hf-new-menu"]);
  assert.deepEqual(usedBy("hf-machine-add"), ["hf-workspace-chrome"]);
  assert.deepEqual(usedBy("hf-picker"), ["hf-workspace-chrome"]);
  assert.deepEqual(usedBy("file-explorer"), ["file-editor"]);
  assert.deepEqual(usedBy("git-panel"), ["git-diff"]);
  // 只是读对方目录里的图标不算依赖。
  for (const iconOnly of ["hf-workspace-chrome", "hf-pane", "hf-sidebar"]) {
    assert.ok(!needs("hf-tip").includes(iconOnly), `hf-tip 不依赖 ${iconOnly}`);
    assert.ok(!needs("hf-workspace-status").includes("hf-workspace-chrome"), "hf-workspace-status 只读了图标");
  }
  // 每一行两个方向的名字都出自名单。
  for (const m of MODS) for (const n of [...needs(m.name), ...usedBy(m.name)]) assert.ok(mod(n), `${m.name} → ${n}`);
});

test("搜索:目录名、中文名、功能、依赖里出现的名字都能搜到,几个词都要对上", () => {
  assert.deepEqual(searchMods(""), MODS.map((m) => m.name));
  assert.deepEqual(searchMods("   "), MODS.map((m) => m.name));
  // 按中文名搜。
  for (const name of ["file-explorer", "git-panel", "branch-pr"]) assert.ok(searchMods("面板").includes(name), name);
  assert.ok(!searchMods("面板").includes("hf-toast"));
  // 说明里没有这个词,但依赖里有:hf-resume 被 hf-tabs 用到,hf-menu 被 hf-tabs 打开。
  for (const name of ["hf-tabs", "hf-resume", "hf-new-menu", "hf-menu"]) assert.ok(searchMods("hf-tabs").includes(name), name);
  assert.ok(!searchMods("hf-tabs").includes("hf-toast"));
  assert.ok(!searchMods("hf-tabs").includes("hf-pane"));
  // 反过来:hf-used 标签栏用到的新建菜单。
  assert.ok(searchMods("hf-new-menu").includes("hf-tabs"), "用到它的那一行也搜得到");
  // 几个词都要对上(空格、逗号、顿号分开都一样)。
  assert.deepEqual(searchMods("菜单 hf-"), searchMods("菜单、hf-"));
  assert.ok(searchMods("菜单 hf-").includes("hf-menu"));
  assert.ok(!searchMods("菜单 hf-").includes("git-panel"));
  assert.deepEqual(searchMods("没有这样的词"), []);
});

test("版本:各 mod 的 mod.json 顶上的 version 要是「主版本.次版本.修订号」,别的都当没有", () => {
  assert.equal(readVersion('{"version": "1.0.0"}'), "1.0.0");
  assert.equal(readVersion({ version: "3.3.0" }), "3.3.0");
  for (const bad of ['{"version": "1.0"}', '{"version": "v1.0.0"}', '{"version": "1.0.0-beta"}', '{"version": 1}', "{", '{"title": "x"}', null, undefined]) {
    assert.equal(readVersion(bad), null, String(bad));
  }
});

test("每个 hf- mod 的 mod.json 都有 version,格式是「主版本.次版本.修订号」", () => {
  const dirs = readdirSync(MODS_DIR, { withFileTypes: true }).filter((d) => d.isDirectory() && d.name.startsWith("hf-")).map((d) => d.name).sort();
  // 汉坊 mod 的目录正好是名单里 hf- 开头的那些。
  assert.deepEqual(dirs, byGroup()[0].entries.map((m) => m.name).sort());
  for (const name of dirs) {
    const path = new URL(`../../${name}/mod.json`, import.meta.url);
    assert.ok(existsSync(path), `${name} 没有 mod.json`);
    const version = JSON.parse(readFileSync(path, "utf8"))?.version;
    assert.match(String(version), /^\d+\.\d+\.\d+$/, `${name} 的 version 要写成「主版本.次版本.修订号」`);
    assert.equal(readVersion(readFileSync(path, "utf8")), version, name);
  }
});

test("每行的英文名就是仓库里的目录名", () => {
  for (const m of MODS) assert.ok(existsSync(new URL(`../../${m.name}/mod.json`, import.meta.url)), m.name);
});

// 被别的 mod 打开或用到的不能停用;可以停用的,没有被别的 mod 打开。
// hf-pane 是例外:没有别的 mod 用到它,但 hanfang 布局的窗格标题栏由它画(见下面「名单里的块都在 hanfang 布局里」)。
test("被依赖的 mod 都不给停用开关;可以停用的,没有被用到的", () => {
  for (const m of MODS) {
    if (m.kind === "dep") assert.ok(usedBy(m.name).length > 0 || m.name === "hf-pane", m.name);
    if (m.kind === "toggle") assert.deepEqual(usedBy(m.name), [], m.name);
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
      assert.ok(n === 1 || (m.name === "hf-sidebar" && n === 2), `${m.name}: 块 ${id} 有 ${n} 个`);
    }
  }
  assert.ok(find(layout, PANEL.container));
  assert.equal(find(layout, PANEL.stack).type, "stack");
  // 窗格标题栏由 hf-pane 画;herdr-nvim、herdr-nvim-header 和 hf-links 已于 2027-01-01 删掉,布局里不再引用它们。
  assert.equal(find(layout, "main").content.pane.header.content.mod, "hf-pane");
  assert.equal(layout.link_handlers.join(","), "editor-links", "⌘ 点击终端里的路径只由 editor-links 接");
  assert.doesNotMatch(JSON.stringify(layout), /nvim|hf-links/);
});

// —— 目录在哪、路径 ——
const HOME = "/Users/x/.config/herdr-app";
test("路径:在 mods/ 和 mods-disabled/ 下,末尾的斜杠去掉", () => {
  assert.deepEqual(paths(HOME, "hf-menu"), { on: `${HOME}/mods/hf-menu`, off: `${HOME}/mods-disabled/hf-menu` });
  assert.equal(paths(HOME + "/", "hf-menu").on, `${HOME}/mods/hf-menu`);
});

test("名单外的名字一律拒绝", () => {
  for (const bad of ["deck", "agents", "menu", "workspace-chrome", "better-files", "", "../x", "hf-menu/", "hf-settings/x", "MENU-ZH", "mods-disabled"]) {
    assert.equal(isKnown(bad), false, bad);
    assert.throws(() => paths(HOME, bad), /不在汉坊 mod 的名单里/, bad);
  }
  assert.equal(mod("deck"), null);
  assert.equal(mod("hf-toast").kind, "toggle");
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
  const f = fake(both("hf-new-menu", true, false));
  const r = await setEnabled("hf-new-menu", false, f.io);
  assert.deepEqual(r, OK("hf-new-menu", "disabled", true));
  assert.equal(f.have.get(`${OFF}hf-new-menu`), true);
  assert.equal(f.have.get(`${ON}hf-new-menu`), false);
  assert.deepEqual(f.calls.map((c) => c[0]), ["names", "names", "mkdir", "move", "names", "names"]);
  assert.equal(f.calls[2][1], OFF.slice(0, -1));
});

test("启用:挪回 mods/", async () => {
  const f = fake(both("hf-new-menu", false, true));
  assert.deepEqual(await setEnabled("hf-new-menu", true, f.io), OK("hf-new-menu", "enabled", true));
  assert.equal(f.have.get(`${ON}hf-new-menu`), true);
  assert.equal(f.have.get(`${OFF}hf-new-menu`), false);
});

test("已经是要的状态时不挪", async () => {
  const a = fake(both("hf-menu", true, false));
  assert.deepEqual(await setEnabled("hf-menu", true, a.io), OK("hf-menu", "enabled", false));
  const b = fake(both("hf-menu", false, true));
  assert.deepEqual(await setEnabled("hf-menu", false, b.io), OK("hf-menu", "disabled", false));
  assert.equal(b.calls.some((c) => c[0] === "move"), false);
});

test("两边都有、或者两边都没有:不动,报出来", async () => {
  const dup = fake(both("hf-menu", true, true));
  const a = await setEnabled("hf-menu", false, dup.io);
  assert.equal(a.state, "both");
  assert.match(a.error, /都有/);
  assert.equal(dup.calls.some((c) => c[0] === "move"), false);
  assert.equal(dup.have.get(`${ON}hf-menu`), true);
  const none = fake(both("hf-menu", false, false));
  const b = await setEnabled("hf-menu", true, none.io);
  assert.equal(b.state, "missing");
  assert.match(b.error, /找不到/);
});

test("挪动报错:什么都没变", async () => {
  const f = fake(both("hf-menu", true, false));
  f.io.failMove = 1;
  const r = await setEnabled("hf-menu", false, f.io);
  assert.equal(r.moved, false);
  assert.match(r.error, /没能挪动/);
  assert.equal(f.have.get(`${ON}hf-menu`), true);
  assert.equal(f.have.get(`${OFF}hf-menu`), false);
});

test("挪动报了成功却没动:说明还在原处", async () => {
  const f = fake(both("hf-menu", true, false));
  f.io.noopMove = 1;
  const r = await setEnabled("hf-menu", false, f.io);
  assert.equal(r.state, "enabled");
  assert.match(r.error, /还在原来的位置/);
  assert.equal(f.calls.filter((c) => c[0] === "move").length, 1);
});

test("挪动后两边都有(复制而不是挪):不算成功,原处的不动,报出来", async () => {
  const f = fake(both("hf-menu", true, false));
  f.io.dupMove = 1;
  const r = await setEnabled("hf-menu", false, f.io);
  assert.equal(r.state, "both");
  assert.equal(r.moved, false);
  assert.match(r.error, /没能退回/);
  assert.equal(f.have.get(`${ON}hf-menu`), true);
});

test("启用时目标没到位、原来的也没了:报出来,不留下「挪动成功」的假象", async () => {
  const f = fake(both("hf-menu", false, true));
  f.io.loseMove = 1;
  const r = await setEnabled("hf-menu", true, f.io);
  assert.equal(r.state, "missing");
  assert.equal(r.moved, false);
  assert.match(r.error, /没能退回/);
});

test("读目录时出错:原样抛出,不当作「不存在」", async () => {
  const io = { appHome: HOME, names: async () => { throw new Error("EACCES"); }, mkdir: async () => {}, move: async () => {} };
  await assert.rejects(setEnabled("hf-menu", false, io), /EACCES/);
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
  const inner = findAll(layout, (n) => n.id === "sidebar" && n.content?.mod === "hf-sidebar")[0];
  const outer = findAll(layout, (n) => n.id === "sidebar" && n.type === "column")[0];
  inner.hidden = true;
  assert.equal(blockShown(layout, "sidebar"), false);
  delete inner.hidden;
  outer.hidden = true;
  assert.equal(blockShown(layout, "sidebar"), false);
});

test("hf-workspace-chrome 的两个块一起算,藏了一个就是隐藏", () => {
  assert.deepEqual(shown("hf-workspace-status"), { known: true, shown: true });
  assert.deepEqual(shown("hf-workspace-chrome"), { known: true, shown: true });
  find(LAYOUT, "brand").hidden = true;
  assert.deepEqual(shown("hf-workspace-chrome"), { known: true, shown: false });
  delete find(LAYOUT, "brand").hidden;
});

test("当前布局里没有这个块时,known 为假,不给开关", () => {
  assert.deepEqual(shownBlocks(byName("hf-tabs"), LAYOUT), { known: false, shown: false });
  assert.deepEqual(shownBlocks(byName("hf-menu"), { id: "root" }), { known: true, shown: true }); // 没有块的 mod 不受影响
  assert.deepEqual(shownBlocks(byName("hf-tabs"), null), { known: false, shown: false });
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
  const s = (menu, picker, worktree, move) => ({ ...Object.fromEntries(MODS.map((m) => [m.name, "enabled"])), "hf-menu": menu, "hf-picker": picker, "hf-worktree": worktree, "hf-move": move });
  assert.deepEqual(movedSince(s("enabled", "enabled", "enabled", "enabled"), s("disabled", "enabled", "enabled", "enabled")), ["hf-menu"]);
  assert.deepEqual(movedSince(s("enabled", "enabled", "enabled", "both"), s("disabled", "enabled", "enabled", "missing")), ["hf-menu"]);
  assert.deepEqual(movedSince(s("enabled", "enabled", "enabled", "enabled"), s("enabled", "enabled", "enabled", "enabled")), []);
  assert.deepEqual(movedSince(s("disabled", "enabled", "enabled", "enabled"), s("enabled", "enabled", "enabled", "enabled")), ["hf-menu"]);
  assert.deepEqual(movedSince(null, { x: 1 }), []);
});

test("readState:各列一次 mods/ 和 mods-disabled/ 就知道每个 mod 在哪;不是名单里的名字不看", async () => {

  const { io, seen } = listIo(["hf-menu", "hf-new-menu", "deck", "git-diff"], ["hf-picker", "agents"]);
  const s = await readState(io);
  assert.equal(Object.keys(s).length, MODS.length);
  assert.deepEqual([...new Set(Object.values(s))].sort(), ["disabled", "enabled", "missing"]);
  assert.equal(s["hf-picker"], "disabled");
  assert.equal(s["hf-menu"], "enabled");
  assert.equal(s["git-diff"], "enabled");
  assert.equal(s["hf-toast"], "missing");
  assert.equal(s.deck, undefined);
  assert.equal(s.agents, undefined);
  assert.deepEqual(seen.slice().sort(), [HOME + "/mods", HOME + "/mods-disabled"]);
  // 两边都有
  const bothS = await readState(listIo(["hf-menu"], ["hf-menu"]).io);
  assert.equal(bothS["hf-menu"], "both");
});

test("readState:mods-disabled/ 还没建时当它是空的;列目录出错时照常抛出", async () => {
  const s = await readState(listIo(["hf-menu"], undefined).io);
  assert.equal(s["hf-menu"], "enabled");
  assert.equal(s["hf-worktree"], "missing");
  await assert.rejects(readState({ appHome: HOME, names: async (d) => (d.endsWith("mods") ? [] : Promise.reject(new Error("EACCES"))) }), /EACCES/);
});

// —— 功能说明、配置按钮、汉坊改动、来源分组、两组切换 ——

test("功能说明:名单里的每个 mod 都有,都是 2 到 5 个顿号分开的名词短语", () => {
  for (const m of MODS) {
    const parts = featuresOf(m.name).split("、");
    assert.ok(parts.length >= 2 && parts.length <= 5, `${m.name} 有 ${parts.length} 个短语`);
    for (const s of parts) assert.ok(s.trim() === s && !/[。;.?!]/.test(s), `${m.name}:${s}`);
  }
  assert.equal(featuresOf("没有这个 mod"), "");
});

test("「配置」只给用到配置页设置的三个 mod,各自对到那一页", () => {
  assert.deepEqual(Object.keys(SETTINGS_PAGE).toSorted(), ["hf-resume", "hf-sidebar", "hf-tabs"]);
  assert.deepEqual(SETTINGS_PAGE, { "hf-sidebar": "side", "hf-tabs": "tabs", "hf-resume": "resume" });
  for (const page of Object.values(SETTINGS_PAGE)) assert.ok(PAGES.some((p) => p.id === page), page);
  // 画悬停清单但不读设置的 hf-tip、配置页自己、社区 mod 都没有。
  for (const name of ["hf-tip", "hf-settings", "hf-pane", "git-panel", "branch-pr"]) assert.equal(settingsPage(name), "");
});

test("汉坊改动:只记社区 mod,每一项是「类别 + 具体内容」;没改过的没有", () => {
  const changed = ["file-explorer", "file-editor", "branch-pr", "branch-issue"];
  assert.deepEqual(Object.keys(HANFANG_EDITS).toSorted(), changed.toSorted());
  for (const [name, edits] of Object.entries(HANFANG_EDITS)) {
    assert.ok(groupOf(name) === "community" && UPSTREAMS[name], name);
    assert.ok(edits.length > 0, name);
    for (const [kind, what] of edits) {
      assert.match(kind, /^(汉化|新增|优化|解决|适配)$/);
      assert.ok(what.length > 4 && !/本地改动|本地改过/.test(`${kind}${what}`), `${name}:${what}`);
    }
  }
  // 和上游一样的四个没有这一行。
  for (const name of ["editor-links", "git-panel", "git-diff", "better-icons"]) assert.deepEqual(editsOf(name), []);
});

test("来源分组:按 owner/仓库 归并成两组,项目名称、作者、地址和每组的话都对得上记录", () => {
  const groups = sources();
  assert.deepEqual(groups.map((g) => g.repo), ["stefanoginella/herdr-powertools", "munza/herdr-mods"]);
  assert.deepEqual(
    groups.map((g) => [g.project, g.owner, g.url, g.kind]),
    [
      ["herdr-powertools", "stefanoginella", "https://github.com/stefanoginella/herdr-powertools", "commit"],
      ["herdr-mods", "munza", "https://github.com/munza/herdr-mods", "version"],
    ],
  );
  assert.deepEqual(
    groups.map((g) => g.entries.map((m) => m.name)),
    [
      ["file-explorer", "git-panel", "file-editor", "git-diff", "editor-links"],
      ["branch-pr", "branch-issue", "better-icons"],
    ],
  );
  // 八个社区 mod 都在某一组里。
  assert.equal(groups.flatMap((g) => g.entries).length, byGroup()[1].entries.length);
  // 同一个仓库记成两个地址也归成一组;记录里没有的归到一组,不给地址。
  const mixed = sources({ "file-explorer": { repo: "a/b" }, "git-panel": { repo: "a/b", kind: "version" }, "branch-pr": { repo: "a/b" } });
  assert.deepEqual(mixed.map((g) => [g.project, g.owner, g.url, g.entries.length]), [["b", "a", "https://github.com/a/b", 3], ["来源未记录", "", "", 5]]);
  assert.deepEqual(splitRepo("https://github.com/a/b"), null);
  assert.deepEqual(splitRepo("a/b/c"), null);
});

test("每个来源的一句话:照上游怎么记版本;搜索还能按项目名称、仓库地址和汉坊改动找", () => {
  assert.equal(sourceHint("version"), "上游有版本号");
  assert.match(sourceHint("release"), /标签/);
  assert.match(sourceHint("commit"), /提交号和日期/);
  for (const name of ["file-explorer", "git-panel", "file-editor", "git-diff", "editor-links"]) assert.ok(searchMods("herdr-powertools").includes(name), name);
  assert.ok(!searchMods("herdr-powertools").includes("branch-pr"));
  assert.ok(searchMods("github.com/stefanoginella").includes("git-panel"));
  assert.ok(searchMods("stefanoginella").includes("editor-links"));
  // 功能里的词。
  assert.ok(searchMods("工作树检出").includes("branch-pr"));
  assert.ok(searchMods("审阅备注").includes("git-diff"));
  // 汉坊改动的类别和内容。
  assert.deepEqual(searchMods("PR 的文件列表"), ["branch-pr"]);
  assert.ok(searchMods("汉化").includes("file-editor") && !searchMods("汉化").includes("git-panel"));
  // 几个词都要对上:项目名称在两组里都不同的那个。
  assert.ok(searchMods("herdr-mods 面板").includes("branch-pr"));
  assert.ok(!searchMods("herdr-mods 面板").includes("better-icons"));
});

test("两个组:搜索时两组各自给出对得上的目录名;上次停在哪个组记在单独的一个键里", () => {
  assert.deepEqual(GROUPS.map((g) => g.id), ["hanfang", "community"]);
  const found = searchBoth("file-editor");
  // editor-links 依赖 file-editor,file-explorer 和 git-panel 反过来被 file-editor 依赖。
  assert.deepEqual(found, { hanfang: [], community: ["file-explorer", "git-panel", "file-editor", "git-diff", "editor-links"] });
  // 两组加起来就是 searchMods 的结果,组里保持名单里的先后。
  for (const q of ["", "菜单", "file-editor", "没有这样的词"]) {
    const both = searchBoth(q);
    assert.deepEqual([...both.hanfang, ...both.community].toSorted(), searchMods(q).toSorted(), q);
    for (const g of byGroup()) assert.deepEqual(both[g.id], g.entries.map((m) => m.name).filter((n) => searchMods(q).includes(n)), g.id);
  }
  assert.deepEqual(searchBoth("Linear"), { hanfang: [], community: ["branch-issue"] });
  assert.deepEqual(searchBoth("右键菜单").community, []);

  assert.notEqual(GROUP_KEY, "hanfang.settings");
  const store = {};
  // setShared 故意不返回值:saveGroup 不能靠它的返回值,要把写进去的组还回去。
  const io = { shared: (k) => store[k], setShared: (k, v) => { store[k] = v; } };
  assert.equal(loadGroup(io), "hanfang", "还没存过");
  assert.equal(saveGroup(io, "community"), "community");
  assert.equal(loadGroup(io), "community");
  assert.equal(store[GROUP_KEY], "community");
  // 存坏了、存了别的名字,都回到第一组。
  for (const bad of ["both", "", null, undefined, "Herdr"]) {
    store[GROUP_KEY] = bad;
    assert.equal(loadGroup(io), "hanfang", String(bad));
  }
  store[GROUP_KEY] = "hanfang";
  assert.equal(loadGroup(io), GROUPS[0].id);
});
