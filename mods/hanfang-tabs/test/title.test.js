import { test } from "node:test";
import assert from "node:assert/strict";
import { leadPane, cleanTitle, usableTitle, tabLabel } from "../title.js";

const AGENTS = {
  claude: { key: "claude", name: "Claude Code", agent: true },
  omp: { key: "omp", name: "omp", agent: true },
  pi: { key: "pi", name: "pi", agent: true },
  hermes: { key: "hermes", name: "Hermes", agent: true },
  zsh: { key: "shell", name: "zsh", agent: false },
};
const pane = (tab, title, program, extra = {}) => ({ tab, terminal: "t1", title, program, focused: false, ...extra });
const tab = (id, name, named = false) => ({ id, name, named });

test("挑主窗格:先跑着 agent 的,其次有焦点的,最后第一个;不要没终端的窗格", () => {
  const ps = [
    pane("a", "", AGENTS.zsh, { terminal: "t1" }),
    pane("a", " Yellowstone ", AGENTS.zsh, { terminal: "t2", focused: true }),
    pane("a", "修登录", AGENTS.claude, { terminal: "t3" }),
    pane("a", "mod", null, { terminal: null, mod: "x" }),
    pane("b", "别的标签", AGENTS.claude, { terminal: "t4" }),
  ];
  const lead = leadPane(tab("a", "1"), ps);
  assert.equal(lead.title, "修登录");
  assert.equal(leadPane(tab("a", "1"), ps.slice(0, 2)).title, " Yellowstone ");
  assert.equal(leadPane(tab("a", "1"), ps.slice(0, 1)).title, "");
  assert.equal(leadPane(tab("c", "3"), ps), null);
});

test("清掉标题前面的装饰", () => {
  assert.equal(cleanTitle("π > 🖥️ DCGM: Query metrics"), "DCGM: Query metrics");
  assert.equal(cleanTitle("  青海H200 隧道 "), "青海H200 隧道");
  assert.equal(cleanTitle("✦ 🐋 "), "");
  assert.equal(cleanTitle(""), "");
  assert.equal(cleanTitle(undefined), "");
});

test("不可用的标题:路径、user@host、agent 自己的默认名字", () => {
  assert.equal(usableTitle("青海H200 隧道", AGENTS.claude), true);
  assert.equal(usableTitle("DCGM: Query", AGENTS.omp), true);
  for (const bad of ["", "  ", "✦ 🐋 ", "~/proj", "/tmp/x", "C:\\x", "pi@host: ~", "π - ziyht", "pi", "agent"]) {
    assert.equal(usableTitle(bad, AGENTS.pi), false, `不应采用:${bad}`);
  }
  // 窗格标题就是终端地址(没跑 agent 的终端会这样):传了地址就不算。
  assert.equal(usableTitle("t41", AGENTS.zsh), true);
  assert.equal(usableTitle("t41", AGENTS.zsh, ["t41"]), false);
  assert.equal(usableTitle("T41", AGENTS.zsh, ["t41"]), false);
  assert.equal(usableTitle("修登录", AGENTS.zsh, ["t41"]), true);
  assert.equal(usableTitle("Claude Code", AGENTS.claude), false);
  assert.equal(usableTitle("Claude-Code", AGENTS.claude), false);
});

test("标签名字:起过名的优先,其次会话标题,否则还是序号", () => {
  const claude = [pane("a", "青海H200 隧道", AGENTS.claude)];
  assert.equal(tabLabel(tab("a", "1"), claude), "青海H200 隧道");
  assert.deepEqual(
    ["", "Claude Code", "~/proj"].map((title) => tabLabel(tab("a", "4"), [pane("a", title, AGENTS.claude)])),
    ["4", "4", "4"],
  );
  assert.equal(tabLabel(tab("a", "4"), [pane("a", "π - ziyht", AGENTS.pi)]), "4");
  assert.equal(tabLabel(tab("a", "4"), [pane("a", "", AGENTS.zsh)]), "4");
  // 窗格标题是自己的终端地址时,还是显示序号(测试里的窗格终端是 t1)。
  assert.equal(tabLabel(tab("a", "5"), [pane("a", "t1", null)]), "5");
  assert.equal(tabLabel(tab("a", "4"), []), "4");
  assert.equal(tabLabel(tab("a", "4"), [pane("b", "别的标签", AGENTS.claude)]), "4");
  assert.equal(tabLabel(tab("a", "", true), claude), "");
  assert.equal(tabLabel(tab("a", "我的名字", true), claude), "我的名字");
  assert.equal(tabLabel(tab("a", "π > 🖥️ RENAME: Design", undefined), [pane("a", "π > 🖥️ RENAME: Design", { key: "omp", name: "omp", agent: true })]), "RENAME: Design");
});
