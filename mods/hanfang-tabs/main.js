// 汉坊·标签栏:复制自社区的 Better Tabs(munza/herdr-mods 3.0.0,Apache-2.0),文案直接写成中文,
// 之后在这里按汉坊的需要改;原版 better-tabs 不动。功能与原版一致:
// 可拖动排序、放不下自动折行的标签栏,加上面板工具栏和 ⋮ 菜单。⋮ 弹出的菜单是本 mod 的另一份副本。
// 类由几个文件拼成:
//   views/panel-memory.js  每个空间上次打开的是哪个面板
//   views/arrangement.js   工具栏显示哪些按钮,按布局保存
//   views/drags.js         拖动标签和工具栏按钮
//   views/tab-bar.js       栏本身:标签、+、工具栏、⋮
//   views/pane-icons.js    标签里每个窗格一个图标(有拆分的标签页一眼能看出)
//   views/menu.js          ⋮ 菜单和工具栏按钮
// actions/ 是不画东西的逻辑,views/ui.js 是共用的外观。
import { View } from "gpui-kit";
import { shared, setShared, nextCommand, props, notify } from "herdr";
import { loadSettings } from "./settings.js";
import { buttons, execute } from "./actions/engine.js";
import { panelMemoryMethods } from "./views/panel-memory.js";
import { arrangementMethods } from "./views/arrangement.js";
import { dragMethods, DRAG_KEY, DRAG_TIMEOUT_MS } from "./views/drags.js";
import { tabBarMethods } from "./views/tab-bar.js";
import { paneIconMethods } from "./views/pane-icons.js";
import { MOD_ICONS } from "./mod-icons.js";
import { menuMethods } from "./views/menu.js";

// Preferences a person may change in the installed mod.json under `settings`.
const DEFAULT_SETTINGS = { tabs: { max_width: 170, drag_delay: "400ms" }, menu: { width: 240 } };

const DEFAULTS = {
  rememberPanels: { container: "panel", stack: "panel-body" },
  buttons: [
    {
      id: "files",
      label: "文件",
      icon: "file",
      when: { node: "files" },
      action: { type: "panel", container: "panel", stack: "panel-body", target: "files" },
    },
    {
      id: "changes",
      label: "变更",
      icon: "changes",
      when: { node: "changes" },
      action: { type: "panel", container: "panel", stack: "panel-body", target: "changes" },
    },
  ],
};

class Tabs extends View {
  // ── Configuration, lifecycle, and command dispatch ────────────────────────

  config() {
    return { ...DEFAULTS, ...props() };
  }

  init(_props, cx) {
    // 编辑器、文件、变更、差异四个面板的图标(mod-icons.js)。菜单弹层是本 mod 的另一份副本,也会走到
    // 这里:往同一张表里合并,重复发布没有关系。
    setShared("mod-icons", { ...(shared("mod-icons") ?? {}), ...MOD_ICONS });
    this.settings = DEFAULT_SETTINGS;
    cx.spawn(async (cx) => {
      const { settings, problems } = await loadSettings("hanfang-tabs", DEFAULT_SETTINGS);
      this.settings = settings;
      for (const problem of problems) console.warn(`hanfang-tabs 的 mod.json 设置有问题:${problem}`);
      cx.notify();
    });
    this.tabDrag = null;
    // 普通终端上一条命令的状态(时间戳与结果)、「看过」的记录、上一帧是否有焦点,见 views/pane-icons.js。
    this.cmdAt = {};
    this.cmdLast = {};
    this.looked = {};
    try {
      const saved = JSON.parse(localStorage.getItem("tabs.looked") ?? "{}");
      if (saved && typeof saved === "object" && !Array.isArray(saved)) this.looked = saved;
    } catch {
      /* 坏了的存档就当没有 */
    }
    this.wasFocused = {};
    // 图标记忆:终端上一个非 shell 程序的图标,持久化(见 views/pane-icons.js)。
    // 侧栏公布的记忆(hanfang.lastProg)在画图标时现取,不在这里拷贝:两个模块谁先启动不一定。
    this.lastProg = {};
    try {
      const saved = JSON.parse(localStorage.getItem("tabs.lastProg") ?? "{}");
      if (saved && typeof saved === "object" && !Array.isArray(saved)) this.lastProg = saved;
    } catch {
      /* 坏了的存档就当没有 */
    }
    this.panels = {};
    try {
      const saved = JSON.parse(localStorage.getItem("panels") ?? "{}");
      if (saved && typeof saved === "object" && !Array.isArray(saved)) this.panels = saved;
    } catch {
      /* Ignore malformed saved preferences. */
    }
    if (this.config().mode !== "overflow") {
      // Synchronization can issue layout commands, so it must not run in render.
      this.syncPanel();
      cx.timer.every(300, () => {
        this.syncPanel();
        const drag = shared(DRAG_KEY);
        if (drag?.scope === this.toolbarScope() && Date.now() - drag.at > DRAG_TIMEOUT_MS)
          setShared(DRAG_KEY, null);
      });
      cx.spawn(async (cx) => {
        for (;;) this.command(await nextCommand());
      });
    }
  }

  entries() {
    return buttons(this.config());
  }

  command(command) {
    if (command === "overflow") return this.openActions(this.toolbar().overflow);
    if (!command.startsWith("button:")) return;
    const entry = this.entries().find((button) => button.id === command.slice(7));
    if (entry) this.act(entry.action);
  }

  act(action) {
    try {
      execute(action);
    } catch (error) {
      notify({ title: "汉坊标签栏", body: String(error.message ?? error), level: "error" });
    }
  }
}

Object.assign(
  Tabs.prototype,
  panelMemoryMethods,
  arrangementMethods,
  dragMethods,
  paneIconMethods,
  tabBarMethods,
  menuMethods,
);

export default Tabs;
