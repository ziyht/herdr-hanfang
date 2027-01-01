// 机器备注:每台机器一组「名称:值」,名称和值都由用户自己定(比如 登录方式:跳板机 xxx)。
// 本模块不 import herdr:存储由调用方注入(io = { shared, setShared }),纯逻辑可以脱离 GPUI 用 node 单测。
//
// 存在 shared("hanfang.machine.notes"):{ [机器 key]: [{ name, value }, …] },机器 key 与标签的
// 一致(机器名 / 本机 "__local__")。机器从注册表里删掉后备注不跟着删(重新加回来还在)。
export const NOTES_STORE = "hanfang.machine.notes";

const NAME_MAX = 32;
const VALUE_MAX = 2000;
// 名称一行:换行、制表符压成空格。
const clip = (s, max) => String(s ?? "").replace(/[\r\n\t]+/g, " ").trim().slice(0, max);
// 值可以多行:保留换行(CRLF 归一成 LF),去掉每行首尾空白和空行。
const clipValue = (s) =>
  String(s ?? "")
    .replace(/\r\n?/g, "\n")
    .split("\n")
    .map((l) => l.trim())
    .join("\n")
    .replace(/\n{2,}/g, "\n")
    .replace(/^\n+|\n+$/g, "")
    .slice(0, VALUE_MAX);

// 整理一组备注:去首尾空白、压掉换行、两项都空的行丢掉、名称重复的留最后一条(后改的覆盖先改的)。
export function cleanNotes(list) {
  const out = [];
  for (const item of list ?? []) {
    const name = clip(item?.name, NAME_MAX);
    const value = clipValue(item?.value);
    if (!name && !value) continue;
    const at = out.findIndex((x) => x.name.toLowerCase() === name.toLowerCase());
    if (at >= 0) out.splice(at, 1);
    out.push({ name, value });
  }
  return out;
}

export function loadNotes(io) {
  return { ...(io.shared(NOTES_STORE) ?? {}) };
}

export function saveNotes(io, store) {
  const plain = Object.fromEntries(Object.entries(store).map(([k, v]) => [k, v.map(({ name, value }) => ({ name, value }))]));
  io.setShared(NOTES_STORE, plain);
}

// 读一台机器的备注(整理过的)。
export function notesOf(store, key) {
  return cleanNotes(store?.[key]);
}

// 改一台机器的备注。空数组就删掉这一项,store 里不留空壳。返回新的 store(不改原对象)。
export function setNotes(store, key, list) {
  const next = { ...store };
  const clean = cleanNotes(list);
  if (clean.length) next[key] = clean;
  else delete next[key];
  return next;
}

// 悬停提示、列表里显示用的行:「名称:值」。值有多行时,第二行起缩进对齐到值下面。
export function noteLines(list) {
  return cleanNotes(list).map((n) => {
    if (!n.value) return n.name;
    return `${n.name}:${n.value.replace(/\n/g, `\n${" ".repeat(n.name.length + 1)}`)}`;
  });
}

// 一行文字 → 一条备注:「登录方式:xxx」「登录方式：xxx」都认;没有冒号时整行当名称。
// 用于「快速添加」输入框,也用于把粘贴进来的多行文字一次拆成多条。
export function parseNoteLine(text) {
  const line = clip(text, NAME_MAX + VALUE_MAX + 4);
  const at = line.search(/[:：]/);
  if (at < 0) return { name: line, value: "" };
  return { name: clip(line.slice(0, at), NAME_MAX), value: clip(line.slice(at + 1), VALUE_MAX) };
}

export function parseNoteText(text) {
  return cleanNotes(String(text ?? "").split(/\r?\n/).filter((l) => l.trim()).map(parseNoteLine));
}
