import { test } from "node:test";
import assert from "node:assert/strict";
import { DEFAULTS, ITEMS, ITEM, itemDim } from "../prefs.js";
import { GROUPS, OTHER_GROUPS, PAGES, groupsOf, dimCauses, dimReason, searchGroups, countItems, isChanged, changedCount, numberText } from "../layout.js";

const D = { ...DEFAULTS };
const dimItems = ITEMS.filter((item) => item.dim);

// —— 分组 ——
test("侧栏的 21 项分成 7 组,次序和组里的次序按版面来", () => {
  assert.deepEqual(
    GROUPS.map((g) => [g.id, g.name, g.items]),
    [
      ["tip", "悬停清单", ["sb15HoverTip", "sb16Delay", "sb17TipSections", "sb16Open", "sb16Close"]],
      ["icon", "终端图标", ["sb11Pulse", "sb12KeepIcon", "sb13ContextBar", "sb25SplitFrame"]],
      ["dir", "目录与分支", ["sb18GroupDirs", "sb21Branch", "sb22Mode", "sb22Sec"]],
      ["tag", "标签与便签", ["sb1TagBar", "sb6NoteIcon"]],
      ["card", "空间卡片", ["sb36Gap", "sb36Radius", "sb36Title"]],
      ["low", "下半部", ["sb26Agents", "sb27Handle"]],
      ["sound", "声音", ["sb14HermesSound"]],
    ],
  );
  assert.equal(countItems(GROUPS), 21);
});

test("24 项设置每一项恰好出现在一页的一张卡片里,侧栏页只收侧栏的项", () => {
  const seen = ["side", "tabs", "resume"].flatMap((page) => groupsOf(page).flatMap((g) => g.items));
  assert.deepEqual([...seen].sort(), ITEMS.map((i) => i.key).sort());
  assert.equal(new Set(seen).size, ITEMS.length);
  for (const g of groupsOf("side")) for (const key of g.items) assert.equal(ITEM[key].section, "sidebar", key);
  assert.deepEqual(groupsOf("tabs").flatMap((g) => g.items), ["tb2SessionTitle"]);
  assert.deepEqual(groupsOf("resume").flatMap((g) => g.items), ["rs2NotifyOk", "rs3NotifyFail"]);
  assert.deepEqual(groupsOf("mods"), []);
});

test("左栏四个分类,顺序是 侧栏、标签栏、会话恢复、mods", () => {
  assert.deepEqual(PAGES.map((p) => p.title), ["侧栏", "标签栏", "会话恢复", "mods"]);
});

test("每张卡片都有摘要,默认设置下每张都能写出一句", () => {
  for (const g of [...GROUPS, ...OTHER_GROUPS.tabs, ...OTHER_GROUPS.resume]) assert.ok(g.sum(D).length > 0, g.id);
  assert.equal(groupsOf("side")[0].sum(D), "固定 0.1 秒弹出,0.3 秒关闭");
});

// —— 摘要 ——
test("悬停清单的摘要跟着延迟开关走", () => {
  const sum = groupsOf("side")[0].sum;
  assert.equal(sum({ ...D, sb16Delay: true }), "弹出前 0.1 秒,关闭前 0.3 秒");
  assert.equal(sum({ ...D, sb16Delay: true, sb16Open: 0.5, sb16Close: 1.2 }), "弹出前 0.5 秒,关闭前 1.2 秒");
  assert.equal(sum({ ...D, sb16Open: 2, sb16Close: 3 }), "固定 0.1 秒弹出,0.3 秒关闭");
  assert.equal(sum({ ...D, sb15HoverTip: false }), "清单已关闭");
});

test("终端图标的摘要列出开着的几样", () => {
  const sum = groupsOf("side")[1].sum;
  assert.equal(sum(D), "运行中闪烁,用量线,拆分外框");
  assert.equal(sum({ ...D, sb11Pulse: false }), "运行中常亮,用量线,拆分外框");
  assert.equal(sum({ ...D, sb13ContextBar: false, sb25SplitFrame: false }), "运行中闪烁");
});

test("目录与分支的摘要用 effective 算出的间隔", () => {
  const sum = groupsOf("side")[2].sum;
  assert.equal(sum(D), "每隔 5 秒重读");
  assert.equal(sum({ ...D, sb22Sec: 30 }), "每隔 30 秒重读");
  assert.equal(sum({ ...D, sb22Mode: "new" }), "只在新目录出现时读");
  assert.equal(sum({ ...D, sb22Mode: "new", sb22Sec: 30 }), "只在新目录出现时读");
  assert.equal(sum({ ...D, sb21Branch: false }), "分支已关闭");
  assert.equal(sum({ ...D, sb21Branch: false, sb22Sec: 30 }), "分支已关闭");
});

test("标签与便签、空间卡片、下半部、声音的摘要", () => {
  const [tip, icon, dir, tag, card, low, sound] = groupsOf("side").map((g) => g.sum);
  assert.equal(tag(D), "显示筛选条,便签一直显示");
  assert.equal(tag({ ...D, sb1TagBar: false, sb6NoteIcon: "has" }), "隐藏筛选条,便签有备注时显示");
  assert.equal(tag({ ...D, sb6NoteIcon: "never" }), "显示筛选条,便签不显示");
  assert.equal(card(D), "间距 5 px,圆角 8 px,标题行高 26 px");
  assert.equal(card({ ...D, sb36Gap: 0, sb36Radius: 14, sb36Title: 40 }), "间距 0 px,圆角 14 px,标题行高 40 px");
  assert.equal(low(D), "显示 Agents 列表,把手一直显示");
  assert.equal(low({ ...D, sb27Handle: "hover" }), "显示 Agents 列表,把手鼠标移上去时");
  assert.equal(low({ ...D, sb26Agents: false }), "隐藏 Agents 列表,分隔条没有把手");
  assert.equal(sound(D), "开着");
  assert.equal(sound({ ...D, sb14HermesSound: false }), "关着");
  for (const s of [tip, icon, dir]) assert.equal(typeof s, "function");
});

test("标签栏和会话恢复两张卡片的摘要", () => {
  assert.equal(tabsSum(D), "没起名的标签显示会话标题");
  assert.equal(tabsSum({ ...D, tb2SessionTitle: false }), "没起名的标签显示序号");
  const sum = OTHER_GROUPS.resume[0].sum;
  assert.equal(sum(D), "成功的通知,失败的警告");
  assert.equal(sum({ ...D, rs2NotifyOk: false }), "失败的警告");
  assert.equal(sum({ ...D, rs2NotifyOk: false, rs3NotifyFail: false }), "成功和失败都不提示");
});
const tabsSum = (p) => OTHER_GROUPS.tabs[0].sum(p);

// —— 变暗的原因 ——
test("不变暗的项没有原因", () => {
  assert.deepEqual(dimCauses(ITEM.sb11Pulse, D), []);
  assert.equal(dimReason(ITEM.sb11Pulse, D), "");
  assert.equal(dimReason(ITEM.sb16Delay, D), "");
});

test("默认值下每一项会变暗的设置都能推出原因,原因里的改动确实让它不再变暗", () => {
  assert.equal(dimItems.length, 7);
  // 逐项把它上游的东西关掉、断掉一次,取第一个让它变暗的组合
  const states = [
    { ...D, sb15HoverTip: false },
    { ...D, sb15HoverTip: false, sb16Delay: true },
    { ...D, sb18GroupDirs: false },
    { ...D, sb26Agents: false },
    { ...D, sb21Branch: false },
    { ...D, sb22Mode: "new" },
    { ...D, sb26Agents: false, sb21Branch: false, sb15HoverTip: false, sb18GroupDirs: false },
  ];
  for (const p of states)
    for (const item of dimItems) {
      const causes = dimCauses(item, p);
      if (!itemDim(item, p)) {
        assert.deepEqual(causes, [], item.key);
        continue;
      }
      assert.ok(causes.length > 0, item.key);
      const after = { ...p };
      for (const { key, value } of causes) after[key] = value;
      assert.equal(itemDim(item, after), false, `${item.key} 照原因改完后还变暗`);
    }
});

test("只差一项时,原因写的是那一项", () => {
  assert.equal(dimReason(ITEM.sb16Delay, { ...D, sb15HoverTip: false }), "要先打开「悬停弹出终端清单」,这一项才起作用");
  assert.equal(dimReason(ITEM.sb16Open, { ...D, sb16Delay: true }), "");
  assert.equal(dimReason(ITEM.sb16Close, { ...D, sb16Delay: true, sb15HoverTip: false }), "要先打开「悬停弹出终端清单」,这一项才起作用");
  assert.equal(dimReason(ITEM.sb16Open, D), "要先打开「清单弹出和关闭的延迟」,这一项才起作用");
  assert.equal(dimReason(ITEM.sb17TipSections, { ...D, sb18GroupDirs: false }), "要先打开「终端图标按目录分组」,这一项才起作用");
  assert.equal(dimReason(ITEM.sb22Mode, { ...D, sb21Branch: false }), "要先打开「目录标题显示 git 分支」,这一项才起作用");
  assert.equal(dimReason(ITEM.sb27Handle, { ...D, sb26Agents: false }), "要先打开「下半部的 Agents 列表」,这一项才起作用");
});

test("两项都差时原因写出两项;多选一的原因写出要选的那一项", () => {
  assert.equal(dimReason(ITEM.sb16Open, { ...D, sb15HoverTip: false }), "要先打开「悬停弹出终端清单」,再打开「清单弹出和关闭的延迟」,这一项才起作用");
  assert.equal(
    dimReason(ITEM.sb17TipSections, { ...D, sb15HoverTip: false, sb18GroupDirs: false }),
    "要先打开「悬停弹出终端清单」,再打开「终端图标按目录分组」,这一项才起作用",
  );
  assert.equal(dimReason(ITEM.sb22Sec, { ...D, sb22Mode: "new" }), "要把「重读分支」选成「每隔」,这一项才起作用");
  assert.equal(
    dimReason(ITEM.sb22Sec, { ...D, sb21Branch: false, sb22Mode: "new" }),
    "要先打开「目录标题显示 git 分支」,再把「重读分支」选成「每隔」,这一项才起作用",
  );
});

test("原因跟着 prefs.js 的 dim 规则走:规则没变时原因不自己冒出来", () => {
  // 在默认值下 ,"弹出前" 的上游(悬停清单、延迟)都亮着,所以原因里不该出现任何一项
  assert.equal(dimReason(ITEM.sb16Open, { ...D, sb16Delay: true }), "");
});

// —— 搜索 ——
test("没有搜索词(或只有空白)时不搜索", () => {
  assert.equal(searchGroups(""), null);
  assert.equal(searchGroups("   "), null);
  assert.equal(searchGroups(null), null);
  assert.equal(searchGroups(undefined), null);
});

test("搜索按标题匹配:分支、圆角、延迟", () => {
  assert.deepEqual(names(searchGroups("分支")), [
    ["dir", "目录与分支", ["sb18GroupDirs", "sb21Branch", "sb22Mode"]],
  ]);
  assert.deepEqual(names(searchGroups("圆角")), [["card", "空间卡片", ["sb36Radius"]]]);
  assert.deepEqual(names(searchGroups("延迟")), [["tip", "悬停清单", ["sb16Delay"]]]);
});

test("搜索也按说明文字匹配,不分大小写,跨分类按原来的分组排列", () => {
  assert.deepEqual(names(searchGroups("git")), [["dir", "目录与分支", ["sb21Branch"]]]);
  assert.deepEqual(names(searchGroups("HERMES")), [["sound", "声音", ["sb14HermesSound"]]]);
  // 只按标题和说明文字匹配:分组名「目录与分支」不算
  assert.deepEqual(names(searchGroups("序号")), [["tabs", "标签栏", ["tb2SessionTitle"]]]);
  assert.deepEqual(searchGroups("分支").map((g) => g.id), ["dir"]);
  assert.deepEqual(names(searchGroups("通知")), [["resume", "会话恢复", ["rs2NotifyOk"]]]);
  // 「延迟」只命中标题里带这两个字的那一项;「弹出前」「关闭前」靠说明里提到的关联算不出来,所以按标题搜不到它们
  assert.equal(countItems(searchGroups("分支")), 3);
});

test("匹配不到的组不显示;什么都匹配不到就是空;不搜 mod", () => {
  // 「悬停」命中悬停清单那一组,也命中「终端图标按目录分组」的说明里的「悬停清单」
  assert.deepEqual(searchGroups("悬停").map((g) => g.id), ["tip", "dir"]);
  assert.deepEqual(searchGroups("菜单"), []);
  assert.deepEqual(searchGroups("文件面板"), []);
  assert.deepEqual(searchGroups("汉坊侧栏"), []);
});

// —— 和默认值不同 ——
test("默认设置下没有不同的项;改了几项就是几项,和在哪一页无关", () => {
  assert.equal(changedCount(D), 0);
  for (const item of ITEMS) assert.equal(isChanged(D, item.key), false, item.key);
  assert.equal(changedCount({ ...D, sb36Radius: 10 }), 1);
  assert.equal(changedCount({ ...D, sb36Radius: 10, tb2SessionTitle: false, rs3NotifyFail: false }), 3);
  assert.equal(isChanged({ ...D, sb6NoteIcon: "has" }, "sb6NoteIcon"), true);
  assert.equal(isChanged({ ...D, sb6NoteIcon: "always" }, "sb6NoteIcon"), false);
});

test("数值的文字:步长 0.1 的保留一位小数,其余是整数", () => {
  assert.equal(numberText(ITEM.sb16Open, 0.1), "0.1");
  assert.equal(numberText(ITEM.sb16Close, 3), "3.0");
  assert.equal(numberText(ITEM.sb22Sec, 30), "30");
  assert.equal(numberText(ITEM.sb36Radius, 8), "8");
});

const names = (groups) => groups.map((g) => [g.id, g.name, [...g.items]]);
