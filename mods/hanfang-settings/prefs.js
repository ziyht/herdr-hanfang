// 汉坊设置的读取、校验和联动规则。不 import herdr:存储(shared / setShared)由调用方用参数传进来,
// 各个 mod 各自 import 这个小模块来读设置,不依赖 hanfang-settings 这个 mod 的界面。单测在 test/prefs.test.js。
//
// 设置整体存在共享状态的一个键里(KEY,和机器备注、机器折叠、目录分组折叠同一种存储:Herdr 的 shared),
// 值是一个对象。读的时候逐项对照 DEFAULTS:没存过的项、类型不对的项、不在范围里的项都用默认值,
// 所以以后新增设置项时旧设置照样能用。存的时候只改传进来的那几项,其余保留。
//
// 用法(io 是 { shared, setShared }):
//   const p = loadPrefs({ shared, setShared });     // 每次渲染现读,拨动开关后立即生效,不用重启
//   savePrefs({ shared, setShared }, { sb13ContextBar: false });
//   restoreDefaults({ shared, setShared });

export const KEY = "hanfang.settings";

// Agents 列表的分组折叠状态(哪些组收起)另存一个键:它是界面状态,不是设置,
// 「恢复默认」不动它。重启后照旧展开/收起。
export const AGENTS_FOLD_KEY = "hanfang.agents.folded";

export const DEFAULTS = {
  // 侧栏
  sb1TagBar: true, // 标签筛选工具条
  sb6NoteIcon: "always", // 机器行上的便签图标:always 一直显示 / has 只在有备注时 / never 不显示
  sb11Pulse: true, // 运行中的图标闪烁
  sb12KeepIcon: true, // 回到提示符后保留上次的程序图标
  sb13ContextBar: true, // 图标下方的上下文用量线
  sb14HermesSound: true, // Hermes 提示音
  sb15HoverTip: true, // 悬停弹出终端清单
  sb16Delay: false, // 清单弹出和关闭的延迟用自定义秒数(关:沿用 0.1 / 0.3)
  sb16Open: 0.1, // 弹出前,秒
  sb16Close: 0.3, // 关闭前,秒
  sb17TipSections: true, // 悬停清单按目录分段
  sb18GroupDirs: true, // 空间里的终端图标按目录分组
  sb21Branch: true, // 目录标题显示 git 分支
  sb22Mode: "interval", // 重读分支:interval 每隔若干秒 / new 只在图标区出现新目录时
  sb22Sec: 5, // 定时重读的间隔,秒
  sb25SplitFrame: true, // 同一标签页拆出的窗格外框
  sb26Agents: true, // 下半部的 Agents 列表
  sb27Handle: "always", // 分隔条的把手:always 一直显示 / hover 鼠标移上去才显示
  sb36Gap: 5, // 空间卡片之间的间距,px
  sb36Radius: 8, // 空间卡片的圆角,px
  sb36Title: 26, // 空间卡片标题行的高度,px
  // 标签栏
  tb2SessionTitle: true, // 没起名的标签显示会话标题(关:只显示序号)
  // 会话恢复
  rs2NotifyOk: true, // 恢复成功的通知
  rs3NotifyFail: true, // 恢复失败的警告
};

// 配置页上的每一项(同一份表也用来校验取值)。sections 是页面上的小标题,
// note 是该项下面的一行小字;dim 是「被别的开关关掉后现在不起作用」的判断(联动见下面 effective)。
export const SECTIONS = [
  { id: "sidebar", title: "侧栏" },
  { id: "tabs", title: "标签栏" },
  { id: "resume", title: "会话恢复" },
];

const LINK_TIP = "关掉「终端图标按目录分组」后,清单不再分段。";
const LINK_GROUP = "关掉后:终端图标排成一排、不显示目录标题;悬停清单不再分段;分支只在只有一个目录的空间里显示。";
const LINK_BRANCH = "关掉后,定时重读分支一起停止。";

export const ITEMS = [
  { key: "sb1TagBar", section: "sidebar", type: "toggle", title: "标签筛选工具条", on: "显示", off: "隐藏", note: "隐藏后点行里的标签仍可筛选;筛选中工具条会临时出现,用来清空。" },
  { key: "sb6NoteIcon", section: "sidebar", type: "choice", title: "机器行的便签图标", options: [["always", "一直显示"], ["has", "有备注时"], ["never", "不显示"]] },
  { key: "sb11Pulse", section: "sidebar", type: "toggle", title: "运行中图标闪烁", note: "关掉后图标常亮。" },
  { key: "sb12KeepIcon", section: "sidebar", type: "toggle", title: "回到提示符后保留上次的程序图标" },
  { key: "sb13ContextBar", section: "sidebar", type: "toggle", title: "图标下方的上下文用量线" },
  { key: "sb14HermesSound", section: "sidebar", type: "toggle", title: "Hermes 提示音" },
  { key: "sb15HoverTip", section: "sidebar", type: "toggle", title: "悬停弹出终端清单" },
  { key: "sb16Delay", section: "sidebar", type: "toggle", title: "清单弹出和关闭的延迟", note: "关着时沿用 0.1 秒弹出、0.3 秒关闭。", dim: (p) => !p.sb15HoverTip },
  { key: "sb16Open", section: "sidebar", type: "number", title: "弹出前", unit: "秒", min: 0, max: 3, step: 0.1, dim: (p) => !p.sb15HoverTip || !p.sb16Delay },
  { key: "sb16Close", section: "sidebar", type: "number", title: "关闭前", unit: "秒", min: 0, max: 3, step: 0.1, dim: (p) => !p.sb15HoverTip || !p.sb16Delay },
  { key: "sb18GroupDirs", section: "sidebar", type: "toggle", title: "终端图标按目录分组", note: LINK_GROUP },
  { key: "sb17TipSections", section: "sidebar", type: "toggle", title: "悬停清单按目录分段", note: LINK_TIP, dim: (p) => !p.sb15HoverTip || !p.sb18GroupDirs },
  { key: "sb21Branch", section: "sidebar", type: "toggle", title: "目录标题显示 git 分支", note: LINK_BRANCH },
  { key: "sb22Mode", section: "sidebar", type: "choice", title: "重读分支", options: [["interval", "每隔"], ["new", "只在新目录出现时读"]], dim: (p) => !p.sb21Branch },
  { key: "sb22Sec", section: "sidebar", type: "number", title: "重读间隔", unit: "秒", min: 1, max: 600, step: 1, dim: (p) => !p.sb21Branch || p.sb22Mode !== "interval" },
  { key: "sb25SplitFrame", section: "sidebar", type: "toggle", title: "同一标签页拆出的窗格外框" },
  { key: "sb26Agents", section: "sidebar", type: "toggle", title: "下半部的 Agents 列表", on: "显示", off: "隐藏", note: "隐藏后整个侧栏留给空间列表。" },
  { key: "sb27Handle", section: "sidebar", type: "choice", title: "分隔条的把手", options: [["always", "一直显示"], ["hover", "鼠标移上去时"]], dim: (p) => !p.sb26Agents },
  { key: "sb36Gap", section: "sidebar", type: "number", title: "空间卡片的间距", unit: "px", min: 0, max: 16, step: 1 },
  { key: "sb36Radius", section: "sidebar", type: "number", title: "空间卡片的圆角", unit: "px", min: 0, max: 14, step: 1 },
  { key: "sb36Title", section: "sidebar", type: "number", title: "空间卡片的标题行高度", unit: "px", min: 22, max: 40, step: 1 },
  { key: "tb2SessionTitle", section: "tabs", type: "toggle", title: "没起名的标签显示会话标题", note: "标签栏、侧栏终端清单、Agents 列表共用这一条;关掉后只显示序号。", on: "会话标题", off: "序号" },
  { key: "rs2NotifyOk", section: "resume", type: "toggle", title: "恢复成功的通知" },
  { key: "rs3NotifyFail", section: "resume", type: "toggle", title: "恢复失败的警告" },
];

export const ITEM = Object.fromEntries(ITEMS.map((item) => [item.key, item]));

const object = (v) => v !== null && typeof v === "object" && !Array.isArray(v);

// 一个设置项的合法取值:不合法就退回默认值。数字超出范围的截到范围里(范围以后可能调整)。
function valid(key, value) {
  const def = DEFAULTS[key];
  if (typeof def === "boolean") return typeof value === "boolean" ? value : def;
  const item = ITEM[key];
  if (item?.type === "choice") return item.options.some(([id]) => id === value) ? value : def;
  if (Number.isFinite(value)) return Math.min(item.max, Math.max(item.min, value));
  return def;
}

// 存下来的值 → 这台机器现在用的完整设置:每一项都有值、都是合法的。
export function resolve(raw) {
  const out = {};
  for (const key of Object.keys(DEFAULTS)) out[key] = valid(key, object(raw) ? raw[key] : undefined);
  return out;
}

// 从共享状态读设置。stored 也返回,给保存用(里面可能有这个版本还不认识的项,保存时要留着)。
export function readPrefs(raw) {
  return { prefs: resolve(raw), stored: object(raw) ? raw : {} };
}

export function loadPrefs(io) {
  return resolve(io.shared(KEY));
}

// 改几项并保存:没传的项保持原样,新版本的设置项也不丢。
export function savePrefs(io, patch) {
  const next = { ...readPrefs(io.shared(KEY)).stored, ...patch };
  io.setShared(KEY, next);
  return next;
}

// 全部恢复成默认值。
export function restoreDefaults(io) {
  io.setShared(KEY, { ...DEFAULTS });
  return { ...DEFAULTS };
}

// 拨动一个开关(只对 toggle 类的项)。
export function toggled(prefs, key) {
  return { ...prefs, [key]: !prefs[key] };
}

// 数值调一格:超出范围的停在边界上。
export function stepped(item, value, direction) {
  if (!item || item.type !== "number") return value;
  const step = item.step ?? 1;
  const next = Math.min(item.max, Math.max(item.min, (value ?? item.min) + direction * step));
  return Math.round(next / step) / (1 / step);
}

// ── 联动规则 ──────────────────────────────────────────────────────────────
// 页面上说明过的三条,渲染各处时只看这里算出来的结果,不在渲染代码里各写一遍判断:
//   - 关掉「按目录分组」(sb18)后:悬停清单不再分段;分支只在「整个空间只有一个目录」的空间里显示
//     (图标行末尾)——多目录的空间没有目录标题可挂,不显示分支。
//   - 关掉「显示分支」(sb21)时,定时重读一起停止(也变回不做「新目录」补查:没有地方显示它)。
//   - 关掉「悬停弹出终端清单」(sb15)后,清单相关的项都不起作用。
export function effective(prefs) {
  const p = resolve(prefs);
  const custom = p.sb15HoverTip && p.sb16Delay;
  return {
    ...p,
    // 悬停清单分不分段
    tipSections: p.sb15HoverTip && p.sb17TipSections && p.sb18GroupDirs,
    // 图标区分不显示分支(图标行末尾的那一个仍显示,见 shouldReread)
    groupBranch: p.sb21Branch && p.sb18GroupDirs,
    // 任何地方还显示分支
    showBranch: p.sb21Branch,
    // 定时重读的间隔(秒);null = 不定时重读
    rereadSec: p.sb21Branch && p.sb22Mode === "interval" ? p.sb22Sec : null,
    // 清单弹出前 / 关闭前各等多久(毫秒)
    tipOpenMs: custom ? Math.round(p.sb16Open * 1000) : 100,
    tipCloseMs: custom ? Math.round(p.sb16Close * 1000) : 300,
  };
}

// 这一秒要不要读分支:出现新目录时补查(只在显示分支时);此外窗口看得见时按间隔定时重读。
// elapsed 是距上一次读完经过的毫秒数。
export function shouldReread(e, { dirty = false, visible = false, elapsed = 0 } = {}) {
  if (!e.showBranch) return false;
  if (dirty) return true;
  return e.rereadSec !== null && visible && elapsed >= e.rereadSec * 1000;
}

// 标签筛选工具条这一帧画不画:关掉时不画;但筛选还在进行时画着,否则没法看到和清空筛选。
export function tagBarShown(prefs, filter) {
  return !!prefs.sb1TagBar || (Array.isArray(filter) && filter.length > 0);
}

// 这一项现在是否不起作用(页面上文字变淡)。
export function itemDim(item, prefs) {
  return item?.dim ? !!item.dim(prefs) : false;
}

// Agents 分组的折叠状态:哪些组收起。存的是地址数组。
export function loadAgentsFold(io) {
  const v = io.shared(AGENTS_FOLD_KEY);
  return new Set(Array.isArray(v) ? v.filter((x) => typeof x === "string") : []);
}

export function saveAgentsFold(io, folded) {
  io.setShared(AGENTS_FOLD_KEY, [...folded]);
}
