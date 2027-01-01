// 空间里终端按工作目录分组的单测:node --test mods/hf-sidebar/test/
import { test } from "node:test";
import assert from "node:assert/strict";
import { groupPanes, dirOf, countPanes, dirKey, dirOpen, toggleDirFold, pruneDirFold, OTHER, DIR_FOLD_STORE, tipSections, middleTrim } from "../termgroups.js";

const pane = (id, cwd, tab = "t1") => ({ pane: id, cwd, tab });
// 把树压成一行一行的样子:目录名[窗格] 和缩进,方便比对。
const lines = (node, depth = 0) =>
  node.children.flatMap((c) => [
    `${" ".repeat(depth * 2)}${c.name}[${c.panes.map((p) => p.pane).join(",")}]`,
    ...lines(c, depth + 1),
  ]);

test("目录相同的窗格归一组;先后按第一个窗格原来的位置,不按字母", () => {
  const t = groupPanes([pane("a", "/w/zeta"), pane("b", "/w/alpha"), pane("c", "/w/zeta"), pane("d", "/w/alpha")]);
  assert.deepEqual(lines(t), ["zeta[a,c]", "alpha[b,d]"], "zeta 先出现,排在前面");
  assert.equal(t.single, false);
});

test("整个空间只有一个目录:只有一行图标,不带标题", () => {
  const t = groupPanes([pane("a", "/Users/me/proj"), pane("b", "/Users/me/proj")]);
  assert.equal(t.single, true);
  assert.deepEqual(t.children.map((c) => c.path), ["/Users/me/proj"]);
});

test("下坡路只有一条时不套中间层;分叉的目录是可折叠的上级组", () => {
  const flat = groupPanes([pane("a", "/Users/me/p/x"), pane("b", "/Users/me/p/y")]);
  assert.deepEqual(lines(flat), ["x[a]", "y[b]"], "只有两组,没有 Users、me、p");
  const deep = groupPanes([pane("a", "/p/src/xa"), pane("b", "/p/src/yb"), pane("c", "/p/zc")]);
  assert.deepEqual(lines(deep), ["src[]", "  xa[a]", "  yb[b]", "zc[c]"], "src 下面有两个子目录,自己是一个可折叠的上级组");
  const two = groupPanes([pane("a", "/Users/me/p/x"), pane("b", "/tmp"), pane("c", "/Users/me")]);
  assert.deepEqual(lines(two), ["me[c]", "  x[a]", "tmp[b]"], "家目录自己的终端是一组,它的子目录在下一层;不出现 Users 这种空壳");
  const mixed = groupPanes([pane("p", "/w/a"), pane("q", "/w/a/x"), pane("r", "/w/b")]);
  assert.deepEqual(lines(mixed), ["a[p]", "  x[q]", "b[r]"], "a 自己有终端、下面还有子目录");
});

test("/tmp 和 /private/tmp 算同一个目录", () => {
  assert.equal(dirOf(pane("a", "/private/tmp/x")), "/tmp/x");
  assert.equal(groupPanes([pane("a", "/tmp"), pane("b", "/private/tmp")]).single, true);
});

test("没有目录的窗格归最后一组「其他」;全是这种窗格时也只有一行", () => {
  const t = groupPanes([pane("a", undefined), pane("b", "/w/p"), pane("c", ""), pane("d")]);
  assert.deepEqual(lines(t), ["p[b]", `${OTHER}[a,c,d]`]);
  assert.equal(groupPanes([pane("a"), pane("b")]).single, false);
  assert.equal(countPanes(t), 4);
});

test("终端换了目录就跟着换组", () => {
  const before = groupPanes([pane("a", "/w/src"), pane("b", "/w/src")]);
  assert.equal(before.single, true);
  const after = groupPanes([pane("a", "/w/src"), pane("b", "/w/docs")]);
  assert.deepEqual(lines(after), ["src[a]", "docs[b]"]);
});

test("折叠状态:没记过的最上层展开、深层折叠;记过的照记着的来", () => {
  const top = dirKey("sp1", "/w/src"), sub = dirKey("sp1", "/w/src/x");
  const state = {};
  assert.equal(dirOpen(state, top, 0), true);
  assert.equal(dirOpen(state, sub, 1), false);
  const next = toggleDirFold(state, sub, false);
  assert.equal(dirOpen(next, sub, 1), true, "翻转后展开");
  assert.equal(dirOpen(state, sub, 1), false, "原来的对象没被改");
  assert.equal("sub" in next, false);
});

test("折叠状态:空间没了,它的记录跟着删", () => {
  const state = { "sp1|/a": true, "sp1|/b": false, "sp2|/a": true };
  assert.deepEqual(pruneDirFold(state, new Set(["sp1"])), { "sp1|/a": true, "sp1|/b": false });
  assert.equal(pruneDirFold(state, new Set(["sp1", "sp2"])), null, "没有多余的就不用写");
  assert.equal(typeof DIR_FOLD_STORE, "string");
});

const ids = (sections) => sections.map((x) => [x.dir, x.items.map((p) => p.pane).join(",")]);

test("悬停清单:按图标区的先后分几段,每段带目录名;「其他」在最后", () => {
  const ps = [pane("a", "/w/alpha"), pane("b"), pane("c", "/w/beta"), pane("d", "/w/alpha")];
  const root = groupPanes(ps);
  assert.deepEqual(ids(tipSections(root, new Set(ps))), [["/w/alpha", "a,d"], ["/w/beta", "c"], [OTHER, "b"]]);
});

test("悬停清单:单目录不显示目录名;只列 want 里有的窗格", () => {
  const ps = [pane("a", "/w/p"), pane("b", "/w/p")];
  assert.deepEqual(ids(tipSections(groupPanes(ps), new Set(ps))), [[null, "a,b"]]);
  const two = [pane("a", "/w/p"), pane("c", "/w/q")];
  assert.deepEqual(ids(tipSections(groupPanes(two), new Set(two.slice(0, 1)))), [["/w/p", "a"]], "空着的组不列");
});

test("悬停清单:上级目录自己的终端排在它的子目录前面;分组折叠与否不影响清单", () => {
  const ps = [pane("p", "/w/a"), pane("q", "/w/a/x"), pane("r", "/w/a/y")];
  const sections = tipSections(groupPanes(ps), new Set(ps));
  assert.deepEqual(ids(sections), [["/w/a", "p"], ["/w/a/x", "q"], ["/w/a/y", "r"]], "三个都列出来");
  assert.deepEqual(ids(tipSections(groupPanes(ps), new Set(ps))), ids(sections), "再看一次还是全部(折叠状态不参与)");
});

test("middleTrim:目录名过长按中间省略", () => {
  assert.equal(middleTrim("/Users/me/short"), "/Users/me/short", "不长就不动");
  const long = "/Users/ziyht/projects/paratera/k8s/maas-qh1-qh-h200/deep";
  const cut = middleTrim(long, 30);
  assert.ok(cut.length <= 30 && cut.includes("…"), cut);
  assert.ok(long.startsWith(cut.slice(0, cut.indexOf("…"))) && long.endsWith(cut.slice(cut.indexOf("…") + 1)), "两头都还是原来的开头和结尾");
  assert.equal(middleTrim("", 10), "");
  assert.equal(middleTrim(null, 10), "");
  assert.equal(middleTrim("中文目录名字很长很长很长很长很长", 10).length, 10, "中文按字数算");
});
