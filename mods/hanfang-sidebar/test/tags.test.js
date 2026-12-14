// 标签纯逻辑的单测:node --test mods/hanfang-sidebar/test/
// 不碰 GPUI:shared/setShared 用一个内存 map 注入。
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  effectiveTags, matches, matchesUnder, parseTagInput, pruneOrphans, setUserTags, allTagNames,
} from "../tags.js";

const io = () => {
  const map = new Map();
  return { shared: (k) => map.get(k), setShared: (k, v) => map.set(k, v) };
};

// 三级夹具:机器 cpu210 → 空间 maas → 终端 cpu210/t7;本机另有一条。
const ctx = {
  machines: [{ name: "cpu210" }, { name: null }],
  spaces: [{ id: "sp1", name: "maas", machine: "cpu210" }, { id: "sp2", name: "local", machine: null }],
  panes: [{ terminal: "cpu210/t7", tab: "tb1", space: "sp1" }, { terminal: "t1h", tab: "tb2", space: "sp2" }],
};
const store = {
  machine: { cpu210: ["prod", "客户A"] },
  space: { sp1: ["长期"] },
  term: { "cpu210/t7": ["跑批"] },
};

test("继承:终端拿到 机器+空间+自己 三层标签,顺序为自己的在前", () => {
  const tags = effectiveTags(store, "term", "cpu210/t7", ctx);
  assert.deepEqual(tags.map((t) => t.value), [
    "跑批",
    "space:maas", "长期",
    "machine:cpu210", "prod", "客户A",
  ]);
  // 自动标签带裸名 label,用户标签 label 就是 value
  assert.equal(tags.find((t) => t.value === "space:maas").label, "maas");
  assert.equal(tags.find((t) => t.value === "machine:cpu210").label, "cpu210");
  // 继承来的带 inherited 标记
  assert.equal(tags.find((t) => t.value === "prod").inherited, true);
  assert.equal(tags.find((t) => t.value === "跑批").inherited, undefined);
});

test("继承:机器标签改了,空间/终端立即跟着变(算出来,不存储)", () => {
  const next = setUserTags(store, "machine", "cpu210", ["prod", "新标签"]);
  const tags = effectiveTags(next, "space", "sp1", ctx).map((t) => t.value);
  assert.ok(tags.includes("新标签"));
  assert.ok(!tags.includes("客户A"));
});

test("断链:终端找不到 pane / 空间找不到机器时,只用自己那层,不报错", () => {
  const tags = effectiveTags(store, "term", "不存在的/t9", ctx);
  assert.deepEqual(tags, []);
  const s2 = effectiveTags(store, "space", "sp2", ctx).map((t) => t.value);
  // sp2.machine=null → parent 是 __local__,继承本机的自动标签 machine:本机
  assert.deepEqual(s2, ["space:local", "machine:本机"]);
});

test("去重:子层手动打了和上层一样的标签,只出现一次", () => {
  const next = { ...store, space: { ...store.space, sp1: ["长期", "prod"] } };
  const tags = effectiveTags(next, "space", "sp1", ctx).map((t) => t.value);
  assert.equal(tags.filter((v) => v === "prod").length, 1);
});

test("setUserTags:空数组删掉 key,而不是留个空列表", () => {
  const next = setUserTags(store, "term", "cpu210/t7", []);
  assert.equal("cpu210/t7" in next.term, false);
  assert.deepEqual(next.space, store.space); // 别的层不动
});

test("parseTagInput:中英文逗号/换行分隔,去重、丢非法", () => {
  // 空格不是分隔符:含空格的项非法,整体丢弃(标签不含空格)
  assert.deepEqual(parseTagInput("a, b,c，a\n中文 标签"), ["a", "b", "c"]);
  assert.deepEqual(parseTagInput("  , ,, "), []);
  assert.deepEqual(parseTagInput("带空格 的"), []);
  const long = "x".repeat(33);
  assert.deepEqual(parseTagInput(long), []); // 超长丢弃
});

test("matches:多标签 AND,大小写不敏感;空筛选全通过", () => {
  const tags = effectiveTags(store, "term", "cpu210/t7", ctx);
  assert.equal(matches(tags, []), true);
  assert.equal(matches(tags, ["prod"]), true);
  assert.equal(matches(tags, ["PROD", "跑批"]), true);
  assert.equal(matches(tags, ["prod", "不存在"]), false);
  assert.equal(matches(tags, ["Machine:CPU210"]), true); // 自动标签也能筛
});

test("matchesUnder:空间已满足的筛选值不用终端重复满足;剩下的要终端自己有", () => {
  // 空间 sp1 的有效标签(含从机器继承的):space:maas、长期、machine:cpu210、prod、客户A
  const space = effectiveTags(store, "space", "sp1", ctx);
  // 没打标签的终端:own 只有继承来的之外什么都没有时,也用空数组表示「只有自己的」
  const plain = [];
  const batch = [{ value: "跑批", label: "跑批", kind: "user" }];
  // 按机器 / 空间的标签筛:空间已经满足,下面的终端照常显示
  assert.equal(matchesUnder(space, plain, ["prod"]), true);
  assert.equal(matchesUnder(space, plain, ["长期"]), true);
  assert.equal(matchesUnder(space, plain, ["PROD", "客户a"]), true); // 大小写不敏感
  // 筛选里有空间没有、终端才有的标签:只留带这个标签的终端
  assert.equal(matchesUnder(space, plain, ["prod", "跑批"]), false);
  assert.equal(matchesUnder(space, batch, ["prod", "跑批"]), true);
  assert.equal(matchesUnder(space, batch, ["跑批"]), true);
  // 空间自己都不满足的筛选值,终端有也算
  assert.equal(matchesUnder([], batch, ["跑批"]), true);
  // 空筛选全通过;上层传 null 也不报错
  assert.equal(matchesUnder(null, plain, []), true);
  assert.equal(matchesUnder(null, plain, ["prod"]), false);
});

test("pruneOrphans:删掉已消失的空间/机器/终端;没变化返回 null", () => {
  // 挂了孤儿:机器 gone、空间 sp9、终端 t9 都已不在 ctx 里
  const dirty = {
    machine: { cpu210: ["prod"], gone: ["x"], __local__: ["本机标签"] },
    space: { sp1: ["长期"], sp9: ["孤儿"] },
    term: { "cpu210/t7": ["跑批"], t9: ["孤儿"] },
  };
  assert.deepEqual(pruneOrphans(dirty, ctx), {
    machine: { cpu210: ["prod"], __local__: ["本机标签"] }, // 本机永远保留
    space: { sp1: ["长期"] },
    term: { "cpu210/t7": ["跑批"] },
  });
  // 已经干净 → null(调用方据此跳过写入)
  assert.equal(pruneOrphans(store, ctx), null);
});

test("allTagNames:汇总已有标签 + 机器名/空间名,排序去重", () => {
  const names = allTagNames(store, ctx);
  for (const n of ["prod", "客户A", "长期", "跑批", "cpu210", "maas"]) assert.ok(names.includes(n), n);
});
