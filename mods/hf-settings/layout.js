// 汉坊·配置页的版面逻辑(不 import herdr):侧栏设置的分组、每张卡片的摘要、变暗的原因、搜索过滤、「和默认值不同」的计数。
// 这里只决定「怎么摆、怎么写」,设置的键名、默认值、范围、联动规则都还在 prefs.js:
//   - 分组只管显示,ITEMS 的次序和内容不变;
//   - 一行为什么变暗不在这里另写判断,而是拿 prefs.js 里该项的 dim 规则(itemDim)逐个试出来的,见 dimReason。
// 单测在 test/layout.test.js。

import { ITEMS, ITEM, DEFAULTS, effective, itemDim } from "./prefs.js";

const on = (p) => (p ? "显示" : "隐藏");
const sec = (v) => `${v.toFixed(1)} 秒`;
const HANDLE_LABEL = Object.fromEntries(ITEM.sb27Handle.options);
// 机器行的便签图标:「always 一直显示」直接写「一直显示」,其余的要补一个「显示」。
const NOTE_TEXT = { always: "一直显示", has: "有备注时显示", never: "不显示" };

// 侧栏一页的 7 组。次序就是页面上的次序;items 是 ITEMS 里的键名。
export const GROUPS = [
  {
    id: "tip",
    name: "悬停清单",
    items: ["sb15HoverTip", "sb16Delay", "sb17TipSections", "sb16Open", "sb16Close"],
    sum: (p) => {
      if (!p.sb15HoverTip) return "清单已关闭";
      return p.sb16Delay ? `弹出前 ${sec(p.sb16Open)},关闭前 ${sec(p.sb16Close)}` : "固定 0.1 秒弹出,0.3 秒关闭";
    },
  },
  {
    id: "icon",
    name: "终端图标",
    items: ["sb11Pulse", "sb12KeepIcon", "sb13ContextBar", "sb25SplitFrame"],
    sum: (p) =>
      [p.sb11Pulse ? "运行中闪烁" : "运行中常亮", p.sb13ContextBar ? "用量线" : null, p.sb25SplitFrame ? "拆分外框" : null].filter(Boolean).join(",") || "用量线和外框都关着",
  },
  {
    id: "dir",
    name: "目录与分支",
    items: ["sb18GroupDirs", "sb21Branch", "sb22Mode", "sb22Sec"],
    // 间隔和「还显不显示分支」取 effective 算好的结果(rereadSec 为 null 就是不定时重读)。
    sum: (p) => {
      const e = effective(p);
      if (!e.showBranch) return "分支已关闭";
      return e.rereadSec === null ? "只在新目录出现时读" : `每隔 ${e.rereadSec} 秒重读`;
    },
  },
  {
    id: "tag",
    name: "标签与便签",
    items: ["sb1TagBar", "sb6NoteIcon"],
    sum: (p) => `${on(p.sb1TagBar)}筛选条,便签${NOTE_TEXT[p.sb6NoteIcon]}`,
  },
  {
    id: "card",
    name: "空间卡片",
    items: ["sb36Gap", "sb36Radius", "sb36Title"],
    sum: (p) => `间距 ${p.sb36Gap} px,圆角 ${p.sb36Radius} px,标题行高 ${p.sb36Title} px`,
  },
  {
    id: "low",
    name: "下半部",
    items: ["sb26Agents", "sb27Handle"],
    sum: (p) => (p.sb26Agents ? `显示 Agents 列表,把手${HANDLE_LABEL[p.sb27Handle]}` : "隐藏 Agents 列表,分隔条没有把手"),
  },
  { id: "sound", name: "声音", items: ["sb14HermesSound"], sum: (p) => (p.sb14HermesSound ? "开着" : "关着") },
];

// 标签栏、会话恢复两页各一张卡片。
export const OTHER_GROUPS = {
  tabs: [{ id: "tabs", name: "标签栏", items: ["tb2SessionTitle"], sum: (p) => `没起名的标签显示${p.tb2SessionTitle ? ITEM.tb2SessionTitle.on : ITEM.tb2SessionTitle.off}` }],
  resume: [
    {
      id: "resume",
      name: "会话恢复",
      items: ["rs2NotifyOk", "rs3NotifyFail"],
      sum: (p) => [p.rs2NotifyOk ? "成功的通知" : null, p.rs3NotifyFail ? "失败的警告" : null].filter(Boolean).join(",") || "成功和失败都不提示",
    },
  ],
};

// 左栏的四个分类。desc 是右栏内容区顶上的一句说明。
export const PAGES = [
  { id: "side", title: "侧栏", desc: "左侧一栏里显示什么、怎么排。" },
  { id: "tabs", title: "标签栏", desc: "窗口顶部的标签页。" },
  { id: "resume", title: "会话恢复", desc: "重新打开 Herdr 时恢复上次的会话。" },
  { id: "mods", title: "mods", desc: "隐藏立即生效,停用或启用要重启 Herdr 才生效。" },
];

export const groupsOf = (page) => (page === "side" ? GROUPS : OTHER_GROUPS[page]) ?? [];

// ── 变暗的原因 ────────────────────────────────────────────────────────────

// 这一项设置还能换成哪些值:开关是另一头,多选一是其它选项。
function alternatives(p, key) {
  const item = ITEM[key];
  if (item.type === "toggle") return [!p[key]];
  if (item.type === "choice") return item.options.map(([id]) => id).filter((id) => id !== p[key]);
  return [];
}

// 一行变暗时,要改哪几项设置它才会亮回来。做法:逐个试——把某一项换成别的值后再问 prefs.js 的 dim 规则,
// 不再变暗的就是原因;改一项不够的(比如「弹出前」要「悬停弹出终端清单」和「清单的延迟」都开着)再试两两项一起改。
// 返回 [{ key, value }],value 是那一项要有的值;不变暗时返回空数组。
export function dimCauses(item, p) {
  if (!itemDim(item, p)) return [];
  const light = (patch) => !itemDim(item, { ...p, ...patch });
  const keys = ITEMS.map((i) => i.key).filter((k) => k !== item.key);
  const alt = keys.map((k) => [k, alternatives(p, k)]).filter(([, values]) => values.length > 0);
  for (const [k, values] of alt) for (const value of values) if (light({ [k]: value })) return [{ key: k, value }];
  for (const [a, va] of alt)
    for (const [b, vb] of alt)
      if (a !== b) for (const x of va) for (const y of vb) if (light({ [a]: x, [b]: y })) return [{ key: a, value: x }, { key: b, value: y }];
  return [];
}

// 原因写成一句话,例如「要先打开「悬停弹出终端清单」,这一项才起作用」。没有原因返回空串。
export function dimReason(item, p) {
  const causes = dimCauses(item, p);
  if (!causes.length) return "";
  const clauses = causes.map(({ key, value }, i) => {
    const other = ITEM[key];
    // 第一处写「要…」,后面的写「再…」;开关的第一处写成「要先打开(关掉)」。
    const lead = i === 0 ? "要" : "再";
    if (other.type === "toggle") return `${lead}${i === 0 ? "先" : ""}${value ? "打开" : "关掉"}「${other.title}」`;
    const label = other.options.find(([id]) => id === value)?.[1] ?? String(value);
    return `${lead}把「${other.title}」选成「${label}」`;
  });
  return `${clauses.join(",")},这一项才起作用`;
}

// ── 搜索 ──────────────────────────────────────────────────────────────────

// 按标题和说明文字匹配(不分大小写)。有搜索词时返回所有分类里匹配的设置项,按分组排列,没有匹配项的组不给;
// 没有搜索词(全是空白也算)返回 null,表示还在看当前分类。只搜 ITEMS 里的设置项,不搜 mod。
export function searchGroups(query) {
  const q = String(query ?? "").trim().toLowerCase();
  if (!q) return null;
  const hit = (key) => {
    const item = ITEM[key];
    return `${item.title} ${item.note ?? ""}`.toLowerCase().includes(q);
  };
  return ["side", "tabs", "resume"]
    .flatMap((page) => groupsOf(page))
    .map((group) => ({ ...group, items: group.items.filter(hit) }))
    .filter((group) => group.items.length > 0);
}

// 搜索命中了多少项。
export const countItems = (groups) => groups.reduce((n, g) => n + g.items.length, 0);

// ── 和默认值不同 ──────────────────────────────────────────────────────────

export const isChanged = (p, key) => p[key] !== DEFAULTS[key];

// 24 项设置里和默认值不同的数量(和在哪一页无关)。
export const changedCount = (p) => ITEMS.reduce((n, item) => n + (isChanged(p, item.key) ? 1 : 0), 0);

// 数值项显示用的数:步长小于 1 的保留一位小数。
export const numberText = (item, value) => (item.step < 1 ? value.toFixed(1) : String(value));
