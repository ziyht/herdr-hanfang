// 机器卡片:在机器头(机器栏)上右键弹出的「当前状态 + 操作」。
// 上面是这台机器现在的样子——连接状态、标签、备注,有多少显示多少;
// 下面是能对它做的事——折叠/展开分组、编辑标签、编辑备注、重连、新建空间。
// 这里只看不改:要改标签或备注,点「编辑」进各自的弹层。
import { div, svg } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { closeOverlay, openOverlay, props, theme, shared, setShared, run, hc } from "herdr";
import { userTags, loadTags, loadFilter, saveFilter } from "../tags.js";
import { TagChip, openTagEditor } from "./tag-ui.js";
import { openMachineNotes } from "./machine-notes.js";
import { notesOf, loadNotes, noteLines } from "../notes.js";
import { RECONN, reconnect, loadFolded, saveFolded, toggleFolded, wrapChips, clipLines, cardHeight } from "../machinecard.js";

const TEXT = { chip: 10, caption: 11, body: 12.8 };
const io = () => ({ shared, setShared });
const CARD_W = 310; // 卡片本身宽;弹层比它宽 20(四周留白),与其它弹层一致
const NOTE_MAX = 6; // 备注最多显示这么多行

// props: { view: "machine-card", key, name, isLocal, dead, initOverlay }
//   key    : 机器名 / 本机 "__local__"
//   name   : 显示用的名字(本机显示「本机」)
//   dead   : true = 连不上(layout="unavailable")
//   error  : 重连失败的原因(没有就不传)
export class MachineCard {
  init(_p, cx) {
    const p = props();
    this.key = p.key;
    this.name = p.name;
    this.isLocal = !!p.isLocal;
    this.dead = !!p.dead;
    this.handle = cx.focus_handle();
    this.handle.focus();
  }

  // 每次都从存储现读:在别的弹层里改了标签、备注,回到这里就是新的。
  tags() {
    return userTags(loadTags(io()), "machine", this.key);
  }

  noteLines() {
    return noteLines(notesOf(loadNotes(io()), this.key));
  }

  folded() {
    return loadFolded(io()).has(this.key);
  }

  // 和轨道里的标签一样:点一下,筛选里加上或去掉这个标签,然后收起卡片。
  pickTag(value, cx) {
    const norm = (v) => String(v).toLowerCase();
    const filter = loadFilter(io());
    const has = filter.map(norm).includes(norm(value));
    saveFilter(io(), has ? filter.filter((v) => norm(v) !== norm(value)) : [...filter, value]);
    closeOverlay(props()?.overlay);
  }

  // 「编辑」类按钮:先收起卡片,再打开对应的弹层(两个弹层不同时开)。
  edit(open) {
    closeOverlay(props()?.overlay);
    open();
  }

  toggleFold(cx) {
    saveFolded(io(), toggleFolded(loadFolded(io()), this.key));
    cx.notify();
  }

  reconnect(cx) {
    cx.spawn(async () => {
      await reconnect(RECONN, this.key, { hc });
      cx.notify();
    });
  }

  // 右上角带浅底的小按钮,与「机器备注」弹层的按钮同一个样子。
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

  // 一段的小标题:左边是名字,右边是「编辑」。
  sectionTitle(label, editId, editLabel, t, onEdit) {
    return h_flex()
      .items_center()
      .justify_between()
      .h(20)
      .child(div().text_size(TEXT.caption).text_color(t.dim).child(label))
      .child(
        div()
          .id(editId)
          .px(6)
          .h(20)
          .flex()
          .items_center()
          .rounded(4)
          .cursor_pointer()
          .text_size(TEXT.caption)
          .text_color(t.dim)
          .hover((s) => s.bg(t.hover).text_color(t.accent))
          .on_click((_e, _cx) => { _cx.stop_propagation(); onEdit() })
          .child(editLabel),
      );
  }

  header(t) {
    const st = this.dead ? RECONN[this.key] : null;
    return h_flex()
      .id("machine-card-head")
      .items_center()
      .gap(7)
      .h(22)
      .child(
        svg(this.isLocal ? "mods/hanfang-sidebar/icons/monitor.svg" : "mods/hanfang-sidebar/icons/server.svg")
          .size(14)
          .flex_none()
          .text_color(this.dead ? t.dim : t.muted),
      )
      .child(div().font_semibold().child(this.name))
      .child(div().flex_1())
      .child(div().size(7).flex_none().rounded_full().bg(this.dead ? t.dim : t.ansi2))
      .child(
        div()
          .text_size(TEXT.caption)
          .text_color(t.dim)
          .child(st?.busy ? "重连中…" : this.dead ? "未连接" : "已连接"),
      );
  }

  tagSection(tags, t) {
    const rows = wrapChips(tags, CARD_W - 20);
    return v_flex()
      .id("machine-card-tags-wrap")
      .flex_none()
      .gap(5)
      .child(this.sectionTitle("标签", "machine-card-tags-edit", "编辑", t, (cx) => this.edit(() =>openTagEditor("machine", this.key, this.name))))
      .when(!tags.length, (el) => el.child(div().text_size(TEXT.caption).text_color(t.dim).child("还没有标签")))
      .children(
        rows.map((row, i) =>
          h_flex()
            .id(`machine-card-tags-${i}`)
            .flex_wrap()
            .gap(3)
            .items_center()
            .children(
              row.map((tag) =>
                TagChip({ ...tag, row: true }, t, { onClick: (cx) => this.pickTag(tag.value, cx) }).id(`card-tag-${i}-${tag.value}`),
              ),
            ),
        ),
      );
  }

  noteSection(lines, t) {
    const { lines: shown, more } = clipLines(lines, NOTE_MAX);
    return v_flex()
      .id("machine-card-notes-wrap")
      .flex_none()
      .gap(5)
      .child(this.sectionTitle("备注", "machine-card-notes-edit", "编辑", t, () => this.edit(() => openMachineNotes(this.key, this.name, { edit: true }))))
      .when(!lines.length, (el) => el.child(div().text_size(TEXT.caption).text_color(t.dim).child("还没有备注")))
      .when(shown.length, (el) =>
        el.child(
          v_flex()
            .id("machine-card-notes")
            .flex_none()
            .gap(1)
            .text_size(TEXT.caption)
            .children(shown.map((line, i) => div().id(`machine-card-note-${i}`).whitespace_pre().child(line || " "))),
        ),
      )
      .when(more > 0, (el) => el.child(div().text_size(TEXT.chip).text_color(t.dim).child(`还有 ${more} 行,点「编辑」看全部`)));
  }

  actions(t) {
    const folded = this.folded();
    const st = this.dead ? RECONN[this.key] : null;
    return h_flex()
      .id("machine-card-actions")
      .flex_none()
      .items_center()
      .gap(6)
      .child(this.button("machine-card-fold", folded ? "展开分组" : "折叠分组", t, (cx) => this.toggleFold(cx)))
      .when(this.dead, (el) =>
        el.child(
          div()
            .id("machine-card-reconnect")
            .px(8)
            .h(22)
            .flex()
            .items_center()
            .rounded(5)
            .cursor_pointer()
            .text_size(TEXT.caption)
            .text_color(t.accent)
            .hover((s) => s.bg(t.hover))
            .on_click((_e, cx) => { cx.stop_propagation(); this.reconnect(cx); })
            .child(st?.busy ? "重连中…" : "重连"),
        ),
      )
      .when(!this.dead, (el) =>
        el.child(
          this.button("machine-card-new-space", "新建空间", t, (cx) => {
            closeOverlay(props()?.overlay);
            run("space.new", { machine: this.isLocal ? "" : this.key });
          }),
        ),
      );
  }

  render() {
    const t = theme();
    const tags = this.tags();
    const lines = this.noteLines();
    const rows = wrapChips(tags, CARD_W - 20);
    const error = this.dead ? RECONN[this.key]?.error : null;
    const { lines: shown } = clipLines(lines, NOTE_MAX);
    // 根节点只管焦点、按键和铺开的位置,不设大小和底色;底下那块卡片才决定看得见的大小,
    // 所以弹层的高度给多了也不会多出一块深色空白(见 machinecard.js 的 cardHeight)。
    return v_flex()
      .id("machine-card")
      .track_focus(this.handle)
      .on_key_down((e) => {
        // 弹层自己管焦点:方向键不做事,esc 和回车都关掉(回车不当成「点第一项」)。
        if (e.key === "escape" || e.key === "enter") closeOverlay(props()?.overlay);
      })
      .child(
        v_flex()
          .id("machine-card-body")
          .w(CARD_W)
          .p(10)
          .gap(8)
          .bg(t.popover)
          .text_size(TEXT.body)
          .text_color(t.foreground)
          .child(this.header(t))
          .when(Boolean(error), (el) => el.child(div().id("machine-card-error").text_size(TEXT.caption).text_color(t.dim).child(error)))
          .child(div().h(1).flex_none().bg(t.border))
          .child(this.tagSection(tags, t))
          .child(this.noteSection(lines, t))
          .child(div().h(1).flex_none().bg(t.border))
          .child(this.actions(t)),
      )
  }
}

// 右键机器头时调用。name 是机器名;dead / error 说明现在连不连得上。
export function openMachineCard(key, name, { dead = false } = {}) {
  const isLocal = key === "__local__";
  const shown = isLocal ? "本机" : name;
  const tags = userTags(loadTags(io()), "machine", key);
  const lines = noteLines(notesOf(loadNotes(io()), key));
  const { lines: shownNotes } = clipLines(lines, NOTE_MAX);
  const error = dead && RECONN[key]?.error;
  const height = cardHeight({
    tagRows: wrapChips(tags, CARD_W - 20).length,
    noteLines: shownNotes.length,
    more: lines.length - shownNotes.length,
    error: Boolean(error),
  });
  openOverlay({
    mod: "hanfang-sidebar",
    kind: "popup",
    width: CARD_W + 20,
    height,
    props: { view: "machine-card", key, name: shown, isLocal, dead },
  });
}
