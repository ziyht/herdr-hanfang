// 汉坊·终端清单弹层:悬停轨道图标时在指针处弹出,展示整个空间的终端,
// 触发的那个高亮。等宽排版、字段分色,字体跟随应用的 UI 配置(settings())。
// 关闭自管理:指针进入过弹层则在离开时关;从未进入且超过 0.7s 也关。
import { div, svg, View } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { theme, settings, props, closeOverlay, setShared, run } from "herdr";

const K = (n) => (n >= 1e6 ? `${(n / 1e6).toFixed(1).replace(/\.0$/, "")}M` : n >= 1000 ? `${Math.round(n / 1000)}k` : String(n));

export default class Tip extends View {
  init(_props, cx) {
    // 关闭由 hanfang-spaces 的看门狗统一裁决;这里只上报自身悬停,
    // 外加一个 60s 泄漏保险(看门狗所在 mod 被换布局等情况)。
    this.gen = null;
    cx.timer.every(60000, () => {
      const ov = props()?.overlay;
      if (ov) closeOverlay(ov);
    });
  }

  render() {
    const t = theme();
    const s = settings();
    const font = (s && s.ui_font) || "Menlo";
    // 弹层比界面字号收 1.5(12.5→11);等宽字体观感偏大,克制一点。
    const size = Math.max(9, ((s && s.ui_font_size) || 12.5) - 1.5);
    const lines = props()?.lines ?? [];
    return v_flex()
      .id("hanfang-tip")
      .size_full()
      .p(6)
      .gap(1)
      .bg(t.popover)
      .font_family(font)
      .on_hover((h) => {
        if (this.gen === null) this.gen = props()?.gen;
        setShared("hanfang.tip.hover", { gen: this.gen, hover: h });
      })
      .children(lines.map((l) => this.row(l, t, font, size)));
  }

  // 目录名那一行(l.head = true):悬停清单里把终端按目录分段时,每段前面的标题。只是文字,不响应点击,
  // 没有自己的底色和线条;长目录名由调用方按中间省略好再传进来。目录是 git 仓库时(l.branch)
  // 后面跟分叉图标和分支名(主题的强调色和次要文字色),放不下时分支名在末尾省略;悬停看完整的目录和分支(l.full)。
  header(l, t, font, size) {
    const mono = (el) => el.font_family(font).text_size(size);
    return h_flex()
      .id(`tip-head-${l.key}`)
      .h(size + 7)
      .px(4)
      .items_center()
      .gap(4)
      .text_color(t.dim)
      .when(l.full, (el) => el.tooltip(l.full))
      .child(mono(div()).min_w(0).overflow_hidden().whitespace_nowrap().truncate().flex_1().child(l.name))
      .when(l.branch, (el) =>
        el
          .child(svg("mods/hanfang-sidebar/icons/git-branch.svg").size(9).flex_none().text_color(t.accent))
          .child(mono(div()).min_w(0).max_w(140).overflow_hidden().whitespace_nowrap().truncate().text_color(t.muted).child(l.branch)),
      );
  }

  row(l, t, font, size) {
    const mono = (el) => el.font_family(font).text_size(size);
    if (l.head) return this.header(l, t, font, size);
    return h_flex()
      .id(`tip-${l.key}`)
      .h(size + 7)
      .px(4)
      .mx(-4)
      .rounded(5)
      .items_center()
      .gap(7)
      .text_size(size)
      .cursor_pointer()
      .hover((s) => s.bg(t.hover))
      .on_click(() => {
        // 跳到对应终端:切标签页 + 聚焦,然后收起弹层
        run("tab.select", { id: l.tab });
        run("pane.focus", { terminal: l.terminal });
        const ov = props()?.overlay;
        if (ov) closeOverlay(ov);
      })
      .child(mono(div()).w(12).flex_none().text_color(t.accent).child(l.mine ? "▶" : ""))
      .child(
        mono(div())
          .flex_1()
          .min_w(0)
          .truncate()
          .text_color(l.mine ? t.foreground : t.muted)
          .child(l.name),
      )
      .when(l.program, (el) =>
        el.child(mono(div()).flex_none().text_color(t.dim).child(l.program)),
      )
      .when(Number.isFinite(l.pct), (el) => {
        // 占比与用量同色:<50% 绿,50–80% 黄,>80% 红
        const ctxColor = l.pct >= 80 ? t.ansi1 : l.pct >= 50 ? t.ansi3 : t.ansi2;
        return el
          .child(mono(div()).flex_none().text_color(ctxColor).child(`${l.pct}%`))
          .when(l.tokens, (e2) =>
            e2.child(mono(div()).flex_none().text_color(ctxColor).child(l.tokens)),
          );
      });
  }
}
