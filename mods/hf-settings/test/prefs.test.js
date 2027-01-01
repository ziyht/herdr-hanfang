import { test } from "node:test";
import assert from "node:assert/strict";
import { KEY, DEFAULTS, ITEMS, ITEM, resolve, readPrefs, loadPrefs, savePrefs, restoreDefaults, toggled, stepped, effective, shouldReread, tagBarShown, itemDim, loadAgentsFold, saveAgentsFold } from "../prefs.js";

// 一个假的共享存储:和 Herdr 的 shared / setShared 一样,按键存取。
function store(init = {}) {
  const data = { ...init };
  return {
    data,
    shared: (k) => data[k],
    setShared: (k, v) => { data[k] = v; },
  };
}

test("默认值:没存过时每一项都是默认值", () => {
  assert.deepEqual(loadPrefs(store()), DEFAULTS);
  assert.deepEqual(loadPrefs(store({ [KEY]: null })), DEFAULTS);
  assert.deepEqual(loadPrefs(store({ [KEY]: "坏值" })), DEFAULTS);
  assert.deepEqual(loadPrefs(store({ [KEY]: [] })), DEFAULTS);
});

test("每个设置项都在页面清单里,页面清单里也没有多余的项", () => {
  assert.deepEqual([...Object.keys(DEFAULTS)].sort(), ITEMS.map((i) => i.key).sort());
  // 默认值本身必须是合法取值
  for (const [key, value] of Object.entries(DEFAULTS)) assert.equal(resolve(DEFAULTS)[key], value, key);
});

test("保存和读取", () => {
  const io = store();
  const next = savePrefs(io, { sb13ContextBar: false, sb6NoteIcon: "never" });
  assert.equal(next.sb13ContextBar, false);
  assert.equal(next.sb6NoteIcon, "never");
  const p = loadPrefs(io);
  assert.equal(p.sb13ContextBar, false);
  assert.equal(p.sb6NoteIcon, "never");
  assert.equal(p.sb11Pulse, true); // 没改的还是默认值
  assert.equal(io.shared(KEY).sb6NoteIcon, "never");
});

test("只改一项时其它存过的值保留", () => {
  const io = store({ [KEY]: { sb6NoteIcon: "has", sb26Agents: false } });
  savePrefs(io, { sb11Pulse: false });
  assert.deepEqual(io.shared(KEY), { sb6NoteIcon: "has", sb26Agents: false, sb11Pulse: false });
});

test("新增设置项后,旧设置仍然可用:缺的项用默认值", () => {
  // 旧版本存的值里没有 sb27Handle、tb2SessionTitle
  const old = { sb11Pulse: false, sb6NoteIcon: "never" };
  const p = loadPrefs(store({ [KEY]: old }));
  assert.equal(p.sb11Pulse, false);
  assert.equal(p.sb6NoteIcon, "never");
  assert.equal(p.sb27Handle, "always");
  assert.equal(p.tb2SessionTitle, true);
  // 保存时不把旧值冲掉
  const io = store({ [KEY]: old });
  savePrefs(io, { sb26Agents: false });
  assert.equal(io.shared(KEY).sb11Pulse, false);
});

test("这个版本不认识的项(更新版本写的)保存时留着", () => {
  const io = store({ [KEY]: { sb99Future: "x", sb11Pulse: false } });
  savePrefs(io, { sb12KeepIcon: false });
  assert.equal(io.shared(KEY).sb99Future, "x");
  assert.equal("sb99Future" in loadPrefs(io), false);
});

test("类型不对、不在选项里、不在范围里的值退回默认值", () => {
  const p = resolve({
    sb11Pulse: "yes", sb6NoteIcon: "sometimes", sb22Mode: 3,
    sb16Open: "0.5", sb16Close: NaN, sb22Sec: null,
    sb36Gap: 99, sb36Radius: -4, sb36Title: "26",
  });
  assert.equal(p.sb11Pulse, true);
  assert.equal(p.sb6NoteIcon, "always");
  assert.equal(p.sb22Mode, "interval");
  assert.equal(p.sb16Open, 0.1);
  assert.equal(p.sb16Close, 0.3);
  assert.equal(p.sb22Sec, 5);
  assert.equal(p.sb36Gap, 16); // 超出范围的截到边界
  assert.equal(p.sb36Radius, 0);
  assert.equal(p.sb36Title, 26);
});

test("恢复默认", () => {
  const io = store({ [KEY]: { sb11Pulse: false, sb26Agents: false } });
  restoreDefaults(io);
  assert.deepEqual(io.shared(KEY), DEFAULTS);
  assert.deepEqual(loadPrefs(io), DEFAULTS);
});

test("拨动开关", () => {
  const off = toggled(DEFAULTS, "sb11Pulse");
  assert.equal(off.sb11Pulse, false);
  assert.equal(toggled(off, "sb11Pulse").sb11Pulse, true);
  assert.equal(off.sb12KeepIcon, true); // 别的项不动
  assert.equal(DEFAULTS.sb11Pulse, true); // 不改原来的对象
});

test("数值调一格", () => {
  const open = ITEM.sb16Open;
  assert.equal(stepped(open, 0.1, 1), 0.2);
  assert.equal(stepped(open, 3, 1), 3); // 停在上限
  assert.equal(stepped(open, 2.9, 1), 3);
  assert.equal(stepped(open, 0, -1), 0); // 停在下限
  assert.equal(stepped(open, 0.1, -1), 0);
  const gap = ITEM.sb36Gap;
  assert.equal(stepped(gap, 5, 1), 6);
  assert.equal(stepped(gap, 0, -1), 0);
  assert.equal(stepped(gap, 16, 1), 16);
});

// ── 每个开关改变后的判断结果 ──────────────────────────────────────────────

test("默认值下的联动结果", () => {
  const e = effective(DEFAULTS);
  assert.equal(e.tipSections, true);
  assert.equal(e.groupBranch, true);
  assert.equal(e.showBranch, true);
  assert.equal(e.rereadSec, 5);
  assert.equal(e.tipOpenMs, 100);
  assert.equal(e.tipCloseMs, 300);
});

test("SB16 延迟:开着时用自定义秒数,关着时沿用 0.1 和 0.3", () => {
  assert.equal(effective({ ...DEFAULTS, sb16Delay: true }).tipOpenMs, 100);
  assert.equal(effective({ ...DEFAULTS, sb16Delay: true }).tipCloseMs, 300);
  const e = effective({ ...DEFAULTS, sb16Delay: true, sb16Open: 0.5, sb16Close: 1.5 });
  assert.deepEqual([e.tipOpenMs, e.tipCloseMs], [500, 1500]);
  const off = effective({ ...DEFAULTS, sb16Open: 0.5, sb16Close: 1.5 });
  assert.deepEqual([off.tipOpenMs, off.tipCloseMs], [100, 300]);
});

test("SB17 / SB18:关掉按目录分组后,悬停清单不再分段", () => {
  assert.equal(effective({ ...DEFAULTS, sb18GroupDirs: false }).tipSections, false);
  // 分组关着时,清单分段开关开着也不分段
  assert.equal(effective({ ...DEFAULTS, sb18GroupDirs: false, sb17TipSections: true }).tipSections, false);
  assert.equal(effective({ ...DEFAULTS, sb17TipSections: false }).tipSections, false);
  // 关掉悬停清单,分段也没有意义
  assert.equal(effective({ ...DEFAULTS, sb15HoverTip: false }).tipSections, false);
  assert.equal(effective({ ...DEFAULTS, sb18GroupDirs: true }).tipSections, true);
});

test("SB18:关掉按目录分组后,目录标题不再显示分支", () => {
  assert.equal(effective({ ...DEFAULTS, sb18GroupDirs: false }).groupBranch, false);
  // 「显示分支」本身还开着:只有一个目录的空间照旧在图标行末尾显示
  assert.equal(effective({ ...DEFAULTS, sb18GroupDirs: false }).showBranch, true);
  assert.equal(effective({ ...DEFAULTS, sb18GroupDirs: true }).groupBranch, true);
});

test("SB21 / SB22:关掉显示分支后,重读一起停止", () => {
  const off = effective({ ...DEFAULTS, sb21Branch: false });
  assert.equal(off.showBranch, false);
  assert.equal(off.rereadSec, null);
  assert.equal(shouldReread(off, { dirty: true }), false);
  assert.equal(shouldReread(off, { visible: true, elapsed: 99999 }), false);
  assert.equal(off.groupBranch, false);
});

test("SB22:定时重读 / 只在新目录出现时读", () => {
  const timer = effective({ ...DEFAULTS, sb22Sec: 30 });
  assert.equal(timer.rereadSec, 30);
  assert.equal(shouldReread(timer, { visible: true, elapsed: 29999 }), false);
  assert.equal(shouldReread(timer, { visible: true, elapsed: 30000 }), true);
  assert.equal(shouldReread(timer, { visible: false, elapsed: 30000 }), false); // 窗口看不见时不定时重读
  assert.equal(shouldReread(timer, { dirty: true }), true); // 新目录出现时照查
  const only = effective({ ...DEFAULTS, sb22Mode: "new" });
  assert.equal(only.rereadSec, null);
  assert.equal(shouldReread(only, { visible: true, elapsed: 99999 }), false);
  assert.equal(shouldReread(only, { dirty: true }), true);
});

test("数值项:卡片间距、圆角、标题行高度原样生效", () => {
  const e = effective({ ...DEFAULTS, sb36Gap: 12, sb36Radius: 0, sb36Title: 32 });
  assert.deepEqual([e.sb36Gap, e.sb36Radius, e.sb36Title], [12, 0, 32]);
});

test("SB1:工具条隐藏;筛选进行中时照画", () => {
  assert.equal(tagBarShown({ sb1TagBar: false }, []), false);
  assert.equal(tagBarShown({ sb1TagBar: false }, ["x"]), true);
  assert.equal(tagBarShown({ sb1TagBar: true }, []), true);
});

test("页面上被联动的项会变淡", () => {
  const p = { sb15HoverTip: false, sb18GroupDirs: false, sb21Branch: false, sb26Agents: false };
  assert.equal(itemDim(ITEM.sb17TipSections, p), true);
  assert.equal(itemDim(ITEM.sb16Open, p), true);
  assert.equal(itemDim(ITEM.sb22Sec, p), true);
  assert.equal(itemDim(ITEM.sb27Handle, p), true);
  assert.equal(itemDim(ITEM.sb11Pulse, p), false);
  // 分组开着、清单开着时,分段这一项照常
  assert.equal(itemDim(ITEM.sb17TipSections, DEFAULTS), false);
  assert.equal(itemDim(ITEM.sb22Sec, { ...DEFAULTS, sb22Mode: "new" }), true);
});

test("Agents 分组折叠状态存在共享状态里,重启后读得回来", () => {
  const io = store();
  assert.deepEqual([...loadAgentsFold(io)], []);
  saveAgentsFold(io, new Set(["space:a", "pinned"]));
  assert.deepEqual(io.shared("hanfang.agents.folded"), ["space:a", "pinned"]);
  assert.deepEqual([...loadAgentsFold(io)], ["space:a", "pinned"]);
  // 坏值不当成折叠
  assert.deepEqual([...loadAgentsFold(store({ "hanfang.agents.folded": "x" }))], []);
  assert.deepEqual([...loadAgentsFold(store({ "hanfang.agents.folded": ["a", 3, null] }))], ["a"]);
});
