import { View, div, image, svg } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { theme, run, props, window, shared, setShared, updates, layout, settings } from "herdr";

function find(node, id) {
  if (node?.id === id) return node;
  for (const child of node?.children ?? []) {
    const found = find(child, id);
    if (found) return found;
  }
  return null;
}

// The sidebar's rail goes by its width, not a flag: dragging its edge narrows it too.
const narrow = () => (find(layout(), "sidebar")?.size?.px ?? Infinity) < 160;

// The sidebar's width in px. Dragging its edge saves a weight beside the work
// area's, so a width that was only read from size.px read as infinite.
function sidebarWidth() {
  const side = find(layout(), "sidebar");
  if (side?.size?.px !== undefined) return side.size.px;
  const row = side?.size?.weight, siblings = layout()?.children ?? [];
  const weights = siblings.map((c) => c.size?.weight).filter((w) => w !== undefined);
  if (row === undefined || !weights.length) return Infinity;
  const fixed = siblings.reduce((sum, c) => sum + (c.size?.px ?? 0), 0);
  const viewport = globalThis.window?.viewport_size?.();
  if (!viewport?.width) return Infinity;
  const all = ((viewport.width / settings().zoom - fixed) * row) / weights.reduce((a, b) => a + b, 0);
  return all;
}

// To the rail (on macOS wide enough for the traffic lights), or back to the width it had.
function toggleSidebar() {
  const width = find(layout(), "sidebar")?.size?.px;
  if (!narrow()) setShared("sidebar.width", width);
  // Mods edited before the rail went by width still read the flag.
  setShared("sidebar.collapsed", !narrow());
  run("layout.resize", { id: "sidebar", px: narrow() ? (shared("sidebar.width") ?? 268) : window()?.platform === "macos" ? 76 : 44 });
}

export default class WorkspaceChrome extends View {
  button(id, label, action) {
    const t = theme();
    return div().id(id).size(26).flex_none().flex().items_center().justify_center().rounded(6).text_color(t.muted).hover(s => s.bg(t.hover).text_color(t.foreground))
      .on_mouse_down("left", (_e, cx) => cx.stop_propagation()).on_click(action).child(label);
  }
  render() {
    const t = theme();
    const collapsed = narrow();
    if (props()?.footer) {
      // 「设置」「添加机器」各占自然宽度, 横排一行。侧栏拖窄到放不下某个按钮的文字时,
      // 那个按钮只留图标(从右边起让位); 连三个图标都放不下, 或收成轨道时, 上下叠放。
      const { app, mode } = updates();
      const dot = div().size(6).rounded_full().bg(t.accent);
      const hasDot = Boolean(app.ready || (app.available && !(mode === "auto" && app.downloading)));
      const PAD = 4, GAP = 2, IN = 5; // 按钮左右内边距 / 按钮之间 / 图标与文字之间
      const ICON = 14, ICON_ONLY = 28; // 图标本身 / 只剩图标时的按钮宽度
      const dotRoom = 6 + IN; // 更新小圆点 + 它前面的间距
      let room = sidebarWidth() - 16; // 两侧各 8 的内边距
      const bare = ICON_ONLY * 3 + GAP * 2 + (hasDot ? dotRoom : 0); // 三个只有图标的按钮
      const stacked = collapsed || room < bare;
      room -= bare;
      // 文字放得下才给, 从左往右: 一个按钮比只剩图标时多出 内边距 + 图标 + 间距 + 全角 13px 一个字。
      // 「汉坊」是汉坊配置页的入口(标签筛选、会话标题、通知这些开关都在里面)。
      const words = ["设置", "汉坊", "添加机器"].map((label) => {
        const more = PAD * 2 + ICON + IN + [...label].length * 13 - ICON_ONLY;
        const fits = !stacked && room >= more;
        if (fits) room -= more;
        return fits;
      });
      const row = (id, icon, label, dim, action, text) => h_flex().id(id).h(28).items_center().rounded(8)
        .when(text, (el) => el.px(PAD).gap(IN))
        .when(!text, (el) => el.relative().w(ICON_ONLY).px(0).justify_center().tooltip(label))
        .text_color(dim ? t.dim : t.muted).hover((s) => s.bg(t.hover).text_color(t.foreground)).cursor_pointer()
        .on_click(action).child(svg(`mods/hanfang-workspace-chrome/${icon}.svg`).size(14).flex_none())
        .when(text, (el) => el.child(div().min_w(0).truncate().child(label)));
      const settingsBtn = row("settings", "settings", "设置", false, () => run("app.settings"), words[0])
        .when(hasDot, (el) => el.child(words[0] ? dot : dot.absolute().top(5).right(6)));
      const hanfang = row("hanfang", "sliders", "汉坊", false, () => run("mod.open", { name: "hanfang-settings" }), words[1]);
      const machine = row("machine", "plus", "添加机器", true, () => run("mod.open", { name: "hanfang-machine-add" }), words[2]);
      return (stacked ? v_flex().size_full() : h_flex().w_full().flex_none().gap(GAP))
        .items_center().bg(t.chrome).border_t(1).border_color(t.border).px(stacked ? 0 : 8).pt(4).pb(8).text_size(13)
        .child(settingsBtn).child(hanfang).child(machine);
    }
    return h_flex().size_full().bg(t.chrome).pl(collapsed ? 6 : 14).pr(10).gap(4).items_center().text_size(13.5)
      .when(window()?.platform === "macos" && !window()?.fullscreen && !collapsed, el => el.pl(76))
      .when(!collapsed, el => el.child(h_flex().flex_1().gap(8).items_center().child(image("frame/welcome/herdr.png").size(20).rounded(5)).child(div().font_semibold().text_color(t.foreground).child("Herdr"))))
      .when(!collapsed, el => el.child(this.button("search", svg("mods/hanfang-workspace-chrome/search.svg").size(15), () => run("mod.open", { name: "hanfang-picker" }))))
      // On the macOS rail the traffic lights fill the row; the agents list's » unfolds it.
      .when(!(collapsed && window()?.platform === "macos"), el => el.child(this.button("sidebar-toggle", svg("mods/hanfang-workspace-chrome/sidebar.svg").size(15), toggleSidebar)));
  }
}
