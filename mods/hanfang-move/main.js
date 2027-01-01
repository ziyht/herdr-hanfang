// 汉坊·移动标签页:把整个标签页(所有窗格和分屏)挪到同一台机器的另一个空间,终端不停。
// 入口:终端右键菜单的「移动标签页到空间…」(hanfang-menu),或命令面板的「移动标签页到其它空间…」
// (移动焦点所在的标签页)。怎么移见 move.js,真实操作见 io.js。这里只做选目标空间的弹层。
import { div } from "gpui-kit";
import { h_flex, v_flex, InputState, Input } from "gpui-base";
import { run, hc, panes, terminals, spaces, focused, props, theme, notify, closeOverlay } from "herdr";
import { plan, move } from "./move.js";
import { moveIo } from "./io.js";

const TEXT = { title: 13.5, body: 12.5, caption: 11 };
const sleep = (cx, ms) => cx.sleep(ms);

export default class MovePicker {
  init(_given, cx) {
    const p = props() ?? {};
    // 菜单会指明窗格;从命令面板打开时是焦点所在的标签页。
    const fromMenu = Boolean(p.tab || p.pane);
    this.plan = plan({ tab: fromMenu ? p.tab : focused()?.tab, pane: p.pane, spaces: spaces(), panes: panes() });
    this.filter = "";
    this.at = 0;
    this.busy = false;
    this.error = null;
    this.handle = cx.focus_handle();
    this.handle.focus();
    this.input = InputState.new({ placeholder: "筛选空间…" });
    this.input.on("change", (_e, cx) => {
      this.filter = this.input.value();
      this.at = 0;
      cx.notify();
    });
    this.input.on("submit", (_e, cx) => this.choose(cx));
    this.input.focus();
  }

  rows() {
    const q = this.filter.trim().toLowerCase();
    return (this.plan?.targets ?? []).filter((s) => !q || s.name.toLowerCase().includes(q) || (s.branch ?? "").toLowerCase().includes(q));
  }

  choose(cx) {
    const target = this.rows()[this.at];
    if (!target || this.busy) return;
    this.busy = true;
    this.error = null;
    cx.notify();
    cx.spawn(async (cx) => {
      try {
        const r = await move(this.plan, target, moveIo(cx, this.plan.machine));
        closeOverlay(props()?.overlay);
        // 正在看的就是这一页:跟着它过去,别让眼前突然换成别的标签页。
        if (this.plan.shown) {
          run("space.select", { id: target.id });
          run("tab.select", { id: r.tab });
        }
        notify({
          title: `已把「${this.plan.name}」移到 ${target.name}`,
          body: r.stale ? `有 ${r.stale} 个终端的空间标签没更新,按空间归组时可能仍算在原空间。` : null,
          level: r.stale ? "warning" : "success",
          timeout: 4000,
        });
      } catch (e) {
        this.error = String(e?.message ?? e);
      }
      this.busy = false;
      cx.notify();
    });
  }

  render() {
    const t = theme();
    const rows = this.rows();
    const at = Math.min(this.at, Math.max(rows.length - 1, 0));
    const row = (s, i) =>
      h_flex()
        .id(`move-tab-to-${s.id}`)
        .h(28)
        .flex_none()
        .px(8)
        .gap(8)
        .items_center()
        .rounded(6)
        .cursor_pointer()
        .bg(i === at ? t.selected : "#00000000")
        .hover((st) => st.bg(t.hover))
        .on_click((_e, cx) => {
          this.at = i;
          this.choose(cx);
        })
        .child(div().min_w(0).truncate().text_color(t.foreground).child(s.name))
        .when(Boolean(s.branch), (el) => el.child(div().min_w(0).truncate().flex_1().text_size(TEXT.caption).text_color(t.dim).child(s.branch)))
        .when(!s.branch, (el) => el.child(div().flex_1()))
        .child(div().flex_none().text_size(TEXT.caption).text_color(t.dim).child(`${s.tabs.length} 个标签页`));
    return v_flex()
      .id("move-picker")
      .track_focus(this.handle)
      .w(300)
      .h(280)
      .p(8)
      .gap(6)
      .bg(t.popover)
      .text_size(TEXT.body)
      .text_color(t.foreground)
      .on_key_down((e, cx) => {
        if (e.key === "escape" && !this.busy) closeOverlay(props()?.overlay);
        else if (e.key === "down" && rows.length) { this.at = (at + 1) % rows.length; cx.notify(); }
        else if (e.key === "up" && rows.length) { this.at = (at + rows.length - 1) % rows.length; cx.notify(); }
      })
      .child(
        h_flex()
          .items_center()
          .justify_between()
          .flex_none()
          .child(div().font_semibold().text_size(TEXT.title).child("移动标签页到空间"))
          .child(div().text_size(TEXT.caption).text_color(t.dim).child("同一台机器")),
      )
      .when(!this.plan, (el) =>
        el.child(div().px(4).py(6).flex_none().text_color(t.dim).child("没有可移动的标签页:焦点不在一个终端窗格上。")),
      )
      .when(this.plan, (el) =>
        el
          .child(
            h_flex()
              .px(4)
              .flex_none()
              .gap(6)
              .items_center()
              .child(div().min_w(0).truncate().text_size(TEXT.caption).text_color(t.dim).child(`「${this.plan.name}」· ${this.plan.panes} 个窗格,名字、分屏和比例都原样保留`)),
          )
          .when(!this.plan.targets.length, (x) =>
            x.child(div().px(4).py(6).flex_none().text_color(t.dim).child(`${this.plan.from?.name ?? "这台机器"} 是这台机器上唯一的空间,没有别处可去。`)),
          )
          .when(this.plan.targets.length > 0 && this.plan.last, (x) =>
            x.child(div().px(4).flex_none().text_size(TEXT.caption).text_color(t.dim).child(`${this.plan.from?.name ?? "原空间"} 只剩这一页,移走后它会空着。`)),
          )
          .when(this.plan.targets.length, (x) =>
            x.child(
              Input.new(this.input)
                .h(28)
                .flex_none()
                .px(8)
                .rounded(6)
                .border_1()
                .border_color(t.border)
                .bg(t.input)
                .text_size(TEXT.caption),
            ),
          ),
      )
      .when(rows.length > 0, (el) =>
        el.child(
          v_flex()
            .id("move-picker-list")
            .flex_1()
            .min_h(0)
            .overflow_y_scrollbar()
            .children(rows.map(row)),
        ),
      )
      .when(this.plan?.targets.length > 1 && !rows.length, (el) =>
        el.child(div().px(4).py(6).flex_none().text_color(t.dim).child("没有匹配的空间")),
      )
      .when(this.busy, (el) => el.child(div().px(4).flex_none().text_color(t.dim).child("正在移动…")))
      .when(Boolean(this.error), (el) => el.child(div().px(4).flex_none().text_color(t.blocked).child(this.error)))
      .when(!this.busy && !this.error && rows.length, (el) =>
        el.child(
          div()
            .px(4)
            .flex_none()
            .text_size(TEXT.caption)
            .text_color(t.dim)
            .child("↑↓ 选择 · ↵ 移动 · esc 取消"),
        ),
      );
  }
}
