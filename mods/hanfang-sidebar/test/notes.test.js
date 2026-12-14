// 机器备注纯逻辑的单测:node --test mods/hanfang-sidebar/test/
import { test } from "node:test";
import assert from "node:assert/strict";
import { cleanNotes, loadNotes, saveNotes, notesOf, setNotes, noteLines, parseNoteLine, parseNoteText } from "../notes.js";

const io = () => {
  const map = new Map();
  return { shared: (k) => map.get(k), setShared: (k, v) => map.set(k, v) };
};

test("整理:空白丢掉、值里的换行压成空格、同名留最后一条", () => {
  assert.deepEqual(
    cleanNotes([{ name: " 登录方式 ", value: " 跳板机\nxxx " }, { name: " ", value: "" }, { name: "备注", value: null }, { name: "登录方式", value: "直连" }, null]),
    [{ name: "备注", value: "" }, { name: "登录方式", value: "直连" }],
  );
  assert.equal(cleanNotes([{ name: "x".repeat(100), value: "y".repeat(500) }])[0].name.length, 32);
  assert.equal(cleanNotes([{ name: "x", value: "y".repeat(500) }])[0].value.length, 500, "值可以很长");
});

test("存取:每台机器一组,清空就把这一项删掉", () => {
  const x = io();
  let store = loadNotes(x);
  store = setNotes(store, "cpu210", [{ name: "登录方式", value: "跳板机" }]);
  store = setNotes(store, "__local__", [{ name: "用途", value: "开发机" }]);
  saveNotes(x, store);
  assert.deepEqual(notesOf(loadNotes(x), "cpu210"), [{ name: "登录方式", value: "跳板机" }]);
  assert.deepEqual(Object.keys(loadNotes(x)).sort(), ["__local__", "cpu210"]);
  store = setNotes(store, "__local__", [{ name: " ", value: "" }]);
  assert.deepEqual(Object.keys(store), ["cpu210"]);
  assert.deepEqual(notesOf(store, "没加过的机器"), []);
});

test("显示行:「名称:值」,没有值的只显示名称", () => {
  assert.deepEqual(
    noteLines([{ name: "登录方式", value: "跳板机" }, { name: "GPU", value: "" }]),
    ["登录方式:跳板机", "GPU"],
  );
});

test("一行文字 → 一条备注:中英文冒号都认,值里的冒号保留", () => {
  assert.deepEqual(parseNoteLine("登录方式: ssh -J jump@1.2.3.4"), { name: "登录方式", value: "ssh -J jump@1.2.3.4" });
  assert.deepEqual(parseNoteLine("登录方式：跳板机"), { name: "登录方式", value: "跳板机" });
  assert.deepEqual(parseNoteLine("http://a:b"), { name: "http", value: "//a:b" }, "第一个冒号就是分隔");
  assert.deepEqual(parseNoteLine("只有名称"), { name: "只有名称", value: "" });
  assert.deepEqual(parseNoteLine("   "), { name: "", value: "" });
});

test("多行文字 → 多条备注:空行跳过、同名覆盖", () => {
  assert.deepEqual(
    parseNoteText("登录方式: 跳板机\n\nGPU:8 卡\n登录方式:直连\n"),
    [{ name: "GPU", value: "8 卡" }, { name: "登录方式", value: "直连" }],
  );
});

test("多行值:换行保留,空行压掉,悬停提示里续行缩进", () => {
  const v = cleanNotes([{ name: "登录方式", value: "  第一行 \r\n \n  第二行  \n\n" }])[0].value;
  assert.equal(v, "第一行\n第二行");
  assert.deepEqual(noteLines([{ name: "GPU", value: v }]), ["GPU:第一行\n    第二行"]);
  assert.equal(cleanNotes([{ name: "x", value: "a\n".repeat(3000) }])[0].value.length, 2000);
  // 名称仍然是一行
  assert.equal(cleanNotes([{ name: "a\nb", value: "" }])[0].name, "a b");
});

