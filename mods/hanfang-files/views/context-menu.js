// The right-click menu: its own small copy of this mod, in a popup at the pointer.
import { div } from "gpui-kit";
import { v_flex } from "gpui-base";
import { closeOverlay, props, shared, theme } from "herdr";
import { foundEditors } from "../actions/outside.js";
import { agentName } from "../actions/agents.js";
import { TEXT } from "./ui.js";

export const contextMenuMethods = {
  menuItems(target) {
    const local = !target.on;
    const editors = local ? foundEditors() : [];
    const file = { path: target.path, root: target.root, on: target.on };
    const groups = [];
    if (!target.dir)
      groups.push([
        { id: "open", label: "打开", run: (cx) => this.openFile(file, cx) },
        { id: "open-tab", label: "在新标签页打开", run: (cx) => this.openInNewTab(file, cx) },
      ]);
    groups.push([
      ...editors.map((e) => ({
        id: `editor-${e.bundle}`,
        label: `用 ${e.name} 打开`,
        run: () => this.openInEditor(e, target.path),
      })),
      ...(local && !target.dir
        ? [{ id: "default", label: "用默认应用打开", run: () => this.openWithDefault(target.path) }]
        : []),
      ...(local
        ? [{ id: "reveal", label: "在 Finder 中显示", run: () => this.revealInFinder(target.path) }]
        : []),
    ]);
    if (!target.dir && target.changed && shared("hanfang-files.has-changes"))
      groups.push([{ id: "diff", label: "查看改动", run: (cx) => this.showDiff(target, cx) }]);
    groups.push([
      {
        id: "copy-relative",
        label: "复制相对路径",
        run: (cx) => cx.write_to_clipboard(target.relative),
      },
      { id: "copy-path", label: "复制完整路径", run: (cx) => cx.write_to_clipboard(target.path) },
    ]);
    // Creating, pasting, cutting and the rest (actions/ops.js), 汉坊's own addition.
    groups.push(this.fileOpItems(target));
    const running = this.spaceAgents(this.menuSpace);
    groups.push([
      ...running.flatMap((a) => [
        {
          id: `agent-${a.address}`,
          label: `发给 ${agentName(a)}`,
          run: () => this.askForPrompt(target, a.address),
        },
        ...(this.spawnRun(a)
          ? [
              {
                id: `agent-spawn-${a.address}`,
                label: `发给 ${agentName(a)}（新开一个）`,
                run: () => this.askForPrompt(target, `spawn:${a.address}`),
              },
            ]
          : []),
      ]),
      ...this.newAgentChoices().map((a) => ({
        id: `agent-${a.address}`,
        label: `发给 ${agentName(a)}`,
        run: () => this.askForPrompt(target, a.address),
      })),
    ]);
    return groups.filter((group) => group.length);
  },

  menuView() {
    const t = theme();
    const target = props()?.target ?? this.menuTarget;
    const view = v_flex()
      .id("files-menu")
      .w_full()
      .max_h(520)
      .overflow_y_scrollbar()
      .p(4)
      .rounded(7)
      .border_1()
      .border_color(t.border)
      .bg(t.popover)
      .text_color(t.foreground)
      .text_size(TEXT.tab);
    this.menuItems(target).forEach((group, i) => {
      if (i) view.child(div().h(1).my(3).flex_none().bg(t.border));
      for (const item of group) {
        // `divided` sets an entry off from the one above it in the same group.
        if (item.divided) view.child(div().h(1).my(3).flex_none().bg(t.border));
        view.child(
          div()
            .id(`files-menu-${item.id}`)
            .flex_none()
            .h(24)
            .px(8)
            .flex()
            .items_center()
            .rounded(5)
            .text_color(item.disabled ? t.dim : t.foreground)
            .when(!item.disabled, (el) =>
              el
                .cursor_pointer()
                .hover((s) => s.bg(t.hover))
                .on_click((_e, cx) => {
                  item.run(cx);
                  closeOverlay(props()?.overlay);
                }),
            )
            .child(div().truncate().child(item.label)),
        );
      }
    });
    return view;
  },
};
