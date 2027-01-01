// 机器卡片(右键机器头弹出的「当前状态 + 操作」)的纯逻辑,轨道的机器头也用这里的共享状态。
// 本模块不 import herdr:存储和命令由调用方注入,可以用 node 单测(test/machinecard.test.js)。
import { chipWidth, textWidth } from "./tagfit.js";

// ── 折叠状态 ────────────────────────────────────────────────────────────────
// 折叠的机器存在 shared("hanfang.machines.folded"),是机器 key 的数组。
// 轨道自己不独占这份状态:机器卡片(弹层)里也能折叠/展开。不用 localStorage:弹层和侧栏
// 各有各的存储,弹层里写了侧栏读不到;shared 两边是同一份(标签、备注、筛选都存在这里)。
// io = { shared, setShared }。
export const FOLD_STORE = "hanfang.machines.folded";

export function loadFolded(io) {
  const v = io.shared(FOLD_STORE);
  return new Set(Array.isArray(v) ? v.map(String) : []);
}

export function saveFolded(io, keys) {
  // 存的时候排个序:同一组机器每次写出来的内容一样,方便比对。
  io.setShared(FOLD_STORE, [...keys].map(String).sort());
}

// 切换一台机器的折叠状态,返回切换后的完整集合(不改传进来的集合)。
export function toggleFolded(keys, key) {
  const next = new Set(keys);
  if (!next.delete(key)) next.add(key);
  return next;
}

// ── 重连状态 ────────────────────────────────────────────────────────────────
// 按机器名记 { busy, error }。模块级、不持久化:轨道的「重连」按钮和机器卡片共用一份,
// 一边点了另一边立刻显示「重连中…」。
export const RECONN = {};

// 触发一次登录(hc machine login <机器名>)。busy 时不重复发。失败时把原因写进 error,不抛出。
export async function reconnect(RECONN, name, { hc }) {
  const st = (RECONN[name] ??= { busy: false, error: null });
  if (st.busy) return st;
  st.busy = true;
  st.error = null;
  try {
    const r = await hc(["machine", "login", name]);
    if (r.code !== 0) throw new Error(exitMessage(r) || "连接失败");
    st.busy = false;
  } catch (e) {
    st.busy = false;
    st.error = String(e.message ?? e);
  }
  return st;
}

// 命令失败的说明:优先取输出里的 JSON error.message,其次是 stderr、stdout。
export function exitMessage(r) {
  let msg = "";
  try {
    msg = JSON.parse(r.stdout || r.stderr).error?.message;
  } catch {}
  return String(msg || r.stderr || r.stdout || "").trim();
}

// ── 卡片内容 ────────────────────────────────────────────────────────────────
// 标签在卡片里自动换行:按估算宽度一行行分好。room 是一行的可用宽度。
export function wrapChips(tags, room, { gap = 3 } = {}) {
  const rows = [[]];
  let used = 0;
  for (const tag of tags ?? []) {
    const w = (rows.at(-1).length ? gap : 0) + chipWidth(tag);
    if (rows.at(-1).length && used + w > room) {
      rows.push([tag]);
      used = chipWidth(tag);
    } else {
      rows.at(-1).push(tag);
      used += w;
    }
  }
  return rows[0].length ? rows : [];
}

// 备注只显示前 max 行,多出来的报个数(编辑弹层里能看全)。
export function clipLines(lines, max) {
  const shown = (lines ?? []).slice(0, max);
  return { lines: shown, more: Math.max(0, (lines ?? []).length - shown.length) };
}

// 卡片弹层的高度估算(单位 px,与 views/machine-card.js 的排版对应,大小照实际渲染量过)。
// 弹层的高度要事先给定,所以要估得偏大一点:估大了卡片下面是透明的看不出来,估小了底部按钮会被裁掉。
// 卡片根节点不铺底色,底色画在里面的卡片上,所以多给的高度不会显示成一块空白。
export function cardHeight({ tagRows = 0, noteLines = 0, more = 0, error = false } = {}) {
  const PAD = 20; // 卡片上下内边距
  const HEADER = 22; // 标题行
  const GAP = 8; // 各段之间的间距,共 5 处
  const RULE = 2; // 两条分隔线
  const ACTIONS = 22; // 底部按钮
  const TITLE = 20 + 5; // 一段的小标题和它下面的间距
  const ROW = 22; // 一行字:标签行、备注行、「还没有…」都按这个算
  const SLACK = 10; // 余量
  const stack = (n, gap) => (n > 0 ? n * ROW + (n - 1) * gap : ROW);
  const tags = TITLE + stack(tagRows, 5);
  const notes = TITLE + stack(noteLines, 1) + (more > 0 ? 5 + ROW : 0);
  return PAD + HEADER + 5 * GAP + RULE + ACTIONS + tags + notes + SLACK + (error ? GAP + ROW : 0);
}
