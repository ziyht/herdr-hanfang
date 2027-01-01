// 汉坊·配置页的「汉坊 mod」一页用到的纯逻辑(不 import herdr):名单、分类、依赖、状态判定、路径计算、挪动。
// 页面在 main.js 的 modsPage,文件操作通过参数传进来(setEnabled 的 io),这里好测。
//
// 页面分两组(汉坊 mod、社区 mod),名单里只有汉坊用到的 26 个 mod。Deck、Agent Chat、Herdr 自带的和来源不明的目录不列,也不允许操作。
// 「启用还是停用」只看目录在哪:在 <配置目录>/mods/<名> 是启用,在 <配置目录>/mods-disabled/<名> 是停用,
// 另外不存记录。

import { UPSTREAMS } from "./upstreams.js";

export const MODS_DIR = "mods";
export const DISABLED_DIR = "mods-disabled";

// 谁用谁(左边用右边)。逐个读代码核对过(2027-01-01),行尾是依据。
// 只记打开、跳转、读写对方状态这样的引用;只是读对方目录里的图标文件(svg)不算依赖。
const DEPENDS = {
  "hf-sidebar": ["hf-tip", "hf-menu"], // views/rail.js 打开悬停清单;views/rail.js 的 menu() 在空间上点右键时打开
  "hf-tabs": ["hf-resume", "hf-new-menu", "hf-menu"], // views/pane-icons.js 右键「恢复会话」;views/tab-bar.js 的「新建标签页」按钮和标签页上的右键菜单
  "hf-menu": ["hf-resume", "hf-move", "hf-worktree", "hf-sidebar"], // main.js 的「恢复会话」「移动标签页」「工作树」三项,和修改标签的弹窗
  "hf-new-menu": ["hf-worktree"], // main.js 的「新建工作树」「打开工作树」两行
  "hf-workspace-chrome": ["hf-settings", "hf-machine-add", "hf-picker"], // main.js 页脚的「汉坊」「添加机器」按钮和品牌栏的搜索按钮
  "file-explorer": ["file-editor", "git-diff"],
  "git-panel": ["file-editor", "git-diff"],
  "file-editor": ["git-diff", "file-explorer"], // main.js 的 revealInFiles 在布局里找文件面板
  "git-diff": ["file-editor", "git-panel"], // main.js 监听 git-panel 的 index-changed
  "editor-links": ["file-editor"],
  "hf-links": ["herdr-nvim"], // 打不开时交回系统
  "herdr-nvim-header": ["herdr-nvim", "hf-pane"], // 读 herdr-nvim 的状态;图标取自 mods/hf-pane
};

// 面板在布局里的位置:外层的 container 决定显不显示,里面的 stack 决定显示哪一个。
// 和标签栏(hf-tabs 的 rememberPanels)是同一份布局状态,没有另存。
export const PANEL = { container: "panel", stack: "panel-body" };

// 名单。kind:
//   block  界面里的块,只能隐藏(layout.hide / layout.show),隐藏了也还在运行
//   dep    被别的汉坊 mod 打开或用到,停用它会让那些功能失效,所以不能停用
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
  MOD("hf-sidebar", "汉坊侧栏", "窗口左边:每个空间一块,名下的终端画成一排图标,下面是 Agents 列表。", {
    kind: "block",
    blocks: ["sidebar"],
    note: "隐藏时左边的整栏一起收起,品牌栏和按钮栏也跟着看不见;重新打开时整栏一起回来。",
  }),
  MOD("hf-tabs", "汉坊标签栏", "窗口上方:每个标签页一行,每个窗格一个图标,右边是「文件」「变更」等面板按钮。", { kind: "block", blocks: ["tabs"] }),
  MOD("hf-workspace-chrome", "侧栏的品牌栏和按钮栏", "侧栏最上面的品牌栏,和最下面的「设置」「汉坊」「添加机器」按钮栏,两个一起显示或隐藏。", {
    kind: "block",
    blocks: ["brand", "sidebar-footer"],
    note: "隐藏后左下角的「汉坊」入口也一起隐藏;要再打开这个窗口,在命令面板里搜「汉坊设置」。",
  }),
  MOD("hf-workspace-status", "窗口底栏", "窗口最下面的一行:当前空间、agent 数、缩放和提示文字。", { kind: "block", blocks: ["status"] }),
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
  MOD("hf-tip", "汉坊终端清单", "鼠标停在侧栏的终端图标上时,弹出的这个空间里所有终端的清单。", { kind: "dep" }),
  MOD("hf-resume", "汉坊恢复会话", "Herdr 重启或终端被重建之后,自动把 agent 的会话恢复回去。", { kind: "dep" }),
  MOD("hf-move", "汉坊移动标签页", "把整个标签页挪到同一台机器的另一个空间,终端不停。", { kind: "dep" }),
  MOD("hf-settings", "汉坊配置页", "就是现在打开的这个窗口。", { kind: "dep" }),
  MOD("file-editor", "文件编辑器", "在终端旁边查看和修改文件的面板。", { kind: "dep" }),
  MOD("git-diff", "差异查看器", "显示一个文件改动前后有哪些不同的面板;界面是英文。", { kind: "dep" }),
  MOD("herdr-nvim", "nvim 侧栏", "在标签页里打开一个真正的 nvim,和它旁边的文件树。", { kind: "dep" }),
  MOD("hf-pane", "窗格标题栏", "窗格上方的一行:程序图标、名称、文件夹,以及拆分、缩放、关闭按钮。", {
    kind: "dep",
    note: "当前布局的窗格标题用的是「窗格标题栏(nvim 版)」,但那边的按钮图标取自这里,所以不能停用。",
  }),
  MOD("hf-menu", "右键菜单", "在终端、标签页、空间上点右键弹出的菜单,中文。", { kind: "dep" }),
  MOD("hf-toast", "通知", "通知的样式,中文。停用后换成 Herdr 自带的通知。"),
  MOD("hf-links", "终端路径点击", "按住 ⌘(Ctrl)点终端里的文件路径,在这个标签页的 nvim 里打开它,并跳到行号。"),
  MOD("editor-links", "编辑器路径点击", "按住 ⌘(Ctrl)点终端里的文件路径,在编辑器里打开它,并跳到对应的行和列。"),
  MOD("hf-machine-add", "添加机器", "侧栏「添加机器」打开的窗口:从 ssh 配置里选一台,加进汉坊。", { kind: "dep" }),
  MOD("hf-picker", "切换标签页", "按 ⌘P 打开的选择器:在标签页和空间之间切换。", { kind: "dep" }),
  MOD("hf-worktree", "工作树窗口", "新建、打开或删除 git 工作树的窗口。", { kind: "dep" }),
  MOD("herdr-nvim-header", "窗格标题栏(nvim 版)", "窗格标题栏,在 herdr-nvim 的窗格上多一个切换文件的按钮。停用后窗格标题换回「窗格标题栏」。"),
  MOD("hf-new-menu", "新建菜单", "点标签栏「新建标签页」按钮(+)时弹出的菜单,中文。", { kind: "dep" }),
  MOD("better-icons", "文件图标包", "原来给社区版「变更面板」提供文件图标,那个面板已经删掉。当前布局用到的面板自带图标,不读它。", { unused: true }),
];

// 每个 mod 的「功能」:2 到 5 个名词短语,顿号分开,页面上和搜索用的都是这一份(desc 是一句话的说明,不在页面上显示)。
// 依据是各 mod 主要文件开头的注释(2027-01-01 核对)。
const FEATURES = {
  "hf-sidebar": "空间卡片、终端图标轨道、Agents 列表、终端图标按目录分组、机器备注",
  "hf-tabs": "标签页行、窗格图标、面板入口按钮、标签页右键菜单",
  "hf-workspace-chrome": "品牌栏、页脚按钮栏、搜索按钮",
  "hf-workspace-status": "当前空间、agent 数、缩放状态、提示文字",
  "file-explorer": "焦点目录的文件树、编辑器里打开文件、文件的新建与改名与删除、系统应用打开",
  "git-panel": "提交历史图、分支与远程、标签与贮藏、未提交的改动与提交丢弃操作、GitHub 的合并请求和运行状态标注",
  "branch-pr": "当前分支和整个仓库的合并请求列表、详情与评论、检查的运行结果和日志、改动文件列表、工作树检出与交给 agent",
  "branch-issue": "Linear 议题列表、议题详情与评论、状态与优先级与负责人的修改、工作树检出、交给 agent",
  "herdr-nvim": "标签页里的 nvim 窗格、原生文件树、文件预览、从 agent 输出里选取文件",
  "herdr-nvim-header": "窗格标题栏、nvim 窗格上的文件切换按钮、预览窗格的标题",
  "hf-tip": "终端悬停清单、目录分段标题、目录分支标注",
  "hf-resume": "会话标签、自动恢复命令、「恢复会话…」列表、恢复结果通知",
  "hf-move": "同机器跨空间移动标签页、分屏结构保留、终端不中断",
  "hf-settings": "分类设置页、设置搜索、mods 名单、恢复默认值",
  "file-editor": "多文件标签页、查找与替换、Markdown 渲染预览、文档转换预览、远程机器上的文件保存",
  "git-diff": "文件差异视图(上下或并排)、单个文件的提交历史、分支评审与审阅备注、图片差异",
  "hf-pane": "程序图标、窗格名称与文件夹、拆分、缩放、关闭按钮",
  "hf-menu": "终端右键菜单、标签页右键菜单、空间右键菜单、恢复会话与移动标签页入口、标签改名弹窗",
  "hf-toast": "通知样式、中文通知文案、点击执行通知的动作",
  "hf-links": "⌘(Ctrl)点击终端里的路径、本标签页的 nvim 打开文件、跳到行号",
  "editor-links": "⌘(Ctrl)点击终端里的路径、本标签页的编辑器打开文件、跳到行列",
  "hf-machine-add": "ssh 配置里的主机列表、一键添加机器、添加前的检查提示",
  "hf-picker": "标签页与空间的切换器、关键词过滤、待处理空间优先排序",
  "hf-worktree": "新建 git 工作树、打开已有工作树、删除工作树",
  "better-icons": "Material 图标主题、按文件路径取图标、图标列表",
  "hf-new-menu": "「新建标签页」菜单、新建工作树入口、打开工作树入口",
};

// 用到配置页设置的 mod,和它用到的那一页(PAGES 的 id)。点是照代码里读设置键的地方对的(2027-01-01):
//   hf-sidebar  views/rail.js、views/sidebar.js 读「侧栏」的各项
//   hf-tabs     views/tab-bar.js、views/drags.js 读 tb2SessionTitle
//   hf-resume   main.js 读 rs2NotifyOk、rs3NotifyFail
// 其它 mod 不读配置页的设置,没有「配置」按钮。hf-tip 画悬停清单,但清单的开关是 hf-sidebar 读的,所以不在这里。
export const SETTINGS_PAGE = { "hf-sidebar": "side", "hf-tabs": "tabs", "hf-resume": "resume" };

// 汉坊对社区 mod 做过的改动:每一项是 [类别, 具体内容]。页面上只显示 [类别],鼠标停上去显示具体内容;
// 这里没有的 mod(和上游一样、没改过)不显示这一行。依据逐条写在仓库文档里(README.md、RECIPE.md、upstreams.js 的 basis)。
export const HANFANG_EDITS = {
  "file-explorer": [["汉化", "界面文字翻译成中文;指令面板的标题和分组名改成中文"]],
  "file-editor": [["汉化", "界面文字翻译成中文"]],
  "branch-pr": [["汉化", "界面文字翻译成中文(安装时按字典替换)"]],
  "branch-issue": [["汉化", "界面文字翻译成中文(安装时按字典替换)"]],
  "herdr-nvim": [["汉化", "界面文字翻译成中文(安装时按字典替换)"]],
  "herdr-nvim-header": [["适配", "图标路径换成汉坊的;按钮图标改用汉坊自己 mod 里的文件"]],
};

const HANFANG = "hf-";

// 两组的先后和写法就是切换按钮上的字。
export const GROUPS = [
  { id: "hanfang", title: "汉坊 mod", hint: "汉坊自己写的,和从 Herdr 自带的 mod 翻译来的。停用或启用要重启 Herdr 才生效。" },
  { id: "community", title: "社区 mod", hint: "从社区的仓库复制进来、汉坊用到的。" },
];

// 上次停在哪个组,存在共享状态的这个键里。它不是设置(「全部恢复默认」不动它),和 Agents 列表的折叠状态一样单独放。
export const GROUP_KEY = "hanfang.mods.group";

export const groupOf = (name) => (name.startsWith(HANFANG) ? "hanfang" : "community");

// 两组各有哪些行,组里保持名单里的先后。
export const byGroup = () => GROUPS.map((g) => ({ ...g, entries: MODS.filter((m) => groupOf(m.name) === g.id) }));

export const featuresOf = (name) => FEATURES[name] ?? "";
export const settingsPage = (name) => SETTINGS_PAGE[name] ?? "";
export const editsOf = (name) => HANFANG_EDITS[name] ?? [];

// 社区 mod 按来源分组:同一个仓库(owner/仓库)的排在一起,组的先后看名单里谁先出现。仓库地址记在 upstreams.js,
// 这里只按 owner/仓库 归并;项目名称点了用系统浏览器打开仓库地址。
export function sources(repos = UPSTREAMS) {
  const out = [];
  for (const m of byGroup()[1].entries) {
    const repo = repos[m.name]?.repo ?? "";
    let group = out.find((g) => g.repo === repo);
    if (!group) {
      const parts = splitRepo(repo);
      group = { repo, url: parts ? `https://github.com/${repo}` : "", project: parts?.project ?? "来源未记录", owner: parts?.owner ?? "", kind: repos[m.name]?.kind ?? "", entries: [] };
      out.push(group);
    }
    group.entries.push(m);
  }
  return out;
}

// "owner/project" 拆成两段;不是这个样子的返回 null。
export function splitRepo(repo) {
  const m = /^([\w.-]+)\/([\w.-]+)$/.exec(String(repo ?? ""));
  return m ? { owner: m[1], project: m[2] } : null;
}

// 每个来源的一句话:上游怎么记版本,照 upstreams.js 里记的 kind。
export function sourceHint(kind) {
  if (kind === "version") return "上游有版本号";
  if (kind === "release") return "上游没有版本号,版本取仓库的标签";
  return "上游没有版本号,上游版本写的是提交号和日期";
}

const SEARCH_WORDS = (query) => String(query ?? "").trim().toLowerCase().split(/[\s,，、]+/).filter(Boolean);

// 搜 mod:按空格、逗号分开的每个词都要对上,对的范围是目录名、中文名、功能、依赖表里与它相连的那些 mod 的目录名
// (它用到的和用到它的),社区 mod 再加上项目名称、仓库地址和汉坊改动的类别与内容。返回目录名。
export function searchText(name, repos = UPSTREAMS) {
  const repo = repos[name]?.repo ?? "";
  const parts = splitRepo(repo);
  return [name, mod(name).title, featuresOf(name), ...needs(name), ...usedBy(name), repo, parts ? `https://github.com/${repo}` : "", ...editsOf(name).flat()]
    .map((x) => String(x).toLowerCase())
    .filter(Boolean);
}

// 两组各自对得上的目录名(组里保持名单里的先后)。见 searchMods。
export function searchBoth(query, repos = UPSTREAMS) {
  const words = SEARCH_WORDS(query);
  const found = searchMods(query, repos);
  return Object.fromEntries(byGroup().map((g) => [g.id, g.entries.filter((m) => found.includes(m.name)).map((m) => m.name)]));
}

export function searchMods(query, repos = UPSTREAMS) {
  const words = SEARCH_WORDS(query);
  return MODS.filter((m) => {
    const text = searchText(m.name, repos);
    return words.every((w) => text.some((s) => s.includes(w)));
  }).map((m) => m.name);
}

// 上次停在哪个组:存的不是两个组名之一(还没存过、存坏了)时回到第一组。
export const validGroup = (id) => GROUPS.some((g) => g.id === id) ? id : GROUPS[0].id;
export const loadGroup = (io) => validGroup(io.shared(GROUP_KEY));
// 写完把记下的组交还给调用的一边:setShared 不一定把写进去的值还回来。
export const saveGroup = (io, id) => {
  const value = validGroup(id);
  io.setShared(GROUP_KEY, value);
  return value;
};

// 汉坊 mod 自己的版本:各 mod 目录里 mod.json 顶上的 version,要是「主版本.次版本.修订号」。
// 读不到、不是这个格式的都是 null,页面上写「未设版本」。
export const validVersion = (version) => /^\d+\.\d+\.\d+$/.test(String(version ?? ""));
export function readVersion(modJson) {
  try {
    const version = typeof modJson === "string" ? JSON.parse(modJson)?.version : modJson?.version;
    return validVersion(version) ? String(version) : null;
  } catch {
    return null;
  }
}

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
