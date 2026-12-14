// 标签行放置估算的单测:node --test mods/hanfang-sidebar/test/
import { test } from "node:test";
import assert from "node:assert/strict";
import { chipWidth, fitTags, textWidth } from "../tagfit.js";

const user = (name) => ({ value: name, label: name, kind: "user" });

test("宽度估算:英文数字 0.6 个字号,全角字 1 个字号,再加内边距", () => {
  assert.equal(textWidth("qh1"), 18);
  assert.equal(textWidth("中文"), 20);
  assert.equal(textWidth("a中"), 16);
  assert.equal(textWidth(null), 0);
  assert.equal(chipWidth(user("maas")), 10 + 24);
  assert.equal(chipWidth({ value: "x", kind: "machine" }), 12 + 6);
  assert.equal(chipWidth({ value: "x", kind: "space" }), 12 + 6);
});

test("全放得下时一个不少", () => {
  const tags = [user("maas"), user("qh1"), user("gpu")];
  assert.equal(fitTags(tags, 34 + 3 + 28 + 3 + 28), 3, "正好放下");
  assert.equal(fitTags(tags, 1000), 3);
  assert.equal(fitTags([], 0), 0);
  assert.equal(fitTags(null, 100), 0);
});

test("放不下时给「+N」留位置,其余折进去", () => {
  // 宽度分别是 34、28、28、70;「+N」是 12
  const tags = [user("maas"), user("qh1"), user("gpu"), user("长名字的标签")];
  assert.equal(fitTags(tags, 34 + 3 + 28 + 3 + 28 + 3 + 12), 3, "3 个加「+1」正好放下");
  assert.equal(fitTags(tags, 34 + 3 + 28 + 3 + 28 + 3 + 12 - 1), 2, "差 1 像素就只放 2 个");
  assert.equal(fitTags(tags, 34 + 3 + 12), 1, "只放得下 1 个");
  assert.equal(fitTags(tags, 34 + 3 + 12 - 1), 0, "连第一个都放不下,只剩「+4」");
});

test("宽度还没量到时一个也不画", () => {
  const tags = [user("maas"), user("qh1")];
  assert.equal(fitTags(tags, 0), 0);
  assert.equal(fitTags(tags, -5), 0);
  assert.equal(fitTags(tags, undefined), 0);
});
