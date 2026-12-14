// 标签的画法与编辑弹层。药丸形状区分三级:
//   machine  实心胶囊   space  描边胶囊   user  圆角小矩形
// 继承来的标签整体 60% 不透明,一眼分出「自己打的」和「上层传下来的」。
import { div } from "gpui-kit";
import { h_flex, v_flex, InputState, Input } from "gpui-base";
import { closeOverlay, openOverlay, props, theme, shared, setShared, spaces, machines, panes } from "herdr";
import { allTagNames, parseTagInput, setUserTags, saveTags, loadTags, effectiveTags, loadFilter, saveFilter } from "../tags.js";

const TEXT = { chip: 10, caption: 11, body: 12.8 };

// 标签 → 稳定的颜色:同一个名字永远同一个颜色,不同名字大概率不同色。
// GPUI 只收 #rrggbb / #rrggbbaa,不收 hsl(),所以 12 组配色直接写成 hex 表
// (深色底 + 同色系亮字 + 中间描边色,暗色主题下清晰)。
const PALETTE = [
  { bg: "#4a2626", fg: "#e8a0a0", line: "#8a4444" }, // 红
  { bg: "#4a3320", fg: "#e8b48a", line: "#8a6040" }, // 橙
  { bg: "#474020", fg: "#e0cf8a", line: "#8a8040" }, // 黄
  { bg: "#2c4220", fg: "#a8d888", line: "#5a8040" }, // 黄绿
  { bg: "#20423a", fg: "#88d8c0", line: "#408070" }, // 青绿
  { bg: "#1f3d4a", fg: "#8ac8e0", line: "#3f7898" }, // 天蓝
  { bg: "#203650", fg: "#8ab0e8", line: "#4068a0" }, // 蓝
  { bg: "#2c2a52", fg: "#a8a0e8", line: "#5850a8" }, // 靛
  { bg: "#42245c", fg: "#c898e8", line: "#7a48a8" }, // 紫
  { bg: "#4c2050", fg: "#e090d8", line: "#904090" }, // 洋红
  { bg: "#4a2440", fg: "#e08ab8", line: "#904880" }, // 玫红
  { bg: "#3a3a3e", fg: "#b8b8c0", line: "#707078" }, // 灰
];
function hashOf(name) {
  let h = 0;
  for (const ch of String(name ?? "")) h = (h * 31 + ch.codePointAt(0)) >>> 0;
  return PALETTE[h % PALETTE.length];
}
function tagColors(name) {
  return hashOf(name);
}

export function TagChip(tag, t, { onClick = null, onRemove = null, max = null } = {}) {
  const label = tag.label ?? tag.value;
  const c = tagColors(label);
  const base = h_flex()
    // 元素 id:行里的标签带 row- 前缀,免得和工具条里同名的筛选标签重名。
    .id(tag.row ? `row-tag-${tag.kind}-${tag.value}` : `tag-${tag.kind}-${tag.value}`)
    .flex_none()
    .gap(3)
    .items_center()
    // 三种类型三种形状:机器=实心胶囊、空间=描边胶囊、用户=圆角矩形。
    // 颜色都从标签名来(同一标签永远同色),类型只改形状,不抢颜色。
    .when(tag.kind === "machine", (el) => el.px(6).py(1).rounded_full().bg(c.bg).text_color(c.fg))
    .when(tag.kind === "space", (el) => el.px(6).py(1).rounded_full().border_1().border_color(c.line).text_color(c.fg))
    .when(tag.kind === "user", (el) => el.px(5).py(1).rounded(4).bg(c.bg).text_color(c.fg))
    .text_size(TEXT.chip)
    // 可点的标签:手形指针,悬停时底色换成同色系的中间色(轻微变色);点击不冒泡到所在的行。
    .when(Boolean(onClick), (el) => el.cursor_pointer().hover((st) => st.bg(c.line)).on_click((_e, cx) => { cx.stop_propagation(); onClick(cx); }))
    .child(label);
  if (onRemove)
    base.child(
      div()
        .id(`tag-x-${tag.value}`)
        .flex_none()
        .ml(1)
        .text_color(t.muted)
        .cursor_pointer()
        .hover((s) => s.text_color(t.foreground))
        .on_click((_e, cx) => { cx.stop_propagation(); onRemove(cx); })
        .child("×"),
    );
  return base;
}

// 一组标签:最多画 max 个,其余折成 +N。opts.onClick(tag, cx) 时每个标签可点(点 +N 什么都不做,
// hover 详情里看全)。max 之外的 opts 原样传给每个 TagChip。
export function TagRow(tags, t, opts = {}) {
  const max = opts.max ?? 3;
  const shown = tags.slice(0, max);
  const rest = tags.length - shown.length;
  const pick = (tag) => ({ ...opts, row: true, ...(opts.onClick ? { onClick: (cx) => opts.onClick(tag, cx) } : {}) });
  return h_flex()
    .flex_none()
    .gap(3)
    .items_center()
    .children(shown.map((tag) => TagChip(tag, t, pick(tag))))
    .when(rest > 0, (el) => el.child(div().flex_none().text_size(TEXT.chip).text_color(t.dim).child(`+${rest}`)));
}

// 右键「编辑标签…」打开的弹层。props: { kind, key, name, overlay }
//   kind: "machine" | "space" | "term"
//   key : 机器名 / space.id / terminal 地址
export class TagEditor {
  init(_p, cx) {
    this.handle = cx.focus_handle();
    this.handle.focus();
    const p = props();
    this.kind = p.kind;
    this.key = p.key;
    this.name = p.name;
    this.store = loadTags({ shared, setShared });
    this.input = InputState.new({ placeholder: "新标签,回车添加(逗号分隔)" });
    this.input.on("submit", (_e, cx) => this.add(cx));
    this.input.on("change", (_e, cx) => cx.notify());
    this.input.focus();
  }

  own() {
    return this.store[this.kind]?.[this.key] ?? [];
  }

  add(cx) {
    const values = parseTagInput(this.input.value());
    if (!values.length) return;
    this.store = setUserTags(this.store, this.kind, this.key, [...this.own(), ...values]);
    saveTags({ shared, setShared }, this.store);
    this.input.set_value("");
    cx.notify();
  }

  remove(value, cx) {
    this.store = setUserTags(this.store, this.kind, this.key, this.own().filter((v) => v !== value));
    saveTags({ shared, setShared }, this.store);
    cx.notify();
  }

  render() {
    const t = theme();
    const suggestions = allTagNames(this.store, { spaces: [], machines: [] }).filter((n) => !this.own().includes(n));
    return v_flex()
      .id("tag-editor")
      .track_focus(this.handle)
      .w(300)
      .p(10)
      .gap(8)
      .bg(t.popover)
      .text_size(TEXT.body)
      .text_color(t.foreground)
      .on_key_down((e, cx) => {
        if (e.key === "escape") closeOverlay(props()?.overlay);
      })
      .child(
        h_flex()
          .items_center()
          .justify_between()
          .child(div().font_semibold().child("标签"))
          .child(div().text_size(TEXT.caption).text_color(t.dim).child(this.name)),
      )
      .when(this.own().length, (el) =>
        el.child(
          h_flex()
            .flex_wrap()
            .gap(4)
            .children(this.own().map((value) => TagChip({ value, label: value, kind: "user" }, t, { onRemove: (cx) => this.remove(value, cx) }))),
        ),
      )
      .child(Input.new(this.input).h(28).px(8).rounded(6).border_1().border_color(t.border).bg(t.input).text_size(TEXT.caption))
      .when(suggestions.length, (el) =>
        el.child(
          h_flex()
            .flex_wrap()
            .gap(3)
            .children(
              suggestions.slice(0, 12).map((n) =>
                div()
                  .id(`tag-suggest-${n}`)
                  .flex_none()
                  .px(4)
                  .py(1)
                  .rounded(4)
                  .text_size(TEXT.chip)
                  .text_color(t.dim)
                  .cursor_pointer()
                  .hover((s) => s.bg(t.hover).text_color(t.foreground))
                  .on_click((_e, cx) => {
                    this.store = setUserTags(this.store, this.kind, this.key, [...this.own(), n]);
                    saveTags({ shared, setShared }, this.store);
                    cx.notify();
                  })
                  .child(n),
              ),
            ),
        ),
      );
  }
}

// 打开标签编辑弹层:kind/key 见 TagEditor;name 是弹层标题里显示的对象名。
export function openTagEditor(kind, key, name) {
  openOverlay({
    mod: "hanfang-sidebar",
    kind: "popup",
    width: 320,
    height: 220,
    props: { view: "tag-editor", kind, key, name },
  });
}


// 标签筛选弹层:列出所有对象的有效标签(去重),点选/取消筛选。props: { overlay }
export class TagPicker {
  init(_p, cx) {
    this.handle = cx.focus_handle();
    this.handle.focus();
  }
  render() {
    const t = theme();
    const io = { shared, setShared };
    const store = loadTags(io);
    const filter = loadFilter(io);
    const ctx = { spaces: spaces(), machines: machines(), panes: panes() };
    // 候选 = 每个对象的有效标签去重;machine/space 的自动标签也在,所以能按机器/空间筛。
    // 关键:除了「当前活着的对象」,还要遍历 store 里有用户标签的 key——
    // 否则断连机器(没有 space 挂靠、spaces() 里不出现)的用户标签永远进不了候选。
    const byKind = { machine: new Map(), space: new Map(), user: new Map() };
    const add = (tag) => {
      const bucket = tag.kind === "machine" ? "machine" : tag.kind === "space" ? "space" : "user";
      if (!byKind[bucket].has(tag.value)) byKind[bucket].set(tag.value, tag);
    };
    const keysOf = (kind) => new Set([
      ...(store[kind] ? Object.keys(store[kind]) : []),
      ...{
        machine: [...machines().filter((m) => m.name).map((m) => m.name), "__local__"],
        space: spaces().map((s) => s.id),
        term: panes().filter((p) => p.terminal).map((p) => p.terminal),
      }[kind],
    ]);
    for (const kind of ["machine", "space", "term"]) {
      for (const key of keysOf(kind)) {
        for (const tag of effectiveTags(store, kind, key, ctx)) add(tag);
      }
    }
    const sections = [
      { title: "机器", tags: [...byKind.machine.values()] },
      { title: "空间", tags: [...byKind.space.values()] },
      { title: "自定义", tags: [...byKind.user.values()] },
    ].filter((s) => s.tags.length);
    const all = sections.flatMap((s) => s.tags);
    const norm = (v) => String(v).toLowerCase();
    const active = new Set(filter.map(norm));
    // 一个标签的选项:chip 本体就是整行的可点区域(不再是「整行 + 右侧勾」)。
    const option = (tag) => {
      const on = active.has(norm(tag.value));
      return h_flex()
        .id(`tag-pick-${tag.value}`)
        .h(22)
        .cursor_pointer()
        .when(on, (el) => el.opacity(1))
        .when(!on, (el) => el.opacity(0.75))
        .on_click((_e, cx) => {
          const next = on ? filter.filter((v) => norm(v) !== norm(tag.value)) : [...filter, tag.value];
          saveFilter(io, next);
          cx.notify();
        })
        .child(TagChip(tag, t))
        .when(on, (el) => el.child(div().ml(2).text_size(10).text_color(t.accent).child("✓")));
    };
    return v_flex()
      .id("tag-picker")
      .track_focus(this.handle)
      .w(300)
      // 弹层高度固定在 overlay 的 height 上,里面自己滚:标签多时出滚动条,不会溢出。
      .h(340)
      .p(6)
      .gap(2)
      .bg(t.popover)
      .text_size(TEXT.caption)
      .on_key_down((e, cx) => {
        if (e.key === "escape") closeOverlay(props()?.overlay);
      })
      .child(div().px(4).py(3).flex_none().text_color(t.dim).child("按标签筛选"))
      .when(!all.length, (el) => el.child(div().px(4).py(6).text_color(t.dim).child("还没有标签 — 右键机器 / 空间 / 终端可以添加")))
      .child(
        v_flex()
          .id("tag-picker-list")
          .flex_1()
          .min_h(0)
          .overflow_y_scrollbar()
          .children(
            sections.flatMap((section, i) => [
              ...(i > 0 ? [div().mx(4).mt(4).h(1).flex_none().bg(t.border)] : []),
              div().px(4).pt(i > 0 ? 4 : 2).pb(2).flex_none().text_size(10).text_color(t.dim).child(section.title),
              // 横向流式排列:一行放得下就并排,放不下自动换行。
              h_flex()
                .flex_wrap()
                .px(6)
                .pb(2)
                .gap(4)
                .children(section.tags.map(option)),
            ]),
          ),
      );
  }
}

export function openTagPicker() {
  openOverlay({ mod: "hanfang-sidebar", kind: "popup", width: 300, height: 340, props: { view: "tag-picker" } });
}
