// 汉坊·配置页:浮在界面上的一个窗口(Herdr 的 dialog 弹层),Esc 或点窗口外面关闭。
// 左边是分类:「开关」和「汉坊 mod」。新增分页时在 PAGES 里加一项和一个画法(modsPage 那样)。
// 设置的读写和联动规则都在 prefs.js(不 import herdr),改一项是写一次共享状态,所有 mod 跟着重画。
// 「汉坊 mod」一页的名单、分类、依赖、挪目录都在 mods.js(不 import herdr);启用还是停用只看目录在哪。
// 只用 Herdr 的主题颜色(theme()),不写死色值;除了开关的滑块,不加线条和色块。
import { mkdir, readdir } from "fs/promises";
import { div, View } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { theme, shared, setShared, run, layout, appHome, checking, exec } from "herdr";
import { loadPrefs, savePrefs, restoreDefaults, toggled, stepped, ITEMS, SECTIONS, itemDim } from "./prefs.js";
import { MODS, KINDS, SOURCES, bySource, sourceOf, usedBy, mod, readState, setEnabled, movedSince, shownBlocks, panelShowing, panelCommands } from "./mods.js";

const io = () => ({ shared, setShared });
const TEXT = { title: 13, body: 13, note: 11, nav: 12.5 };

// 页面的分类。
const PAGES = [{ id: "switches", title: "开关" }, { id: "mods", title: "汉坊 mod" }];

// 挪目录要用的三件事。Herdr 给 mod 的 fs 只能建目录和列目录,不能改名,所以挪动用 mv;
// 路径都当参数传给 mv,不经过 shell。名字来自写死的名单(mods.js),不会有别的值。
async function names(dir) {
  try {
    return await readdir(dir);
  } catch (e) {
    // 目录不存在就是空的(Herdr 的 readdir 不给错误码,只给一句话);别的错误(没有权限等)照常抛出。
    if ((e && e.code === "ENOENT") || /No such file or directory/.test(String(e?.message ?? e))) return [];
    throw e;
  }
}
const fileIo = () => ({
  appHome: appHome(),
  names,
  mkdir: (p) => mkdir(p, { recursive: true }),
  move: async (from, to) => {
    const r = await exec("mv", ["--", from, to], { timeout: 10000 });
    if (r.code !== 0) throw new Error(r.stderr || `mv 没有做成(退出码 ${r.code})`);
  },
});

const NUMBER_TEXT = (v) => (Number.isInteger(v) ? String(v) : String(Math.round(v * 100) / 100));

export default class Settings extends View {
  init(_p, cx) {
    this.page = "switches";
    // 「汉坊 mod」一页:每个 mod 的目录在哪(states)、窗口刚打开时在哪(first),
    // 以及和那时相比挪过哪些(pending,重启后才生效)。
    this.states = null;
    this.first = null;
    this.pending = [];
    this.message = "";
    this.readFailed = false;
    this.scanning = false;
    this.handle = cx.focus_handle();
    this.handle.focus();
    if (!checking()) this.scan(cx);
  }

  // 读完目录后记下来:第一次读到的当作起点,之后和起点不同的是要重启才生效的那些。
  takeStock() {
    if (this.states === null) return;
    if (this.first === null) this.first = this.states;
    this.pending = movedSince(this.first, this.states);
  }

  // 看一遍每个 mod 的目录在 mods/ 还是 mods-disabled/。每次打开窗口、进到 mod 页、每挪一次都重看:
  // 窗口开着时别的东西(比如 install.sh)也可能挪过目录,页面以目录为准。
  scan(cx) {
    if (this.scanning) return;
    this.scanning = true;
    cx.spawn(async (cx) => {
      try {
        this.states = await readState(fileIo());
        if (this.readFailed) {
          this.readFailed = false;
          this.message = "";
        }
      } catch (e) {
        this.readFailed = true;
        this.message = `没能读出 mod 的目录:${e instanceof Error ? e.message : String(e)}`;
      }
      this.takeStock();
      this.scanning = false;
      cx.notify();
    });
  }

  // 停用或启用一个 mod:挪目录,再看一眼目录。之后提示重启,不自己重启。
  async move(name, on, cx) {
    this.message = "";
    try {
      const r = await setEnabled(name, on, fileIo());
      if (r.error) this.message = `${mod(name).title}:${r.error}`;
      this.states = await readState(fileIo());
    } catch (e) {
      this.message = `${mod(name)?.title ?? name}:没能挪动:${e instanceof Error ? e.message : String(e)}`;
    }
    this.takeStock();
    cx.notify();
  }

  // 改一项:写进共享状态(其它 mod 每次渲染都现读,所以立刻生效)。
  set(key, value, cx) {
    savePrefs(io(), { [key]: value });
    cx.notify();
  }

  // 开关:一枚滑块,开着是强调色。
  toggle(item, on, t, onClick) {
    return h_flex()
      .id(`hf-set-${item.key}`)
      .flex_none()
      .w(34)
      .h(20)
      .relative()
      .rounded_full()
      .bg(on ? t.accent : t.border)
      .cursor_pointer()
      .hover((s) => s.bg(on ? t.accent : t.muted))
      .on_click(onClick ?? ((_e, cx) => this.set(item.key, toggled(loadPrefs(io()), item.key)[item.key], cx)))
      .child(
        div()
          .absolute()
          .top(2)
          .size(16)
          .rounded_full()
          .bg(on ? t.accent_foreground : t.foreground)
          .left(on ? 16 : 2),
      );
  }

  // 多选一:几段文字并排,选中的用正常文字色,其余是次要文字色。没有底色和线条。
  choice(item, value, t) {
    return h_flex()
      .flex_none()
      .gap(10)
      .items_center()
      .text_size(TEXT.body)
      .children(
        item.options.map(([id, label]) =>
          h_flex()
            .id(`hf-set-${item.key}-${id}`)
            .h(22)
            .px(2)
            .items_center()
            .rounded(5)
            .cursor_pointer()
            .text_color(id === value ? t.foreground : t.dim)
            .when(id === value, (el) => el.font_semibold())
            .hover((s) => s.bg(t.hover).text_color(t.foreground))
            .on_click((_e, cx) => this.set(item.key, id, cx))
            .child(label),
        ),
      );
  }

  // 数值:两边「−」「+」,中间是现在的数。
  number(item, value, t) {
    const button = (mark, direction) =>
      div()
        .id(`hf-set-${item.key}-${direction > 0 ? "up" : "down"}`)
        .size(22)
        .flex_none()
        .flex()
        .items_center()
        .justify_center()
        .rounded(5)
        .text_color(t.muted)
        .cursor_pointer()
        .hover((s) => s.bg(t.hover).text_color(t.foreground))
        .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
        .on_click((_e, cx) => this.set(item.key, stepped(item, value, direction), cx))
        .child(mark);
    return h_flex()
      .flex_none()
      .gap(4)
      .items_center()
      .text_size(TEXT.body)
      .child(button("−", -1))
      .child(
        // 数字和单位各占一块,不写成一个字符串:窄列里字符串会在空格处折行。
        h_flex()
          .w(item.unit === "px" ? 46 : 50)
          .flex_none()
          .justify_center()
          .items_baseline()
          .gap(3)
          .child(div().flex_none().text_color(t.foreground).child(NUMBER_TEXT(value)))
          .child(div().flex_none().text_color(t.dim).child(item.unit)),
      )
      .child(button("+", 1));
  }

  control(item, p, t) {
    if (item.type === "toggle") return this.toggle(item, p[item.key], t);
    if (item.type === "choice") return this.choice(item, p[item.key], t);
    return this.number(item, p[item.key], t);
  }

  // 文字按钮:和分段选项里的文字一个样子,没有底色和线条。
  textButton(id, label, t, onClick) {
    return h_flex()
      .id(id)
      .h(24)
      .px(6)
      .flex_none()
      .items_center()
      .rounded(6)
      .text_size(TEXT.note)
      .text_color(t.dim)
      .cursor_pointer()
      .hover((s) => s.bg(t.hover).text_color(t.foreground))
      .on_click(onClick)
      .child(label);
  }

  // 界面里的块:显示或隐藏。走布局命令,标签栏上的面板按钮走的也是这两条,所以和它读同一份布局状态。
  setBlock(entry, show, cx) {
    const commands = entry.panel ? panelCommands(show, entry.panel) : entry.blocks.map((id) => ({ name: show ? "layout.show" : "layout.hide", args: { id } }));
    for (const c of commands) run(c.name, c.args);
    // 命令是排队执行的,等它落到布局上再重画。
    cx.timer.after(120, () => cx.notify());
  }

  // 通用的一行:左边是说明文字,右边是一个控件。
  line(id, texts, control, t) {
    return h_flex()
      .id(`hf-row-${id}`)
      .flex_none()
      .items_center()
      .gap(16)
      .py(5)
      .child(
        v_flex()
          .flex_1()
          .min_w(0)
          .gap(2)
          .children(texts),
      )
      .when(!!control, (el) => el.child(control));
  }

  modRow(entry, t) {
    const state = this.states?.[entry.name] ?? null;
    const status = (text) => div().flex_none().text_size(TEXT.note).text_color(t.dim).child(text);
    const title = h_flex().gap(8).items_baseline().text_size(TEXT.body).text_color(t.foreground).child(entry.title);
    // 英文名就是目录名,用小一号的次要文字色。
    title.child(div().flex_none().text_size(TEXT.note).text_color(t.muted).child(entry.name));
    const notes = [div().min_w(0).text_size(TEXT.note).text_color(t.dim).child(entry.desc)];
    const users = usedBy(entry.name).map((u) => mod(u).title).join("、");
    let control = null;
    if (entry.kind === "block") {
      // 面板:外面那一栏露出来、并且选中的是它,才算显示。其它的块:块和它的上级都没有隐藏。
      // known 为假(当前布局里没有这些块)时不给开关。
      const showing = entry.panel ? panelShowing(layout(), entry.panel) : null;
      const shown = entry.panel ? { known: showing !== null, shown: showing === true } : shownBlocks(entry, layout());
      control = shown.known
        ? this.toggle(
            { key: `mod-${entry.name}` },
            shown.shown,
            t,
            (_e, cx) => this.setBlock(entry, !shown.shown, cx),
          )
        : null;
      title.child(status(!shown.known ? "当前布局里没有这个块" : shown.shown ? "显示中" : "已隐藏,仍在运行"));
    } else {
      if (state === null) title.child(status("正在读取…"));
      else if (state === "disabled") title.child(status("已停用"));
      else if (state === "both" || state === "missing") title.child(status(state === "both" ? "mods/ 和 mods-disabled/ 里都有它" : "两个目录里都没有它"));
      if (state === "enabled" || state === "disabled") {
        if (entry.unused) title.child(status("当前布局未使用"));
        if (this.pending.includes(entry.name)) title.child(status("重启后生效"));
        if (entry.kind === "toggle") control = this.toggle({ key: `mod-${entry.name}` }, state === "enabled", t, (_e, cx) => this.move(entry.name, state !== "enabled", cx));
      }
    }
    if (users) notes.push(div().min_w(0).text_size(TEXT.note).text_color(t.dim).child(`被 ${users} 使用${entry.kind === "dep" ? ",不能停用" : ""}`));
    if (entry.note) notes.push(div().min_w(0).text_size(TEXT.note).text_color(t.dim).child(entry.note));
    return this.line(`mod-${entry.name}`, [title, ...notes], control, t);
  }

  // 「汉坊 mod」页:三段,每段一行小标题和一句说明;段里按来源再分小组,每组一行来源标题。
  modsPage() {
    const t = theme();
    if (this.states === null) return [div().text_size(TEXT.note).text_color(t.dim).child("正在读取…")];
    const out = [];
    for (const kind of KINDS) {
      out.push(div().flex_none().pt(8).pb(1).text_size(TEXT.note).text_color(t.dim).child(kind.title));
      out.push(div().flex_none().text_size(TEXT.note).text_color(t.dim).child(kind.hint));
      for (const { source, entries } of bySource(kind.id)) {
        out.push(div().flex_none().pt(4).pb(1).text_size(TEXT.note).text_color(t.dim).child(`来源:${source.title}`));
        for (const entry of entries) out.push(this.modRow(entry, t));
      }
    }
    return out;
  }

  row(item, p, t) {
    const dim = itemDim(item, p);
    return h_flex()
      .id(`hf-row-${item.key}`)
      .flex_none()
      .items_center()
      .gap(16)
      .py(5)
      .child(
        v_flex()
          .flex_1()
          .min_w(0)
          .gap(2)
          // 多值开关把现在的值写在标题后面;文字变淡 = 它被上面关联的开关关掉了,现在不起作用。
          .child(
            h_flex()
              .gap(6)
              .items_baseline()
              .text_size(TEXT.body)
              .text_color(dim ? t.dim : t.foreground)
              .child(item.title)
              .when(item.type === "toggle" && item.on, (el) =>
                el.child(div().text_size(TEXT.note).text_color(dim ? t.dim : t.muted).child(p[item.key] ? item.on : item.off)),
              ),
          )
          .when(item.note, (el) => el.child(div().min_w(0).text_size(TEXT.note).text_color(t.dim).child(item.note))),
      )
      .child(this.control(item, p, t));
  }

  // 开关页:按小标题分段,有关联的项挨着放(清单延迟、分段、分组、分支、重读)。
  switchesPage(p, t) {
    const out = [];
    for (const section of SECTIONS) {
      out.push(div().flex_none().pt(8).pb(2).text_size(TEXT.note).text_color(t.dim).child(section.title));
      for (const item of ITEMS.filter((i) => i.section === section.id)) out.push(this.row(item, p, t));
    }
    return out;
  }

  render() {
    const t = theme();
    const p = loadPrefs(io());
    return v_flex()
      .id("hanfang-settings")
      .size_full()
      .p(14)
      .pb(10)
      .text_size(TEXT.body)
      .child(
        h_flex()
          .flex_none()
          .items_baseline()
          .justify_between()
          .pb(10)
          .child(div().text_size(14).font_semibold().text_color(t.foreground).child("汉坊"))
          .child(div().text_size(TEXT.note).text_color(t.dim).child(this.page === "mods" ? "隐藏立即生效 · 停用或启用后要重启 · Esc 或点击窗口外关闭" : "改动立即生效 · Esc 或点击窗口外关闭")),
      )
      .child(
        h_flex()
          .flex_1()
          .min_h(0)
          .gap(14)
          // 左边的分类。将来新增分页在这里多一项即可。
          .child(
            v_flex()
              .flex_none()
              .w(68)
              .gap(2)
              .children(
                PAGES.map((page) =>
                  h_flex()
                    .id(`hf-page-${page.id}`)
                    .h(26)
                    .px(6)
                    .items_center()
                    .rounded(6)
                    .cursor_pointer()
                    .text_size(TEXT.nav)
                    .text_color(page.id === this.page ? t.foreground : t.dim)
                    .hover((s) => s.bg(t.hover).text_color(t.foreground))
                    .on_click((_e, cx) => {
                      this.page = page.id;
                      // 进到 mod 页时重新看一遍目录:窗口开着的时候别的东西(比如 install.sh)可能挪过。
                      if (page.id === "mods") this.scan(cx);
                      cx.notify();
                    })
                    .child(page.title),
                ),
              ),
          )
          .child(
            v_flex()
              .flex_1()
              .min_w(0)
              .min_h(0)
              .overflow_y_scrollbar()
              .mode("scrolling")
              .children(this.page === "mods" ? this.modsPage() : this.switchesPage(p, t)),
          ),
      )
      .child(
        h_flex()
          .flex_none()
          .items_center()
          .justify_end()
          .gap(10)
          .pt(6)
          // mod 页:有改动时提示重启,旁边放重启按钮;平时和出错时显示一行说明。
          .when(this.page === "mods" && this.message, (el) => el.child(div().text_size(TEXT.note).text_color(t.foreground).child(this.message)))
          .when(
            this.page === "mods" && !this.message && this.pending.length > 0,
            (el) => el.child(div().text_size(TEXT.note).text_color(t.dim).child("重启 Herdr 后生效")),
          )
          .when(this.page === "mods" && this.pending.length > 0, (el) =>
            el.child(this.textButton("hf-mod-restart", "重启界面", t, (_e, _cx) => run("app.restart"))),
          )
          .when(this.page === "switches", (el) =>
            el.child(
              this.textButton("hf-set-defaults", "恢复默认", t, (_e, cx) => {
                restoreDefaults(io());
                cx.notify();
              }),
            ),
          ),
      );
  }
}
