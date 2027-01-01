// 侧栏 Agents 列表里一行叫什么。纯逻辑,不 import herdr,可以单测(test/title.test.js)。
// 和 hanfang-tabs/title.js 是同一套规则,改一边要改另一边。
//
// Herdr 给没起名的标签的名字就是序号(见 herdr.d.ts 的 TabInfo.name),所以只看 tab.name
// 时,跑着 agent 的标签也只显示「1」「2」。agent 其实会把会话标题写进终端标题(窗格的 title),
// 这里把它拿出来用;取不到可用的标题就还是显示序号。
//
// tab : TabInfo(name, named, …);ps : panes()(窗格列表)。都由调用方传入。

// 和侧栏 Agents 列表同一个挑法:先找跑着 agent 的窗格,其次是焦点所在的,最后是第一个。
export function leadPane(tab, ps = []) {
  const mine = ps.filter((p) => p.tab === tab.id && p.terminal);
  return mine.find((p) => p.program?.agent) ?? mine.find((p) => p.focused) ?? mine[0] ?? null;
}

// 拿掉标题前面的装饰:omp 的「π > 」、开头的图标和符号。
export function cleanTitle(title) {
  return String(title ?? "")
    .replace(/^π\s*>\s*/u, "")
    .replace(/^[^\p{L}\p{N}]+/u, "")
    .trim();
}

const fold = (s) => String(s ?? "").toLowerCase().replace(/[\s-_]+/g, "");

// 这个终端标题能不能当标签的名字。路径、user@host、agent 的默认名字(pi 的「π - 用户名」、
// 「Claude Code」)和窗格自己的终端地址都不算:它们说的是「哪个程序」,不是「在做什么」。
// own:不该当标题的其它叫法,这里传窗格的终端地址(t41 这样的)。
export function usableTitle(title, program, own = []) {
  const raw = String(title ?? "").trim();
  const clean = cleanTitle(raw);
  if (!clean) return false;
  // 没跑 agent 的终端,有的窗格标题就是它的终端地址。
  if (own.some((o) => o && fold(o) === fold(clean))) return false;
  if (/^π\s*-/u.test(raw)) return false;
  // 路径要看清理前的样子:「~/x」「/tmp/x」「C:\x」开头的符号会在清理时被拿掉。
  if (/^[~/]|^[A-Za-z]:[\\/]/.test(raw)) return false;
  if (clean.includes("@") || raw.includes("@")) return false;
  const want = fold(clean);
  for (const name of [program?.name, program?.key, "agent"]) {
    if (name && fold(name) === want) return false;
  }
  return true;
}

// 标签显示的名字。有人起过的名字(tab.rename、tab.new {name})永远优先;
// 其次是里面 agent 的会话标题;都没有就是 Herdr 给的序号。
// sessionTitle = false 时(汉坊配置页关掉「没起名的标签显示会话标题」)没起名的标签只显示序号。
export function tabLabel(tab, ps = [], sessionTitle = true) {
  if (tab.named) return tab.name;
  const lead = sessionTitle ? leadPane(tab, ps) : null;
  if (lead && usableTitle(lead.title, lead.program, [lead.terminal])) return cleanTitle(lead.title);
  return tab.name;
}
