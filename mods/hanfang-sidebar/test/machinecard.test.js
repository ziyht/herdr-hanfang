import { test } from "node:test";
import assert from "node:assert/strict";
import { loadFolded, saveFolded, toggleFolded, reconnect, exitMessage, wrapChips, clipLines, cardHeight } from "../machinecard.js";

// 代替 herdr 的 shared / setShared:存在一个 Map 里。
const fakeIo = () => {
  const m = new Map();
  return { shared: (k) => (m.has(k) ? m.get(k) : null), setShared: (k, v) => m.set(k, v) };
};

test("折叠状态:没存过、存坏的一律当没折叠;存什么读什么", () => {
  assert.deepEqual([...loadFolded(fakeIo())], []);
  const bad = fakeIo();
  bad.setShared("hanfang.machines.folded", "maas");
  assert.deepEqual([...loadFolded(bad)], []);
  const io = fakeIo();
  saveFolded(io, new Set(["__local__", "maas"]));
  assert.deepEqual([...loadFolded(io)], ["__local__", "maas"]);
  assert.deepEqual(io.shared("hanfang.machines.folded"), ["__local__", "maas"]);
});

test("折叠状态:切换一次折叠、再切换一次展开,原来的集合不被改", () => {
  const before = new Set(["maas"]);
  const after = toggleFolded(before, "__local__");
  assert.deepEqual([...after].sort(), ["__local__", "maas"]);
  assert.deepEqual([...toggleFolded(after, "__local__")], ["maas"]);
  assert.deepEqual([...before], ["maas"]);
});

test("重连:成功时清掉 busy;失败时记下原因,两种输出的形状都认", async () => {
  const ok = await reconnect({}, "maas", { hc: async () => ({ code: 0, stdout: "", stderr: "" }) });
  assert.deepEqual(ok, { busy: false, error: null });
  const R = {};
  const bad = await reconnect(R, "maas", { hc: async () => ({ code: 1, stdout: '{"error":{"message":"ssh timeout"}}' }) });
  assert.equal(bad.busy, false);
  assert.equal(bad.error, "ssh timeout");
  const raw = await reconnect(R, "qh1", { hc: async () => ({ code: 255, stderr: "permission denied" }) });
  assert.equal(raw.error, "permission denied");
  const thrown = await reconnect(R, "x", { hc: async () => { throw new Error("boom"); } });
  assert.equal(thrown.error, "boom");
});

test("重连:正在重连的机器不重复发命令", async () => {
  let calls = 0;
  const gate = {};
  const hc = () => { calls++; return new Promise((ok) => (gate.ok = ok)); };
  const R = {};
  const first = reconnect(R, "maas", { hc });
  await reconnect(R, "maas", { hc });
  assert.equal(calls, 1);
  gate.ok({ code: 0, stdout: "", stderr: "" });
  await first;
});

test("失败说明:JSON 里的 message 优先,其次 stderr、stdout,都没有就是空串", () => {
  assert.equal(exitMessage({ stdout: '{"error":{"message":"nope"}}', stderr: "x" }), "nope");
  assert.equal(exitMessage({ stdout: "", stderr: "perm denied\n" }), "perm denied");
  assert.equal(exitMessage({ stdout: "plain", stderr: "" }), "plain");
  assert.equal(exitMessage({}), "");
});

test("标签换行:放得下就一行,放不下就另起一行;没有标签时没有行", () => {
  const t = (v) => ({ value: v, label: v, kind: "user" });
  // 每个标签宽 10 + 4×6 = 34,间距 3:一行 105 放得下 3 个(34×3 + 3×2 = 108 放不下 → 2 个)。
  const rows = wrapChips([t("abcd"), t("abcd"), t("abcd")], 105);
  assert.equal(rows.length, 2);
  assert.deepEqual(rows.map((r) => r.length), [2, 1]);
  assert.deepEqual(wrapChips([], 300), []);
  // 比一行还宽的单个标签也要画出来。
  assert.deepEqual(wrapChips([t("很长很长很长很长很长很长很长")], 10).map((r) => r.length), [1]);
});

test("备注截断:只留前 max 行,其余报数", () => {
  assert.deepEqual(clipLines(["a", "b", "c"], 2), { lines: ["a", "b"], more: 1 });
  assert.deepEqual(clipLines(["a"], 5), { lines: ["a"], more: 0 });
  assert.deepEqual(clipLines(undefined, 5), { lines: [], more: 0 });
});

test("卡片高度:内容越多越高;没有标签没有备注时也要放得下底部的按钮", () => {
  const bare = cardHeight({});
  // 实际渲染量过:上下空白 20 + 标题 22 + 5 处间距 40 + 两条分隔线 2 + 两段各一个小标题(20+5)
  //   + 两行提示文字(各约 22)+ 底部按钮 22 = 200,高度不能少于这个数。
  assert.ok(bare >= 200, `空卡片高度 ${bare} 太矮`);
  assert.ok(cardHeight({ tagRows: 2 }) > cardHeight({ tagRows: 1 }));
  assert.ok(cardHeight({ noteLines: 6 }) > cardHeight({ noteLines: 2 }));
  assert.ok(cardHeight({ noteLines: 6, more: 2 }) > cardHeight({ noteLines: 6 }));
  assert.ok(cardHeight({ error: true }) > bare);
});
