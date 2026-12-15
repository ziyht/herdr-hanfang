// The tree's small dialogs, each its own short-lived copy of this mod with props
// {mode: "dialog", dialog}: a name to type (new folder, new file, rename) or a
// yes/no (move to the trash). Either ends by handing a request to the sidebar copy
// (actions/ops.js), which runs it, or staying open to say why it could not.
import { div } from "gpui-kit";
import { h_flex, v_flex, InputState, Input } from "gpui-base";
import { closeOverlay, exec, props, theme } from "herdr";
import { buildRequest, TRASH_PROBE } from "../files/fileops.js";
import { TEXT, Button, Message } from "./ui.js";

export const dialogMethods = {
  initDialog(p, cx) {
    this.dialog = p.dialog;
    this.dialogFocus = cx.focus_handle();
    if (this.dialog.kind === "input") {
      // Its value has to outlive each render, so it is made here and nowhere else.
      this.name = InputState.new({ value: this.dialog.value ?? "" });
      this.name.on("submit", (_event, cx) => this.dialogSubmit(cx));
      this.name.focus();
    } else this.dialogFocus.focus();
    // Whether the machine in question has a trash, to warn when it does not.
    if (this.dialog.request?.op === "trash")
      cx.spawn(async (cx) => {
        const probe = await exec("sh", ["-c", TRASH_PROBE], { on: this.dialog.request.on ?? null }).catch(() => null);
        this.trashHere = probe?.code === 0;
        cx.notify();
      });
  },

  dialogSubmit(cx) {
    const d = this.dialog;
    const built = d.kind === "input" ? buildRequest(d.spec, this.name.value()) : { request: d.request };
    if (built.problem) {
      this.dialogProblem = built.problem;
      cx.notify();
      return;
    }
    this.submitOp(built.request);
    closeOverlay(props()?.overlay);
  },

  dialogView() {
    const d = this.dialog;
    const t = theme();
    const trash = d.request?.op === "trash";
    const close = () => closeOverlay(props()?.overlay);
    return (
      v_flex()
        .id("files-dialog")
        .track_focus(this.dialogFocus)
        .on_key_down((event, cx) => {
          if (event.key !== "escape" && !(event.key === "enter" && d.kind === "confirm")) return;
          cx.stop_propagation();
          if (event.key === "escape") close();
          else this.dialogSubmit(cx);
        })
        .w_full()
        .p(16)
        .gap(10)
        .bg(t.popover)
        .text_color(t.foreground)
        .text_size(TEXT.body)
        .child(div().font_medium().child(d.title))
        .when(Boolean(d.detail), (el) => el.child(div().whitespace_normal().text_color(t.muted).child(d.detail)))
        .when(trash, (el) =>
          el
            .child(
              div().whitespace_normal().text_size(TEXT.small).text_color(t.dim).child(
                this.trashHere
                  ? "之后还可以从废纸篓里找回来。"
                  : "有废纸篓的机器移进废纸篓，没有的直接删除。",
              ),
            )
            .when(this.trashHere === false, (warn) =>
              warn.child(Message("这台机器没有废纸篓，会直接删除，无法恢复。", true)),
            ),
        )
        .when(
          d.kind === "input",
          (el) =>
            el.child(
              Input.new(this.name)
                .w_full()
                .h(32)
                .flex_none()
                .px(10)
                .rounded(7)
                .border_1()
                .border_color(t.border)
                .bg(t.input)
                .text_size(TEXT.small)
                .text_color(t.foreground),
            ),
        )
        .when(Boolean(this.dialogProblem), (el) => el.child(Message(this.dialogProblem, true)))
        .child(
          h_flex()
            .pt(6)
            .gap(8)
            .justify_end()
            .child(Button({ id: "files-dialog-cancel", label: "取消", onClick: close }))
            .child(
              Button({
                id: "files-dialog-ok",
                label: d.okLabel ?? (d.kind === "input" ? "确定" : "确认"),
                primary: true,
                onClick: (cx) => this.dialogSubmit(cx),
              }),
            ),
        )
    );
  },
};
