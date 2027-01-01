// 汉坊·配置页的「汉坊 mod」一页用到的纯逻辑(不 import herdr):名单、分类、依赖、状态判定、路径计算、挪动。
// 页面在 main.js 的 modsPage,文件操作通过参数传进来(setEnabled 的 io),这里好测。
//
// 名单里只有汉坊自己的 26 个 mod。Deck、Agent Chat、Herdr 自带的和来源不明的目录不列,也不允许操作。
// 「启用还是停用」只看目录在哪:在 <配置目录>/mods/<名> 是启用,在 <配置目录>/mods-disabled/<名> 是停用,
// 另外不存记录。

export const MODS_DIR = "mods";
export const DISABLED_DIR = "mods-disabled";

// 谁用谁(左边用右边)。逐个读代码核对过(2027-01-01),行尾是依据。
const DEPENDS = {
  "hanfang-sidebar": ["hanfang-tip"], // views/rail.js 打开悬停清单
  "hanfang-tabs": ["hanfang-resume", "hanfang-new-menu"], // views/pane-icons.js 右键「恢复会话」;views/tab-bar.js 的「新建标签页」按钮
  "hanfang-menu": ["hanfang-resume", "hanfang-move"], // main.js 的「恢复会话」「移动标签页」两项
  "hanfang-workspace-chrome": ["hanfang-settings"], // 页脚的「汉坊」按钮
  "file-explorer": ["file-editor", "git-diff"],
  "git-panel": ["file-editor", "git-diff"],
  "file-editor": ["git-diff"],
  "editor-links": ["file-editor"],
  "hanfang-links": ["herdr-nvim"], // 打不开时交回系统
  "herdr-nvim-header": ["herdr-nvim", "hanfang-pane"], // 读 herdr-nvim 的状态;图标取自 mods/hanfang-pane
};

// 面板在布局里的位置:外层的 container 决定显不显示,里面的 stack 决定显示哪一个。
// 和标签栏(hanfang-tabs 的 rememberPanels)是同一份布局状态,没有另存。
export const PANEL = { container: "panel", stack: "panel-body" };

// 名单。kind:
//   block  界面里的块,只能隐藏(layout.hide / layout.show),隐藏了也还在运行
//   dep    被别的汉坊 mod 打开,不能停用
//   toggle 可以停用(把目录挪到 mods-disabled)
// unused:当前布局没有用到它,状态里写「当前布局未使用」。
const MOD = (name, title, desc, extra = {}) => ({
  name,
  title,
  desc,
  kind: "toggle",
  ...extra,
});

export const MODS = [
  MOD("hanfang-sidebar", "汉坊侧栏", "窗口左边:每个空间一块,名下的终端画成一排图标,下面是 Agents 列表。", {
    kind: "block",
    blocks: ["sidebar"],
    note: "隐藏时左边的整栏一起收起,品牌栏和按钮栏也跟着看不见;重新打开时整栏一起回来。",
  }),
  MOD("hanfang-tabs", "汉坊标签栏", "窗口上方:每个标签页一行,每个窗格一个图标,右边是「文件」「变更」等面板按钮。", { kind: "block", blocks: ["tabs"] }),
  MOD("hanfang-workspace-chrome", "侧栏的品牌栏和按钮栏", "侧栏最上面的品牌栏,和最下面的「设置」「汉坊」「添加机器」按钮栏,两个一起显示或隐藏。", {
    kind: "block",
    blocks: ["brand", "sidebar-footer"],
    note: "隐藏后左下角的「汉坊」入口也一起隐藏;要再打开这个窗口,在命令面板里搜「汉坊设置」。",
  }),
  MOD("hanfang-workspace-status", "窗口底栏", "窗口最下面的一行:当前空间、agent 数、缩放和提示文字。", { kind: "block", blocks: ["status"] }),
  MOD("file-explorer", "文件面板", "焦点终端所在文件夹的文件树。点一个文件在旁边打开,右键新建、重命名或删除。", {
    kind: "block",
    panel: "files",
    note: "和标签栏上的「文件」按钮是同一个开关。",
  }),
  MOD("git-panel", "变更面板", "当前仓库的提交历史、分支和还没提交的改动;界面是英文。", {
    kind: "block",
    panel: "changes",
    note: "和标签栏上的「变更」按钮是同一个开关。",
  }),
  MOD("branch-pr", "PR 面板", "查看当前分支和整个仓库的合并请求(PR)。", {
    kind: "block",
    panel: "pull-requests",
    note: "和标签栏上的「PR」按钮是同一个开关。",
  }),
  MOD("branch-issue", "议题面板", "查看 Linear 上的议题。", {
    kind: "block",
    panel: "linear-issues",
    note: "和标签栏上的「议题」按钮是同一个开关。",
  }),
  MOD("hanfang-tip", "汉坊终端清单", "鼠标停在侧栏的终端图标上时,弹出的这个空间里所有终端的清单。", { kind: "dep" }),
  MOD("hanfang-resume", "汉坊恢复会话", "Herdr 重启或终端被重建之后,自动把 agent 的会话恢复回去。", { kind: "dep" }),
  MOD("hanfang-move", "汉坊移动标签页", "把整个标签页挪到同一台机器的另一个空间,终端不停。", { kind: "dep" }),
  MOD("hanfang-settings", "汉坊配置页", "就是现在打开的这个窗口。", { kind: "dep" }),
  MOD("file-editor", "文件编辑器", "在终端旁边查看和修改文件的面板。", { kind: "dep" }),
  MOD("git-diff", "差异查看器", "显示一个文件改动前后有哪些不同的面板;界面是英文。", { kind: "dep" }),
  MOD("herdr-nvim", "nvim 侧栏", "在标签页里打开一个真正的 nvim,和它旁边的文件树。", { kind: "dep" }),
  MOD("hanfang-pane", "窗格标题栏", "窗格上方的一行:程序图标、名称、文件夹,以及拆分、缩放、关闭按钮。", {
    kind: "dep",
    note: "当前布局的窗格标题用的是「窗格标题栏(nvim 版)」,但那边的按钮图标取自这里,所以不能停用。",
  }),
  MOD("hanfang-menu", "右键菜单", "在终端、标签页、空间上点右键弹出的菜单,中文。停用后换成 Herdr 自带的英文菜单。"),
  MOD("hanfang-toast", "通知", "通知的样式,中文。停用后换成 Herdr 自带的通知。"),
  MOD("hanfang-links", "终端路径点击", "按住 ⌘(Ctrl)点终端里的文件路径,在这个标签页的 nvim 里打开它,并跳到行号。"),
  MOD("editor-links", "编辑器路径点击", "按住 ⌘(Ctrl)点终端里的文件路径,在编辑器里打开它,并跳到对应的行和列。"),
  MOD("hanfang-machine-add", "添加机器", "侧栏「添加机器」打开的窗口:从 ssh 配置里选一台,加进汉坊。"),
  MOD("hanfang-picker", "切换标签页", "按 ⌘P 打开的选择器:在标签页和空间之间切换。"),
  MOD("hanfang-worktree", "工作树窗口", "新建、打开或删除 git 工作树的窗口。"),
  MOD("herdr-nvim-header", "窗格标题栏(nvim 版)", "窗格标题栏,在 herdr-nvim 的窗格上多一个切换文件的按钮。停用后窗格标题换回「窗格标题栏」。"),
  MOD("hanfang-new-menu", "新建菜单", "点标签栏「新建标签页」按钮(+)时弹出的菜单,中文。", { kind: "dep" }),
  MOD("better-icons", "文件图标包", "原来给社区版「变更面板」提供文件图标,那个面板已经删掉。当前布局用到的面板自带图标,不读它。", { unused: true }),
];

// 一页里的三段,顺序就是页面上的顺序。
// 来源:同一类控制的行按它分组、排先后。依据是各 mod 的 mod.json(cloned_from)和仓库的 AGENTS.md、RECIPE.md。
//   zh         Herdr 自带的 mod 改成中文的
//   own        汉坊自己写的(汉坊侧栏、汉坊标签栏由社区的 better-sidebar、better-tabs 改写而来,和上游不再同步)
//   powertools stefanoginella/herdr-powertools
//   nvim       ChmaraX/herdr-nvim(herdr-nvim-header 带本地改动)
//   munza      munza/herdr-mods
export const SOURCES = [
  { id: "own", title: "汉坊自己写的" },
  { id: "zh", title: "Herdr 自带的 mod 改成中文" },
  { id: "powertools", title: "复制自社区项目 stefanoginella/herdr-powertools" },
  { id: "nvim", title: "复制自社区项目 ChmaraX/herdr-nvim" },
  { id: "munza", title: "复制自社区项目 munza/herdr-mods" },
];

const SOURCE_OF = Object.fromEntries(
  [
    ["own", ["hanfang-sidebar", "hanfang-tabs", "hanfang-tip", "hanfang-links", "hanfang-move", "hanfang-resume", "hanfang-settings"]],
    ["zh", ["hanfang-menu", "hanfang-toast", "hanfang-picker", "hanfang-machine-add", "hanfang-worktree", "hanfang-pane", "hanfang-workspace-chrome", "hanfang-workspace-status", "hanfang-new-menu"]],
    ["powertools", ["file-explorer", "file-editor", "editor-links", "git-panel", "git-diff"]],
    ["nvim", ["herdr-nvim", "herdr-nvim-header"]],
    ["munza", ["branch-pr", "branch-issue", "better-icons"]],
  ].flatMap(([id, names]) => names.map((n) => [n, id])),
);

export function sourceOf(name) {
  return SOURCES.find((s) => s.id === SOURCE_OF[name]) ?? null;
}

// 同一类控制的行按来源分组:来源的先后同 SOURCES,组里保持名单里的先后,没有行的来源不给。
export function bySource(kindId) {
  return SOURCES.map((s) => ({ source: s, entries: MODS.filter((m) => m.kind === kindId && SOURCE_OF[m.name] === s.id) })).filter(
    (g) => g.entries.length > 0,
  );
}

export const KINDS = [
  { id: "block", title: "界面里的块", hint: "隐藏只是不在界面上画出来,mod 仍在运行。" },
  { id: "dep", title: "其它汉坊 mod 要用", hint: "停用它们会让用到它们的功能失效,所以不能在这里停用。" },
  { id: "toggle", title: "可以停用", hint: "停用后这个 mod 不再加载;重启 Herdr 后生效。" },
];

const BY_NAME = new Map(MODS.map((m) => [m.name, m]));

export function mod(name) {
  return BY_NAME.get(name) ?? null;
}

// 被 mod 用到的汉坊 mod 和用到的 mod(只用名单里的)。
export function needs(name) {
  return (DEPENDS[name] ?? []).filter((d) => BY_NAME.has(d));
}

// 用到这个 mod 的汉坊 mod(DEPENDS 里右边的名字是它的那些),按名单里的顺序。
export function usedBy(name) {
  return MODS.filter((m) => needs(m.name).includes(name)).map((m) => m.name);
}

// 目录位置。只认名单里的名字,其它的抛错。
export function paths(appHome, name) {
  if (!BY_NAME.has(name)) throw new Error(`不在汉坊 mod 的名单里:${name}`);
  const base = String(appHome).replace(/\/+$/, "");
  return { on: `${base}/${MODS_DIR}/${name}`, off: `${base}/${DISABLED_DIR}/${name}` };
}

export function isKnown(name) {
  return BY_NAME.has(name);
}

// 目录在哪边:enabled(在 mods/)、disabled(在 mods-disabled/)、both(两边都有)、missing(两边都没有)。
export function dirState(present) {
  const on = present.on === true, off = present.off === true;
  if (on && off) return "both";
  if (on) return "enabled";
  if (off) return "disabled";
  return "missing";
}

// 看一遍名单里的 mod 各在哪边:enabled(在 mods/)、disabled(在 mods-disabled/)、both(两边都有)、
// missing(两边都没有)。io.names(dir) 给出目录里的名字,目录不存在时给 [];别的错误照常抛出。
export async function readState(io) {
  const home = String(io.appHome).replace(/\/+$/, "");
  const [on, off] = await Promise.all([io.names(`${home}/${MODS_DIR}`), io.names(`${home}/${DISABLED_DIR}`)]);
  return stateMap(on, off);
}

// 窗口开着的时候挪过、还没重启的 mod:现在的位置和第一次读到的不一样。
// 挪回去就不算;两边都有、两边都没有的不算(没法在这里挪)。
export function movedSince(first, now) {
  if (!first || !now) return [];
  const settled = new Set(["enabled", "disabled"]);
  return MODS.filter((m) => settled.has(first[m.name]) && settled.has(now[m.name]) && first[m.name] !== now[m.name]).map((m) => m.name);
}

function stateMap(on, off) {
  return Object.fromEntries(MODS.map((m) => [m.name, stateOf(on, off, m.name)]));
}

function stateOf(on, off, name) {
  const a = on.includes(name), b = off.includes(name);
  return a && b ? "both" : a ? "enabled" : b ? "disabled" : "missing";
}

// 挪动一个 mod 的目录(符号链接挪链接本身)。Herdr 给 mod 的 fs 不能改名目录,所以挪动走 io.move,
// 界面里是 exec mv。io = { appHome, names(dir), mkdir(path), move(from, to) }。
// 来龙去脉都记在返回值里;只有在新的位置确认到了、旧位置确认没了,才算成功,否则退回原状。
export async function setEnabled(name, wantOn, io) {
  const p = paths(io.appHome, name);
  const home = String(io.appHome).replace(/\/+$/, "");
  const dirs = { on: `${home}/${MODS_DIR}`, off: `${home}/${DISABLED_DIR}` };
  const look = async () => {
    const [on, off] = await Promise.all([io.names(dirs.on), io.names(dirs.off)]);
    return stateOf(on, off, name);
  };
  const good = wantOn ? "enabled" : "disabled";
  const state = await look();
  if (state === good) return { name, state, moved: false, error: null };
  if (state === "both" || state === "missing") {
    const error = state === "both" ? "mods/ 和 mods-disabled/ 里都有它,需要手动处理。" : "两个目录里都找不到它。";
    return { name, state, moved: false, error };
  }
  const from = wantOn ? p.off : p.on;
  const to = wantOn ? p.on : p.off;
  await io.mkdir(wantOn ? dirs.on : dirs.off);
  try {
    await io.move(from, to);
  } catch (e) {
    // 报错时什么都没动。
    return { name, state, moved: false, error: `没能挪动:${e instanceof Error ? e.message : String(e)}` };
  }
  const after = await look();
  if (after === good) return { name, state: after, moved: true, error: null };
  // 少见:move 没报错,但目录没有落到该在的位置。
  // 原处有、新处没有:什么都没变,目录还在原处。
  if (after === state) return { name, state, moved: false, error: "挪动没有做成,目录还在原来的位置。" };
  // 新处有、原处也有(像是复制了一份),或者两边都没有:mv 在同一个磁盘上只做改名,出现这种情况
  // 说明有别的东西同时在动这个目录,这里不替它挪回去,交给 owner 手动看。
  return { name, state: after, moved: false, error: "挪动之后目录状态不对,而且没能退回,请手动检查 mods/ 和 mods-disabled/。" };
  return {
    name,
    state: last,
    moved: false,
    error: last === state ? "挪动没有做成,目录还在原来的位置。" : "挪动之后目录状态不对,而且没能退回,请手动检查 mods/ 和 mods-disabled/。",
  };
}

export function find(node, id) {
  return findAll(node, (n) => n.id === id)[0] ?? null;
}

// 布局里的块。往下走不进 props、size 这些字段:标签栏的 props 里有带 id 的按钮,它们不是块。
const NOT_NODES = new Set(["props", "size", "replaces", "action", "when", "pane"]);
const childNodes = (node) => Object.entries(node).filter(([k, v]) => !NOT_NODES.has(k) && v && typeof v === "object").map(([, v]) => v);

// 所有符合条件的节点,先找到的在前。
export function findAll(node, testFn) {
  const out = [];
  const walk = (n) => {
    if (!n || typeof n !== "object") return;
    if (!Array.isArray(n) && testFn(n)) out.push(n);
    for (const v of childNodes(n)) walk(v);
  };
  walk(node);
  return out;
}

// 一个块现在露不露出来:它自己和它的上级都没有 hidden。布局里可能有几个节点用同一个 id
// (hanfang 布局里外层的栏和里面的块都叫 sidebar),要都没有藏才算露出;没有这样的块时返回 null。
export function blockShown(root, id) {
  const hits = [];
  const walk = (node, hiddenAbove) => {
    if (!node || typeof node !== "object") return;
    const hidden = hiddenAbove || node.hidden === true;
    if (!Array.isArray(node) && node.id === id) hits.push(!hidden);
    for (const v of childNodes(node)) walk(v, hidden);
  };
  walk(root, false);
  return hits.length ? hits.every(Boolean) : null;
}

// 页面上显示「这个 mod 的块」的状态。layout 是 Herdr 的 layout();
// known 为假表示当前布局里没有这些块(比如换到了别的布局),这时不给开关。
export function shownBlocks(modEntry, root) {
  const ids = modEntry.blocks ?? [];
  const found = ids.map((id) => find(root, id));
  const known = found.every(Boolean);
  return { known, shown: known && ids.every((id) => blockShown(root, id) === true) };
}

export function panelShowing(root, child) {
  const box = find(root, PANEL.container);
  const body = find(root, PANEL.stack);
  if (!box || !body) return null;
  return box.hidden !== true && body.active === child;
}

// 面板和标签栏上的按钮用同一条路:显示 = 先选中它、再显示外面那一栏;隐藏 = 把外面那一栏收起。
export function panelCommands(show, child) {
  return show
    ? [
        { name: "layout.select", args: { stack: PANEL.stack, child } },
        { name: "layout.show", args: { id: PANEL.container } },
      ]
    : [{ name: "layout.hide", args: { id: PANEL.container } }];
}
