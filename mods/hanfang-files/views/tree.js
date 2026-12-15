// The sidebar: the folder tree, and the box for a prompt to an agent.
import { div } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { openOverlay, shared, theme } from "herdr";
import { baseName, holdsChange, TOTAL_ROWS } from "../files/model.js";
import { upPath } from "../files/fileops.js";
import { clipboardOn } from "../actions/ops.js";
import { viewerEntries } from "../actions/open.js";
import { foundEditors } from "../actions/outside.js";
import { agentName } from "../actions/agents.js";
import { TEXT, Badge, Button, Chevron, FileIcon, Icon, markColor, IconButton, Message, Panel, PanelHeader, StatusLetter, TextBox } from "./ui.js";

const INDENT = 14;
const FOLDER_LABEL = 28;

// The folder on show, short enough to leave the refresh button and the new button
// room: its name, or when it is above the pane's folder (返回上一级), its own
// path from the end, since that is the part that tells folders apart.
const folderLabel = (root, lifted = false) => {
  const name = root ? (lifted ? root : baseName(root)) : "";
  if (!name) return null;
  return name.length > FOLDER_LABEL ? `…${name.slice(-FOLDER_LABEL)}` : name;
};

export const treeMethods = {
  // What a menu or an agent needs to know about a row, all of it plain data: it crosses to
  // the menu's own copy of this mod.
  // `relative` is "" with `dir` and `blank` for the empty space under the tree:
  // the folder on show itself, where something new or a paste goes.
  targetOf(relative, dir, blank = false) {
    const path = `${this.root}/${relative}`;
    const change = this.marks[path];
    return {
      path,
      root: this.root,
      on: this.on ?? null,
      top: this.top,
      dir,
      blank,
      relative: this.top && path.startsWith(`${this.top}/`) ? path.slice(this.top.length + 1) : relative,
      changed: Boolean(change),
      staged: Boolean(change?.staged),
    };
  },

  showRowMenu(target) {
    openOverlay({
      mod: "hanfang-files",
      kind: "popup",
      width: 260,
      height: 520,
      props: { mode: "menu", target },
    });
  },

  fileOf(relative) {
    return { path: `${this.root}/${relative}`, root: this.root, on: this.on ?? null };
  },

  clickFile(relative, event, cx) {
    const file = this.fileOf(relative);
    if (event?.click_count === 2) this.keepFile(file, cx);
    else this.openFile(file, cx);
  },

  row(relative, name, dir, depth, t) {
    const path = `${this.root}/${relative}`;
    const open = this.folders.has(relative);
    const change = this.marks[path];
    const color = dir ? (holdsChange(this.marks, path) ? t.ansi3 : null) : markColor(change?.mark, t);
    const selected = !dir && Object.values(viewerEntries()).some((v) => v.file?.path === path);
    // What was cut waits where it is until it is pasted somewhere else.
    const cut = this.cutPath === path;
    return h_flex()
      .id(`files-row-${relative}`)
      .when(cut, (el) => el.opacity(0.5))
      .h(26)
      .flex_none()
      .pl(8 + depth * INDENT)
      .pr(8)
      .gap(6)
      .min_w(0)
      .items_center()
      .rounded(7)
      .text_size(TEXT.small)
      .cursor_pointer()
      .when(selected, (el) => el.bg(t.selected))
      .when(!selected, (el) => el.hover((s) => s.bg(t.hover)))
      .on_click((event, cx) => {
        if (!dir) this.clickFile(relative, event, cx);
        else if (event?.click_count !== 2) this.toggleFolder(relative, cx);
      })
      .on_mouse_down("right", (_e, cx) => {
        cx.stop_propagation();
        this.showRowMenu(this.targetOf(relative, dir));
      })
      .child(dir ? Chevron(open) : div().w(14).flex_none())
      .child(FileIcon({ icons: this.fileIcons, path, dir, open, color: t.muted, t }))
      .child(
        div()
          .flex_1()
          .min_w(0)
          .truncate()
          .when(Boolean(color), (el) => el.text_color(color))
          .child(name),
      )
      .when(Boolean(change), (el) => el.child(StatusLetter(change.mark)))
      .when(dir && holdsChange(this.marks, path), (el) =>
        el.child(div().size(6).flex_none().rounded(3).bg(t.ansi3)),
      );
  },

  // 返回上一级: the first row of the tree while there is a folder above the one
  // on show. The folder left is open under it, so the way back is one click.
  upRow(t) {
    const parent = upPath(this.root, 1);
    if (!parent) return null;
    return h_flex()
      .id("files-row-up")
      .h(26)
      .flex_none()
      .pl(8)
      .pr(8)
      .gap(6)
      .items_center()
      .rounded(7)
      .text_size(TEXT.small)
      .cursor_pointer()
      .hover((el) => el.bg(t.hover))
      .on_click((_e, cx) => this.ascend(cx))
      .child(
        div()
          .w(14)
          .flex_none()
          .flex()
          .items_center()
          .justify_center()
          .text_color(t.dim)
          .child(Icon("chevron-up", 12)),
      )
      .child(div().flex_none().child("返回上一级"))
      .child(
        div()
          .flex_1()
          .min_w(0)
          .truncate()
          .text_color(t.dim)
          .child(folderLabel(parent)),
      );
  },

  // The + in the header: a new folder or a new file in the folder on show.
  newMenu(t) {
    if (!this.root) return null;
    const made = (op, label) => ({ id: op, label });
    return this.chooser({
      id: "files-new",
      accessibilityLabel: "新建",
      trigger: div()
        .id("files-new-trigger")
        .size(26)
        .flex_none()
        .flex()
        .items_center()
        .justify_center()
        .rounded(6)
        .text_color(t.dim)
        .cursor_pointer()
        .accessibility_label("新建")
        .tooltip("新建")
        .hover((el) => el.bg(t.hover).text_color(t.foreground))
        .child(Icon("plus", 15)),
      choices: [made("mkdir", "新建文件夹"), made("mkfile", "新建文件")],
      onChoose: (op) =>
        this.openOpsDialog({
          kind: "input",
          title: op === "mkdir" ? "新建文件夹" : "新建文件",
          okLabel: "新建",
          spec: { op, on: this.on ?? null, dir: this.root },
        }),
    });
  },

  treeRows(prefix, depth, out, t) {
    for (const entry of this.entries.get(prefix) ?? []) {
      if (out.length >= TOTAL_ROWS) return;
      const relative = prefix ? `${prefix}/${entry.name}` : entry.name;
      out.push(this.row(relative, entry.name, entry.dir, depth, t));
      if (entry.dir && this.folders.has(relative)) this.treeRows(relative, depth + 1, out, t);
    }
  },

  // The whole folder on show, in an editor or Finder. This computer's apps only.
  folderMenu(t) {
    const FINDER = "finder";
    const editors = foundEditors();
    return this.chooser({
      id: "files-folder",
      accessibilityLabel: "Open this folder",
      width: 200,
      trigger: div()
        .id("files-folder-trigger")
        .size(26)
        .flex_none()
        .flex()
        .items_center()
        .justify_center()
        .rounded(6)
        .text_color(t.dim)
        .cursor_pointer()
        .accessibility_label("打开这个文件夹")
        .tooltip("打开这个文件夹")
        .hover((el) => el.bg(t.hover).text_color(t.foreground))
        .child(Icon("folder", 15)),
      choices: [
        ...editors.map((e) => ({ id: e.bundle, label: `用 ${e.name} 打开` })),
        { id: FINDER, label: "在 Finder 中显示" },
      ],
      onChoose: (id) => {
        if (id === FINDER) this.openWithDefault(this.root);
        else this.openInEditor(editors.find((e) => e.bundle === id), this.root);
      },
    });
  },

  composerView() {
    const t = theme();
    const { target, address } = this.composer;
    const agent = this.agentAt(address);
    return v_flex()
      .id("files-composer")
      .flex_none()
      .p(10)
      .gap(8)
      .border_t(1)
      .border_color(t.border)
      .child(
        div()
          .truncate()
          .text_size(TEXT.small)
          .font_medium()
          .child(agent ? `发给 ${agentName(agent)}` : "这个 agent 已经不在运行了。"),
      )
      .child(div().truncate().text_size(TEXT.caption).text_color(t.dim).child(target.relative))
      .child(TextBox({ id: "files-prompt", state: this.editor, label: "要它做什么？" }))
      .child(
        h_flex()
          .gap(8)
          .justify_end()
          .child(
            Button({
              id: "files-prompt-close",
              label: "关闭",
              onClick: (cx) => this.closeComposer(cx),
            }),
          )
          .child(
            Button({
              id: "files-prompt-send",
              label: this.sending ? "发送中…" : "发送",
              primary: true,
              disabled: this.sending || !agent || !this.editor.value().trim(),
              onClick: (cx) => this.sendToAgent(cx),
            }),
          ),
      );
  },

  sidebarView() {
    const t = theme();
    const failure = this.error ?? this.treeError ?? shared("hanfang-files.error");
    const root = Panel({ id: "hanfang-files" }).child(
      PanelHeader()
        .child(
          h_flex()
            .id("files-title")
            .flex_1()
            .min_w(0)
            .gap(6)
            .items_center()
            .child(div().flex_none().font_medium().child("Files"))
            .when(Boolean(folderLabel(this.root, this.lift > 0)), (el) =>
              el.child(Badge(folderLabel(this.root, this.lift > 0))),
            ),
        )
        .when(Boolean(this.root && !this.on), (el) => el.child(this.folderMenu(t)))
        .when(Boolean(this.root), (el) => el.child(this.newMenu(t)))
        .child(
          IconButton({
            id: "files-refresh",
            icon: "refresh",
            label: "Refresh",
            spinning: Boolean(this.loading),
            onClick: (cx) => this.refresh(cx),
          }),
        ),
    );
    if (failure) root.child(Message(failure, true));
    if (this.notice) root.child(Message(this.notice));
    const body = v_flex()
      .id("files-list")
      .flex_1()
      .min_h(0)
      .min_w(0)
      .overflow_y_scrollbar()
      .p(6)
      // The space under the last row stands for the folder on show.
      .on_mouse_down("right", (event, cx) => {
        if (!this.root) return;
        cx.stop_propagation();
        this.showRowMenu(this.targetOf("", true, true));
      });
    if (!this.root) body.child(Message("Select a space to see its files."));
    else {
      const rows = [];
      this.treeRows("", 0, rows, t);
      const empty = !rows.length;
      const up = this.upRow(t);
      if (up) body.child(up);
      if (empty && !this.loading) body.child(Message("这个文件夹是空的。"));
      body.children(rows);
      if (rows.length >= TOTAL_ROWS) body.child(Message(`Showing the first ${TOTAL_ROWS} rows.`));
    }
    root.child(body);
    if (this.composer) root.child(this.composerView());
    return root;
  },
};

