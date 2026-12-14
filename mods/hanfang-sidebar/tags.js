// 标签:机器 / 空间 / 终端三级,各自的用户标签存在 shared("hanfang.tags"),
// 下层按「自己的 ∪ 上层的有效标签」计算继承(算出来,不落盘,所以上层一改下层立即生效)。
// 本模块不 import herdr:上下文与存储由调用方注入(io = { shared, setShared }),
// 纯逻辑可以脱离 GPUI 用 node 单测。
//
// 一个标签是 { value, label, kind }:value 带类型前缀用于筛选和去重,label 是给人看的
// 裸名(机器/空间标签显示时不带前缀,靠药丸形状区分),kind 决定药丸形状:
//   machine  实心胶囊   space  描边胶囊   user  圆角小矩形
// 自动标签只读、不可删;用户标签存在 store[kind][key] 里,key 分别是
// 机器名(本机 "__local__")/ space.id / terminal 地址。

export const TAG_STORE = "hanfang.tags";
export const TAG_FILTER = "hanfang.tags.filter";
const LOCAL = "__local__";

// 标签字符合法性:中文、字母数字、下划线、点、横线、冒号;最长 32。
const VALID = /^[\w\u4e00-\u9fa5.:-]{1,32}$/u;

const norm = (s) => String(s ?? "").trim().toLowerCase();

function unique(list) {
  const seen = new Set();
  const out = [];
  for (const tag of list) {
    const k = norm(tag.value);
    if (!k || seen.has(k)) continue;
    seen.add(k);
    out.push(tag);
  }
  return out;
}

// 空间 / 终端 → 上层的 { kind, key }。拿不到(空间断连、终端已关)就返回 null,
// 有效标签退化为只有自己的,不报错。
export function parentOf(kind, key, ctx) {
  ctx = ctx ?? {};
  if (kind === "machine") return null;
  if (kind === "space") {
    const s = (ctx.spaces ?? []).find((x) => x.id === key);
    return { kind: "machine", key: s?.machine ?? LOCAL };
  }
  if (kind === "term") {
    const p = (ctx.panes ?? []).find((x) => x.terminal === key);
    if (!p) return null;
    return { kind: "space", key: p.tab ? (p.space ?? null) : null };
  }
  return null;
}

// 自动标签:机器和空间各一条,显示裸名。终端不生成自动标签(每条都有,纯噪音)。
export function autoTags(kind, key, ctx) {
  ctx = ctx ?? {};
  if (kind === "machine") {
    const name = key === LOCAL ? "本机" : key;
    return [{ value: `machine:${name}`, label: name, kind: "machine", auto: true }];
  }
  if (kind === "space") {
    const s = (ctx.spaces ?? []).find((x) => x.id === key);
    if (!s) return [];
    return [{ value: `space:${s.name}`, label: s.name, kind: "space", auto: true }];
  }
  return [];
}

export function loadTags(io) {
  const raw = io.shared(TAG_STORE);
  return {
    machine: { ...(raw?.machine ?? {}) },
    space: { ...(raw?.space ?? {}) },
    term: { ...(raw?.term ?? {}) },
  };
}

export function saveTags(io, store) {
  io.setShared(TAG_STORE, {
    machine: { ...store.machine },
    space: { ...store.space },
    term: { ...store.term },
  });
}

export function setUserTags(store, kind, key, tags) {
  const next = { machine: { ...store.machine }, space: { ...store.space }, term: { ...store.term } };
  const clean = unique((tags ?? []).map((value) => ({ value, label: value, kind: "user" })));
  if (clean.length) next[kind][key] = clean.map((t) => t.value);
  else delete next[kind][key];
  return next;
}

// 用户标签(不含自动、不含继承):药丸区直接显示的那些。
export function userTags(store, kind, key) {
  return (store?.[kind]?.[key] ?? []).map((value) => ({ value, label: value, kind: "user" }));
}

// 有效标签 = 自动 + 自己的用户 + 上层的有效标签。自己的在前,继承的在后。
export function effectiveTags(store, kind, key, ctx) {
  const own = unique([
    ...autoTags(kind, key, ctx),
    ...userTags(store, kind, key),
  ]);
  const parent = parentOf(kind, key, ctx);
  if (!parent) return own;
  const inherited = effectiveTags(store, parent.kind, parent.key, ctx).map((t) => ({ ...t, inherited: true }));
  return unique([...own, ...inherited]);
}

// 筛选:多个标签之间 AND;大小写不敏感。filter 是 value 数组。
export function matches(tags, filter) {
  const want = (filter ?? []).map(norm).filter(Boolean);
  if (!want.length) return true;
  const have = new Set(tags.map((t) => norm(t.value)));
  return want.every((f) => have.has(f));
}

// 筛选时一个下层条目(终端)显示不显示:上层(它所在的空间)已经满足的筛选值,不用终端再满足一遍,
// 终端只需补上空间没有的那些。按机器或空间的标签筛选时,下面的终端照常显示;
// 筛选里有终端才有的标签时,才只留下带这个标签的终端。
export function matchesUnder(parentTags, ownTags, filter) {
  const covered = new Set((parentTags ?? []).map((t) => norm(t.value)));
  const rest = (filter ?? []).filter((f) => !covered.has(norm(f)));
  return matches(ownTags ?? [], rest);
}

// 输入解析:「a, b,c」→ 去重、校验后的 value 数组;非法项静默丢弃。
export function parseTagInput(text) {
  return [...new Set(
    String(text ?? "")
      .split(/[,，\n]/)
      .map((s) => s.trim())
      .filter((s) => s && VALID.test(s)),
  )];
}

// 建议列表:当前所有已存在的标签名(跨三级去重),输入时用来避免同义不同写法。
export function allTagNames(store, ctx) {
  const out = new Set();
  for (const kind of ["machine", "space", "term"]) {
    for (const tags of Object.values(store?.[kind] ?? {})) {
      for (const value of tags ?? []) out.add(value);
    }
  }
  for (const s of ctx?.spaces ?? []) {
    if (s?.name) out.add(s.name);
  }
  for (const m of ctx?.machines ?? []) {
    if (m?.name) out.add(m.name);
  }
  return [...out].sort((a, b) => a.localeCompare(b));
}

// 孤儿清理:空间没了 / 机器没了 / 终端关了,对应标签删掉。返回 null 表示没变化。
export function pruneOrphans(store, ctx) {
  const spaces = new Set((ctx?.spaces ?? []).map((s) => s.id));
  const machines = new Set((ctx?.machines ?? []).filter((m) => m.name).map((m) => m.name));
  machines.add(LOCAL);
  const terms = new Set((ctx?.panes ?? []).filter((p) => p.terminal).map((p) => p.terminal));
  const keep = (map, live) => Object.fromEntries(Object.entries(map ?? {}).filter(([k]) => live.has(k)));
  const next = {
    machine: keep(store.machine, machines),
    space: keep(store.space, spaces),
    term: keep(store.term, terms),
  };
  const same = ["machine", "space", "term"].every((k) => JSON.stringify(next[k]) === JSON.stringify(store[k] ?? {}));
  return same ? null : next;
}

// 筛选持久化:筛选条选中了哪些 value。
export function loadFilter(io) {
  return io.shared(TAG_FILTER) ?? [];
}

export function saveFilter(io, filter) {
  io.setShared(TAG_FILTER, [...filter]);
}
