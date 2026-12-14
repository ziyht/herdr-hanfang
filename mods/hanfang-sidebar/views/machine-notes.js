// 机器备注:查看 + 编辑的弹层。每台机器一组「名称:值」,名称和值都自己定(登录方式:xxx 之类)。
// 侧栏机器头上的备注图标点开;有备注时悬停图标直接看全部内容。
import { div, svg } from "gpui-kit";
import { v_flex, h_flex, InputState, Input, TextareaState, Textarea } from "gpui-base";
import { closeOverlay, openOverlay, props, theme, shared, setShared } from "herdr";
import { loadNotes, saveNotes, notesOf, setNotes, noteLines, parseNoteText } from "../notes.js";

const TEXT = { caption: 11, body: 12.8 };
const io = () => ({ shared, setShared });

// 机器头右侧的备注图标。有备注时高一点的颜色,悬停逐行显示全部备注。
export function NotesButton(key, t, { has = false, lines = [], width = 16 } = {}) {
  // 事件挂在 div 上而不是 svg 上:机器头整条的 on_click 是折叠,图标得自己接住点击并阻止冒泡。
  // 不加外边距:标签、备注、「+」之间只留机器头自己的列间距。
  return div()
    .id(`rail-notes-${key}`)
    .flex_none()
    .size(width)
    .flex()
    .items_center()
    .justify_center()
    .rounded(4)
    .cursor_pointer()
    .text_color(has ? t.accent : t.dim)
    .hover((s) => s.bg(t.hover).text_color(t.foreground))
    .when(lines.length, (el) => el.tooltip(`备注:\n${lines.join("\n")}`))
    .on_click((_e, cx) => {
      cx.stop_propagation();
      openMachineNotes(key);
    })
    .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
    .child(svg("mods/hanfang-sidebar/icons/note.svg").size(width - 2).flex_none());
}

// props: { view: "machine-notes", key, name, overlay }
// 两种状态,画法不同:
//   查看(默认):备注当文本看——名称是小标签,值按行显示,多行原样排;右上一个「编辑」按钮。
//   编辑:每条一行输入框,底部有快速添加;改完自动保存,「完成」回到查看。
export class MachineNotes {
  init(_p, cx) {
    const p = props();
    this.key = p.key;
    this.name = p.name;
    this.editing = false;
    this.rows = []; // 只在编辑状态下有内容:每项 { name: InputState, value: TextareaState }
    this.store = loadNotes(io());
    this.handle = cx.focus_handle();
    this.handle.focus();
    // 从机器卡片的「编辑」进来:直接进编辑状态,不用再点一次「编辑」。
    if (p.edit) this.enterEdit(cx);
  }

  // 从 shared 现读:机器头上看到的和这里永远是同一份。
  notes() {
    return notesOf(loadNotes(io()), this.key);
  }

  enterEdit(cx) {
    // InputState / TextareaState 要在事件处理里建(渲染里不能建状态)。
    this.rows = this.notes().map((n) => this.row(n.name, n.value));
    this.add = InputState.new({ placeholder: "快速添加:登录方式:xxx(回车)" });
    this.add.on("submit", (_e, cx) => this.quickAdd(cx));
    this.add.on("change", (_e, cx) => cx.notify());
    this.editing = true;
    cx.notify();
    this.add.focus();
  }

  exitEdit(cx) {
    this.save(cx);
    this.editing = false;
    this.rows = [];
    cx.notify();
  }

  row(name, value) {
    const r = {
      name: InputState.new({ value: name ?? "", placeholder: "名称" }),
      // 值是多行文本:回车换行,高度跟着内容走(1 到 8 行,再多就滚动)。
      value: TextareaState.new({ value: value ?? "", placeholder: "值(可以多行)" }),
    };
    r.value.set_auto_grow(1, 8);
    for (const s of [r.name, r.value]) s.on("change", (_e, cx) => this.save(cx));
    // 名称里回车:跳到值里接着写。值里回车是换行,不当成「添加」。
    r.name.on("submit", (_e) => r.value.focus());
    return r;
  }

  // 把输入框里的内容整理后存起来;两项都空的行、改名撞车的行从界面上拿掉(留最后那条)。
  save(cx) {
    const raw = this.rows.map((r) => ({ name: r.name.value(), value: r.value.value() }));
    const keep = new Set();
    const seen = new Set();
    for (let i = raw.length - 1; i >= 0; i--) {
      const n = raw[i].name.trim().toLowerCase();
      if ((!raw[i].name.trim() && !raw[i].value.trim()) || seen.has(n)) continue;
      seen.add(n);
      keep.add(i);
    }
    this.rows = this.rows.filter((_r, i) => keep.has(i));
    this.store = setNotes(this.store, this.key, raw);
    saveNotes(io(), this.store);
    cx.notify();
  }

  // 快速添加:一行一条,「名称:值」;粘贴多行就一次加多条,同名覆盖。加完输入框清空、焦点留在它上面。
  quickAdd(cx) {
    const text = this.add.value();
    if (!text.trim()) return;
    const added = parseNoteText(text);
    if (!added.length) return;
    const names = new Set(added.map((n) => n.name.toLowerCase()));
    this.rows = this.rows.filter((r) => !names.has(r.name.value().trim().toLowerCase()));
    for (const n of added) this.rows.push(this.row(n.name, n.value));
    this.add.set_value("");
    this.save(cx);
    this.add.focus();
  }

  remove(row, cx) {
    this.rows = this.rows.filter((r) => r !== row);
    this.save(cx);
  }

  // 按钮:标题栏右上的「编辑」/「完成」。
  button(id, label, t, onClick) {
    return div()
      .id(id)
      .flex_none()
      .px(8)
      .h(22)
      .flex()
      .items_center()
      .rounded(5)
      .cursor_pointer()
      .text_size(TEXT.caption)
      .text_color(t.foreground)
      .bg(t.hover)
      .hover((s) => s.text_color(t.accent))
      .on_click((_e, cx) => { cx.stop_propagation(); onClick(cx); })
      .child(label);
  }

  // ── 查看 ────────────────────────────────────────────────────────────────
  // 一条备注:名称一行(小字、次要色),值在下面按行排;多长的行都自动折行。
  noteCard(n, i, t) {
    const lines = n.value ? n.value.split("\n") : [];
    return v_flex()
      .id(`machine-note-view-${i}`)
      .flex_none()
      .px(8)
      .py(6)
      .gap(2)
      .rounded(6)
      .border_1()
      .border_color(t.border)
      .child(div().flex_none().text_size(TEXT.caption).font_semibold().text_color(t.muted).child(n.name))
      .when(lines.length, (el) =>
        el.child(
          v_flex()
            .flex_none()
            .gap(1)
            .children(lines.map((line, j) => div().id(`machine-note-view-${i}-${j}`).whitespace_normal().child(line || " "))),
        ),
      );
  }

  viewBody(t, notes) {
    return v_flex()
      .id("machine-notes-list")
      .flex_1()
      .min_h(0)
      .overflow_y_scrollbar()
      .gap(6)
      .when(!notes.length, (el) => el.child(div().py(10).text_color(t.dim).child("还没有备注。点右上角「编辑」添加。")))
      .children(notes.map((n, i) => this.noteCard(n, i, t)));
  }

  // ── 编辑 ────────────────────────────────────────────────────────────────
  // 名称:单行输入框,定宽。
  nameField(id, state, t) {
    return Input.new(state)
      .id(id)
      .w(120)
      .flex_none()
      .h(26)
      .px(8)
      .rounded(6)
      .border_1()
      .border_color(t.border)
      .bg(t.input)
      .text_size(TEXT.caption);
  }

  // 值:多行文本框,占满剩下的宽度,高度随内容增长(见 row())。
  valueField(id, state, t) {
    return Textarea.new(state)
      .id(id)
      .flex_1()
      .min_w(0)
      .px(8)
      .py(4)
      .rounded(6)
      .border_1()
      .border_color(t.border)
      .bg(t.input)
      .text_size(TEXT.caption);
  }

  editBody(t) {
    return v_flex()
      .flex_1()
      .min_h(0)
      .gap(8)
      .child(
        v_flex()
          .id("machine-notes-list")
          .flex_1()
          .min_h(0)
          .overflow_y_scrollbar()
          .gap(4)
          .children(
            this.rows.flatMap((r, i) => [
              h_flex()
                .id(`machine-note-row-${i}`)
                .gap(6)
                .items_start()
                .mt(2)
                .child(div().flex_none().h(26).flex().items_center().text_color(t.dim).child(":"))
                .child(div().flex_none().h(26).flex().items_center().child(this.nameField(`machine-note-name-${i}`, r.name, t)))
                .child(this.valueField(`machine-note-value-${i}`, r.value, t))
                .child(
                  div()
                    .id(`machine-note-x-${i}`)
                    .flex_none()
                    .h(26)
                    .px(4)
                    .flex()
                    .items_center()
                    .text_color(t.muted)
                    .cursor_pointer()
                    .hover((s) => s.text_color(t.foreground))
                    .on_click((_e, cx) => { cx.stop_propagation(); this.remove(r, cx); })
                    .child("×"),
                ),
            ]),
          ),
      )
      .child(
        h_flex()
          .gap(6)
          .items_center()
          .child(div().flex_none().text_color(t.accent).child("+"))
          .child(
            Input.new(this.add)
              .id("machine-note-add")
              .flex_1()
              .min_w(0)
              .h(26)
              .px(8)
              .rounded(6)
              .border_1()
              .border_color(t.border)
              .bg(t.input)
              .text_size(TEXT.caption),
          ),
      )
      .child(
        div()
          .flex_none()
          .text_size(TEXT.caption)
          .text_color(t.dim)
          .child("名称和值随便写,比如「登录方式:跳板机 10.0.0.1」。值里可以换行、写多行。改完自动保存。"),
      );
  }

  render() {
    const t = theme();
    return v_flex()
      .id("machine-notes")
      .track_focus(this.handle)
      .w(460)
      .p(10)
      .gap(8)
      .bg(t.popover)
      .text_size(TEXT.body)
      .text_color(t.foreground)
      .on_key_down((e, cx) => {
        // esc:编辑中先回到查看,没在编辑才关弹层。
        if (e.key !== "escape") return;
        if (this.editing) this.exitEdit(cx);
        else closeOverlay(props()?.overlay);
      })
      .child(
        h_flex()
          .items_start()
          .justify_between()
          // 左边:标题,下面一行小字写是哪台机器;右边只放按钮(机器名紧挨着按钮会被看成输入框)。
          .child(
            v_flex()
              .flex_none()
              .gap(1)
              .child(div().font_semibold().child(this.editing ? "编辑备注" : "机器备注"))
              .child(div().flex_none().text_size(TEXT.caption).text_color(t.dim).child(this.name)),
          )
          .child(
            this.editing
              ? this.button("machine-notes-done", "完成", t, (cx) => this.exitEdit(cx))
              : this.button("machine-notes-edit", "编辑", t, (cx) => this.enterEdit(cx)),
          ),
      )
      .child(this.editing ? this.editBody(t) : this.viewBody(t, this.notes()));
  }
}

// edit = true:打开就在编辑状态(机器卡片的「编辑」用);默认是先查看。
export function openMachineNotes(key, name = key, { edit = false } = {}) {
  openOverlay({
    mod: "hanfang-sidebar",
    kind: "popup",
    width: 480,
    height: 360,
    props: { view: "machine-notes", key, name: name === "__local__" ? "本机" : name, edit },
  });
}
