// 汉坊·配置页:浮在界面上的一个窗口(Herdr 的 dialog 弹层),Esc 或点窗口外面关闭。
// 左栏是四个分类(侧栏、标签栏、会话恢复、mods),右栏顶上是搜索框,中间是可滚动的内容(设置页每组分一张卡片),底下是底栏。
// 分组、摘要、变暗的原因、搜索和「和默认值不同」的计数在 layout.js(不 import herdr);
// 设置的读写和联动规则都在 prefs.js(不 import herdr),改一项是写一次共享状态,所有 mod 跟着重画。
// 「mods」一页用两个切换按钮(汉坊 mod、社区 mod)一次显示一组:名单、功能说明、依赖、汉坊改动、按来源分组、搜索、
// 挪目录在 mods.js,社区 mod 的上游版本和检查更新的判断在 upstreams.js,联网和记录文件在 modupdate.js;启用还是停用只看目录在哪。
// 只用 Herdr 的主题颜色(theme()),不写死色值。
import { mkdir, readdir } from "fs/promises";
import { div, svg, View } from "gpui-kit";
import { v_flex, h_flex, Input, InputState, SliderState, Slider, SliderTrack, SliderIndicator, SliderThumb } from "gpui-base";
import { theme, shared, setShared, run, layout, appHome, checking, exec, readTextFile, updates, openOverlay, closeOverlay, props } from "herdr";
import { loadPrefs, savePrefs, restoreDefaults, toggled, stepped, ITEMS, ITEM, itemDim } from "./prefs.js";
import { PAGES, groupsOf, dimReason, searchGroups, countItems, isChanged, changedCount, numberText } from "./layout.js";
import {
  MODS, DISABLED_DIR, byGroup, groupOf, searchMods, readVersion, mod, readState, setEnabled, movedSince, shownBlocks, panelShowing, panelCommands, usedBy, needs,
  featuresOf, settingsPage, editsOf, sources, sourceHint, searchBoth, loadGroup, saveGroup,
} from "./mods.js";
import { UPSTREAMS, hasUpdate, isFresh, localText, remoteText, mergeCheck, parseRecord, exportList } from "./upstreams.js";
import { fetchUpdates, loadRecord, saveRecord, recordPath } from "./modupdate.js";

const io = () => ({ shared, setShared });
const TEXT = { body: 13, title: 13.5, note: 12, small: 11.5 };
const ICON = "mods/hf-settings/icons/";
// 搜索框占位的时候,按这个键把焦点挪到搜索框。
const SEARCH_KEY = "/";

// 每个 mod 自己的版本:读 <配置目录>/mods/<名>/mod.json 顶上的 version。读不到的记成 null,页面上写「未设版本」或「未记录」。
async function readVersions(states) {
  const out = {};
  for (const m of MODS) {
    // 停用的 mod 目录在 mods-disabled/ 里,版本从那里读。
    const dir = states?.[m.name] === "disabled" ? DISABLED_DIR : "mods";
    try {
      out[m.name] = readVersion(await readTextFile(`${appHome()}/${dir}/${m.name}/mod.json`));
    } catch {
      out[m.name] = null;
    }
  }
  return out;
}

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

export default class Settings extends View {
  init(_p, cx) {
    // 这个实例是「导出可更新列表」弹出的窗口(props 里带着清单原文 list),不是设置窗口:除了清单别的都不用。
    // props 要用 props() 读(和 git-diff、file-editor 一样),init 的第一个参数里没有它。
    this.list = typeof props()?.list === "string" ? props().list : null;
    if (this.list !== null) {
      this.exporting = true;
      this.copied = false;
      this.handle = cx.focus_handle();
      this.handle.focus();
      return;
    }
    this.page = "side";
    // 「mods」页停在哪个组(hanfang / community):上次停在哪个组,下次打开还停在哪个组。
    this.group = loadGroup(io());
    // 搜索框里的字。有字的时候右栏显示所有分类里匹配的设置,左栏的高亮不动。
    this.query = "";
    this.input = InputState.new({ placeholder: "搜索设置,如 分支、圆角" });
    this.input.on("change", (_e, cx) => {
      this.query = this.input.value();
      cx.notify();
    });
    this.input.on("focus", () => {
      this.inputFocused = true;
    });
    this.input.on("blur", () => {
      this.inputFocused = false;
    });
    this.inputFocused = false;
    // 以 px 为单位的数值项旁边有一根滑杆。状态只能在 init 或事件处理里建,渲染时只把数值对上。
    this.sliders = {};
    const p = loadPrefs(io());
    for (const item of ITEMS) {
      if (item.type !== "number" || item.unit !== "px") continue;
      const state = SliderState.new({ min: item.min, max: item.max, step: item.step, value: p[item.key] });
      state.on("change", (value, cx) => {
        if (value !== loadPrefs(io())[item.key]) this.set(item.key, value, cx);
      });
      this.sliders[item.key] = state;
    }
    // 「mods」一页:每个 mod 的目录在哪(states)、窗口刚打开时在哪(first),
    // 以及和那时相比挪过哪些(pending,重启后才生效)。
    this.states = null;
    // 每个 mod 的版本(各目录 mod.json 顶上的 version),null 是还没读到。更新记录(this.updates)也是。
    this.versions = null;
    this.updates = null;
    this.updating = false;
    this.first = null;
    this.pending = [];
    this.message = "";
    this.readFailed = false;
    this.scanning = false;
    this.handle = cx.focus_handle();
    this.handle.focus();
    // 检查更新要联网:只在真正打开窗口时读记录、按需检查。
    if (!checking()) this.loadUpdates(cx);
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
        this.versions = await readVersions(this.states);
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
  // 挪目录要等好几次命令,所以放进 cx.spawn 里做:点一下事件自带的 cx 等不了这么久,挪完页面不会重画(要再进一次这一页才更新)。
  move(name, on, cx) {
    return cx.spawn(async (cx) => {
      await this.moveTo(name, on);
      cx.notify();
    });
  }

  async moveTo(name, on) {
    this.message = "";
    try {
      const r = await setEnabled(name, on, fileIo());
      if (r.error) this.message = `${mod(name).title}:${r.error}`;
      this.states = await readState(fileIo());
    } catch (e) {
      this.message = `${mod(name)?.title ?? name}:没能挪动:${e instanceof Error ? e.message : String(e)}`;
    }
    this.takeStock();
  }

  // 改一项:写进共享状态(其它 mod 每次渲染都现读,所以立刻生效)。
  set(key, value, cx) {
    savePrefs(io(), { [key]: value });
    cx.notify();
  }

  // 有搜索词时右栏不显示当前分类,显示搜索结果。
  searching() {
    return String(this.query).trim() !== "";
  }

  clearSearch(cx) {
    this.input.set_value("");
    this.query = "";
    if (cx) cx.notify();
  }

  // 切到某个分类。搜索框里的字留着,到哪个分类就搜哪个分类;进到 mod 页时重新看一遍目录。
  go(page, cx) {
    this.page = page;
    if (page === "mods") this.scan(cx);
    cx.notify();
  }

  // 键盘:「/」把焦点挪到搜索框;Esc 先清空搜索,搜索已经是空的时候让 Herdr 关掉窗口。
  key(e, cx) {
    if (e.key === SEARCH_KEY && !this.inputFocused) {
      this.input.focus();
      return cx.stop_propagation();
    }
    if (e.key === "escape" && this.searching()) {
      this.clearSearch();
      this.input.focus();
      cx.stop_propagation();
      return cx.notify();
    }
  }

  // ── 控件 ────────────────────────────────────────────────────────────────

  // 开关:一条轨道加一枚滑块,开着是强调色。enabled 为假时不响应点击(这一项现在不起作用)。
  toggle(key, on, t, onClick, enabled = true) {
    return h_flex()
      .id(`hf-set-${key}`)
      .flex_none()
      .w(38)
      .h(22)
      .relative()
      .rounded_full()
      .bg(on ? t.accent : t.border)
      .when(enabled, (el) => el.cursor_pointer().hover((s) => s.bg(on ? t.accent : t.muted)).on_click(onClick))
      .child(
        div()
          .absolute()
          .top(2)
          .size(18)
          .rounded_full()
          .bg(on ? t.accent_foreground : t.foreground)
          .left(on ? 18 : 2),
      );
  }

  // 多选一:分段按钮,外面一圈边框,选中的一段有底色和边线。
  choice(item, value, t, enabled = true) {
    return h_flex()
      .flex_none()
      .p(2)
      .gap(2)
      .rounded(8)
      .border_1()
      .border_color(t.border)
      .bg(t.background)
      .text_size(TEXT.note)
      .children(
        item.options.map(([id, label]) => {
          const on = id === value;
          return h_flex()
            .id(`hf-set-${item.key}-${id}`)
            .h(24)
            .px(10)
            .flex_none()
            .items_center()
            .rounded(6)
            .when(on, (el) => el.bg(t.raised).border_1().border_color(t.border).font_semibold())
            .text_color(on ? t.foreground : t.muted)
            .when(enabled && !on, (el) => el.cursor_pointer().hover((s) => s.bg(t.hover).text_color(t.foreground)))
            .when(enabled && on, (el) => el.cursor_pointer())
            .when(enabled, (el) => el.on_click((_e, cx) => this.set(item.key, id, cx)))
            .child(label);
        }),
      );
  }

  // 数值:一块带边框和底色的框,两边是「−」「+」,中间是现在的数和单位。到边界上那一边的按钮变淡。
  // 变暗的行(alpha 小于 1)里,按钮自己写透明度:整块再套一层透明度时,里面写着的不透明度会盖住外面那一层。
  number(item, value, t, alpha = 1) {
    const stepButton = (mark, direction) => {
      const edge = direction > 0 ? value >= item.max : value <= item.min;
      return div()
        .id(`hf-set-${item.key}-${direction > 0 ? "up" : "down"}`)
        .size(24)
        .flex_none()
        .flex()
        .items_center()
        .justify_center()
        .rounded(6)
        .text_size(TEXT.body)
        .text_color(t.muted)
        .when(!edge, (el) => el.cursor_pointer().hover((s) => s.bg(t.hover).text_color(t.foreground)))
        .opacity(edge ? alpha * 0.35 : alpha)
        .when(!edge, (el) =>
          el
            .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
            .on_click((_e, cx) => this.set(item.key, stepped(item, value, direction), cx)),
        )
        .child(mark);
    };
    return h_flex()
      .flex_none()
      .h(28)
      .border_1()
      .border_color(t.border)
      .rounded(8)
      .bg(t.background)
      .text_size(TEXT.body)
      .child(stepButton("−", -1))
      .child(
        // 数字和单位各占一块,不写成一个字符串:窄列里字符串会在空格处折行。
        h_flex()
          .justify_center()
          .items_baseline()
          .gap(3)
          .flex_none()
          .min_w(44)
          .child(div().flex_none().text_color(t.foreground).child(numberText(item, value)))
          .child(div().flex_none().text_size(TEXT.small).text_color(t.muted).child(item.unit)),
      )
      .child(stepButton("+", 1));
  }

  // 滑杆:按住在轨道上拖。底色、已走过的一段和滑块都用主题色。
  slider(item, value, t) {
    const state = this.sliders[item.key];
    // 两边各留 8 像素:数值到了头时,滑块有一半伸到轨道外面,不留会被旁边的数值框压住。
    return Slider.new(state)
      .w(126)
      .flex_none()
      .px(8)
      .child(
        SliderTrack.new(state)
          .flex()
          .flex_1()
          .items_center()
          .h(28)
          .child(
            SliderIndicator.new(state)
              .relative()
              .w_full()
              .h(6)
              .rounded(3)
              .bg(t.border)
              .range_style((fill) => fill.rounded(3).bg(t.accent))
              // 圆心对准数值,分两步:滑块的左边缘落在当前数值上,要往左挪半个身位(ml(-8));滑块是轨道(高 6)的子元素,顶边和轨道顶边齐平,
              // 圆块整个垂在轨道下面,要往上挪 (16 - 6) / 2 = 5(mt(-5))。到了两头时伸到轨道外面的那半个,由外面 Slider 的 px(8) 让出来。
              .child(SliderThumb.new(state).size(16).rounded(8).bg(t.accent).ml(-8).mt(-5)),
          ),
      );
  }

  control(item, p, t, enabled = true) {
    if (item.type === "toggle") return this.toggle(item.key, p[item.key], t, (_e, cx) => this.set(item.key, toggled(p, item.key)[item.key], cx), enabled);
    if (item.type === "choice") return this.choice(item, p[item.key], t, enabled);
    if (this.sliders[item.key]) {
      return h_flex()
        .flex_none()
        .gap(10)
        .items_center()
        .when(enabled, (el) => el.child(this.slider(item, p[item.key], t)))
        .child(this.number(item, p[item.key], t, enabled ? 1 : 0.35));
    }
    return this.number(item, p[item.key], t, enabled ? 1 : 0.35);
  }

  // 文字按钮:有边框的空心按钮。
  ghostButton(id, label, t, onClick) {
    return h_flex()
      .id(id)
      .h(26)
      .px(10)
      .flex_none()
      .items_center()
      .rounded(7)
      .border_1()
      .border_color(t.border)
      .text_size(TEXT.note)
      .text_color(t.foreground)
      .cursor_pointer()
      .hover((s) => s.bg(t.hover))
      .on_click(onClick)
      .child(label);
  }

  // 强调色的实心按钮。
  solidButton(id, label, t, onClick) {
    return h_flex()
      .id(id)
      .h(26)
      .px(12)
      .flex_none()
      .items_center()
      .rounded(7)
      .bg(t.accent)
      .text_size(TEXT.note)
      .font_semibold()
      .text_color(t.accent_foreground)
      .cursor_pointer()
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

  // 通用的一行:左边是标题和说明,右边是控件。标题前留着一个小圆点的位置,这一项和默认值不同时圆点是强调色。
  // dim 为假时控件照常能点;为真时控件(已经没有挂事件)整块变淡。
  line(id, title, notes, control, t, changed = false, dim = false, dotTip = "和默认值不同") {
    return h_flex()
      .id(`hf-row-${id}`)
      .flex_none()
      .items_center()
      .gap(12)
      .pl(12)
      .pr(16)
      .py(8)
      .child(div().flex_none().ml(1).mr(1).size(6).rounded_full().when(changed, (el) => el.bg(t.accent).when(!!dotTip, (dot) => dot.tooltip(dotTip))))
      .child(v_flex().flex_1().min_w(0).gap(2).child(title).children(notes))
      .when(!!control, (el) => el.child(dim ? control.opacity(0.35) : control));
  }

  // 设置项的一行。变暗(被上游的开关关掉)时把说明换成原因,文字和控件一起变淡。
  row(item, p, t) {
    const dim = itemDim(item, p);
    const title = h_flex()
      .gap(8)
      .items_baseline()
      .text_size(TEXT.title)
      .text_color(dim ? t.muted : t.foreground)
      .child(item.title)
      // 有「显示值」的开关把现在的值写在标题后面。
      .when(item.type === "toggle" && item.on, (el) => el.child(div().text_size(TEXT.small).text_color(t.muted).child(p[item.key] ? item.on : item.off)));
    const text = (s) => div().min_w(0).text_size(TEXT.note).text_color(t.muted).child(s);
    const notes = dim ? [text(dimReason(item, p))] : item.note ? [text(item.note)] : [];
    return this.line(item.key, title, notes, this.control(item, p, t, !dim), t, isChanged(p, item.key), dim);
  }

  // 一张卡片:标题、右边一句摘要、下面一行一行;第二行起每行上面一条细线。
  card(title, summary, body, t, hint = "", tools = null) {
    const rows = [hint ? div().flex_none().pl(16).pr(16).pb(8).text_size(TEXT.note).text_color(t.muted).child(hint) : null, ...body].filter(Boolean);
    return v_flex()
      .flex_none()
      .mb(12)
      .rounded(10)
      .border_1()
      .border_color(t.border)
      .bg(t.raised)
      .overflow_hidden()
      .child(
        h_flex()
          .flex_none()
          .items_center()
          .gap(12)
          .pl(16)
          .pr(16)
          .pt(10)
          .pb(8)
          .child(div().flex_none().text_size(TEXT.note).font_semibold().text_color(t.foreground).child(title))
          // 标题右边:一句摘要;再右边可以放一个操作(社区 mod 卡片的「检查更新」)。
          .when(!!summary, (el) => el.child(div().flex_none().text_size(TEXT.note).text_color(t.muted).child(summary)))
          .child(div().flex_1())
          .when(!!tools, (el) => el.child(tools)),
      )
      .children(rows.map((row, i) => (i === 0 ? row : row.border_t(1).border_color(t.border))));
  }

  // 侧栏 / 标签栏 / 会话恢复:每组一张卡片,摘要写这一组现在的效果。
  settingsGroups(groups, p, t) {
    return groups.map((g) => ({ title: g.name, summary: g.sum(p), body: g.items.map((key) => this.row(ITEM[key], p, t)) }));
  }

  // 小标签:开关左边写状态,名字旁边写版本和「可更新」。solid 是强调色实心的;update 是「可更新」用的浅底绿字;edit 是
  // 「汉坊改动」的类别,只有强调色的字,没有边框和底色。
  tag(text, t, tone = "") {
    return h_flex()
      .flex_none()
      .h(18)
      .px(7)
      .items_center()
      .rounded_full()
      .text_size(TEXT.small)
      .when(tone === "solid", (el) => el.bg(t.accent).text_color(t.accent_foreground).font_semibold())
      .when(tone === "update", (el) => el.bg(t.raised).text_color(t.working).font_semibold())
      .when(tone === "edit", (el) => el.px(3).text_color(t.accent))
      .when(tone !== "solid" && tone !== "update" && tone !== "edit", (el) =>
        el.border_1().border_color(tone === "on" ? t.accent : t.border).text_color(tone === "on" ? t.accent : t.muted),
      )
      .child(text);
  }

  // 一小段可以折行的字("说明文字")。平时是 muted,也可以指定别的颜色。
  note(s, color = null) {
    return div().min_w(0).flex_none().text_size(TEXT.note).text_color(color ?? theme().muted).child(s);
  }

  // 一行字段:左边是固定宽度、固定颜色(dim)的字段名,右边是内容。两边都从上面对齐(内容折成几行时字段名留在上面),
  // 字段名的字比内容小一点,往下挪 1 px 和第一行的字对齐。依赖、被依赖里是目录名,颜色比正文淡一些(color)。
  field(label, body, t, color = t.foreground) {
    return h_flex()
      .flex_none()
      .w_full()
      .items_start()
      .gap(12)
      .child(div().flex_none().w(58).pt(1).text_size(TEXT.small).text_color(t.dim).child(label))
      .child(div().min_w(0).flex_1().text_color(color).child(body));
  }

  // 一个 mod 现在的状态:on 是开关的位置(null 表示这一行没有开关),tags 是行里的小标签,note 是要写在行里的说明。
  modState(entry, state) {
    const out = { on: null, tags: [], note: "" };
    if (entry.kind === "block") {
      // 面板:外面那一栏露出来、并且选中的是它,才算显示。其它的块:块和它的上级都没有隐藏。
      // known 为假(当前布局里没有这些块)时不给开关。
      const showing = entry.panel ? panelShowing(layout(), entry.panel) : null;
      const shown = entry.panel ? { known: showing !== null, shown: showing === true } : shownBlocks(entry, layout());
      if (shown.known) out.on = shown.shown;
      out.tags.push(shown.known ? (shown.shown ? null : "已隐藏,仍在运行") : "当前布局未使用");
    } else if (entry.kind === "dep") {
      // 被别的汉坊 mod 打开或用到的:停用它会让那些功能失效,所以不给开关。
      out.tags.push("不能停用");
    } else {
      if (state === null) out.tags.push("正在读取…");
      else if (state === "disabled") out.tags.push("已停用");
      else if (state === "both" || state === "missing") out.note = state === "both" ? "mods/ 和 mods-disabled/ 里都有它" : "两个目录里都没有它";
      if (state === "enabled" || state === "disabled") {
        out.on = state === "enabled";
        if (entry.unused) out.tags.push("当前布局未使用");
        if (this.pending.includes(entry.name)) out.tags.push(`重启后${out.on ? "启用" : "停用"}`);
      }
    }
    return out;
  }

  // 「配置」:文字用强调色,没有边框和底色,比「检查更新」轻。点了切到这个 mod 用到的那一页设置。
  configButton(index, name, t) {
    const page = PAGES.find((x) => x.id === settingsPage(name));
    return h_flex()
      .id(`hf-mod-cfg-${index}`)
      .h(24)
      .px(8)
      .flex_none()
      .items_center()
      .rounded(6)
      .text_size(TEXT.note)
      .text_color(t.accent)
      .cursor_pointer()
      .hover((s) => s.bg(t.hover))
      .when(!!page, (el) => el.tooltip(`打开「${page.title}」里它用到的设置`))
      .on_click((_e, cx) => this.go(settingsPage(name), cx))
      .child("配置");
  }

  // 社区 mod 的上游和「可更新」。返回 { tag, text }:tag 是第一行里的「可更新:上游 …」(不比上游新时是 null);
  // text 是没有「可更新」时写在第一行下面、说明上游现在那一版的字。上游版本来自检查更新的记录,没查到就写「未记录」,不写成「已是最新」。
  upstream(name, version, t) {
    const record = UPSTREAMS[name];
    if (!record) return { tag: null, text: null };
    const remote = this.updates?.remote?.[name];
    if (this.updating && !remote) return { tag: null, text: "正在检查…" };
    const newer = hasUpdate(record, remote, version);
    if (newer === true) return { tag: this.tag(`可更新:上游 ${remoteText(record, remote)}`, t, "update"), text: null };
    const now = remoteText(record, remote) ?? "未记录";
    return { tag: null, text: `上游 ${now}${newer === false ? "(已是最新)" : ""}` };
  }

  // 「mods」一页的一行。第一行是英文目录名(就是仓库里的目录名)、中文名、版本号和「可更新」,最右边是状态小标签、
  // 「配置」(只有用到配置页设置的 mod 才有)和开关;下面一行小字是社区 mod 的上游版本。再下面依次是「功能」「依赖」
  // 「被依赖」,没有内容的行不显示;汉坊改过的 mod 再多一行,只写类别的标签,鼠标停上去看具体内容。
  // 这一页文字的颜色各管各的:正文 foreground,说明和字段名 muted,版本号 dim,「可更新」和「配置」用强调色。
  // 元素 id 用序号,不带 mod 的名字(名字里可能有 Herdr 用来认界面块的词)。
  modRow(index, entry, t) {
    const state = this.states?.[entry.name] ?? null;
    // this.versions 为 null 是还没读到;读到了但没有版本号的是 null 或 undefined。
    const version = this.versions === null ? undefined : this.versions[entry.name] ?? null;
    const community = groupOf(entry.name) === "community";
    const status = this.modState(entry, state);
    const uses = needs(entry.name);
    const users = usedBy(entry.name);
    const edits = editsOf(entry.name);
    // 功能总有一行;依赖、被依赖没有内容的整行不显示。
    const body = (s) => this.note(s, t.foreground);
    const fields = [this.field("功能", body(featuresOf(entry.name)), t)];
    // 依赖、被依赖里是目录名:用比正文淡的颜色,和「功能」区分开。
    if (uses.length) fields.push(this.field("依赖", body(uses.join("、"), t.unknown), t, t.unknown));
    if (users.length) fields.push(this.field("被依赖", body(users.join("、"), t.unknown), t, t.unknown));
    if (edits.length) {
      const tags = h_flex().flex_wrap().gap(6).items_center();
      for (const [kind, what] of edits) tags.child(this.tag(`[${kind}]`, t, "edit").tooltip(what));
      fields.push(this.field("汉坊改动", tags, t));
    }
    // 版本:汉坊 mod 是各目录 mod.json 顶上的 version;社区 mod 照 upstreams.js 的记录(版本号、提交号和日期)。
    let versionText = "";
    if (community) {
      if (this.versions !== null) versionText = localText(UPSTREAMS[entry.name], version) ?? "未记录";
    } else if (version) versionText = `v${version}`;
    else if (version === null) versionText = "未设版本";
    // 第一行放不下时(名字、版本、「可更新」都很长的社区 mod),右边的小标签、「配置」和开关整块换到下一行,靠右。
    const first = h_flex()
      .flex_none()
      .flex_wrap()
      .justify_end()
      .items_center()
      .gap(8)
      .child(div().flex_none().text_size(TEXT.title).text_color(t.foreground).child(entry.name))
      .child(div().flex_none().text_size(TEXT.title).text_color(t.foreground).child(entry.title))
      .when(!!versionText, (el) => el.child(div().flex_none().text_size(TEXT.small).text_color(t.muted).child(versionText)));
    // 右边的内容:说明、小标签、「配置」、开关。
    const right = h_flex().flex_none().items_center().gap(8);
    // 第一行下面的一两行小字:上游现在那一版(没有「可更新」时才写)、目录状态的说明。
    const under = [];
    if (community) {
      const up = this.upstream(entry.name, version, t);
      if (up.tag) first.child(up.tag);
      if (up.text) under.push(up.text);
    }
    if (status.note) under.push(status.note);
    for (const tag of status.tags) if (tag) right.child(this.tag(tag, t));
    if (settingsPage(entry.name)) right.child(this.configButton(index, entry.name, t));
    if (status.on !== null) {
      const next = !status.on;
      right.child(this.toggle(`mod-toggle-${index}`, status.on, t, (_e, cx) => (entry.kind === "block" ? this.setBlock(entry, next, cx) : this.move(entry.name, next, cx))));
    }
    // 中间留一段可以伸缩的空白。
    first.child(div().min_w(0).flex_1()).child(right);
    return v_flex()
      .flex_none()
      .pl(8)
      .pr(8)
      .py(9)
      .gap(5)
      .child(first)
      .children(under.map((s) => div().min_w(0).flex_none().text_size(TEXT.small).text_color(t.muted).child(s)))
      .children(fields);
  }

  // 把一个地址交给系统去打开(和 file-editor、git-panel 打开网页是同一个方法)。Herdr 不肯打开时什么都不做。
  openUrl(url, cx) {
    try {
      cx.open_url(url);
    } catch {
      // 它只是个提示,打不开也不报错。
    }
  }

  // 社区 mod 每个来源一组的标题。项目名称用强调色,点了用系统浏览器打开仓库地址,停上去显示完整地址;
  // 后面颜色更淡的是作者名;右边是这一组有几个 mod,和一句说明(上游怎么记版本)。没有地址可开时项目名称只是普通的字。
  sourceTitle(i, group, t) {
    const linked = !!group.url;
    return h_flex()
      .flex_none()
      .items_center()
      .gap(8)
      .px(8)
      .child(
        h_flex()
          .id(`hf-mod-source-${i}`)
          .flex_none()
          .h(24)
          .px(linked ? 6 : 0)
          .items_center()
          .rounded(6)
          .text_size(TEXT.title)
          .font_semibold()
          .text_color(linked ? t.accent : t.foreground)
          .when(linked, (el) => el.cursor_pointer().hover((s) => s.bg(t.hover)).tooltip(group.url).on_click((_e, cx) => this.openUrl(group.url, cx)))
          .child(group.project),
      )
      .when(!!group.owner, (el) => el.child(div().min_w(0).flex_none().text_size(TEXT.note).text_color(t.muted).child(group.owner)))
      .child(div().flex_1())
      .when(!!group.kind, (el) => el.child(div().min_w(0).flex_none().text_size(TEXT.small).text_color(t.muted).child(`${group.entries.length} 个 · ${sourceHint(group.kind)}`)));
  }

  // 一组的样子:标题、一段说明,下面一行一行;第二行起每行上面一条细线。
  section(header, hint, rows, t) {
    return v_flex()
      .flex_none()
      .mb(8)
      .child(header)
      .when(!!hint, (el) => el.child(this.note(hint).pl(8).pr(8).pb(8)))
      .children(rows.map((row, i) => (i === 0 ? row : row.border_t(1).border_color(t.border))));
  }

  // 换一组显示,并记下来:下次打开窗口还停在这一组。
  pickGroup(id, cx) {
    this.group = saveGroup(io(), id);
    cx.notify();
  }

  // 「mods」一页的切换按钮:搜索框下面一排两个连在一起的按钮「汉坊 mod」「社区 mod」,选中的有底色。
  // 平时按钮上写这一组有几个;搜索时写对得上几个(两组都找),没有对上的那一组变淡。
  // 社区 mod 这一组右边的空位上是「检查更新」。
  modTabs(t) {
    const found = this.searching() ? searchBoth(this.query) : null;
    const box = h_flex()
      .flex_none()
      .items_center()
      .gap(2)
      .p(2)
      .rounded(8)
      .border_1()
      .border_color(t.border)
      .bg(t.background);
    for (const group of byGroup()) {
      const on = this.group === group.id;
      const n = found ? found[group.id].length : group.entries.length;
      box
        .child(
          h_flex()
            .id(`hf-mod-tab-${group.id}`)
            .h(24)
            .px(10)
            .flex_none()
            .items_center()
            .rounded(6)
            .text_size(TEXT.note)
            .text_color(on ? t.foreground : t.muted)
            .when(on, (el) => el.bg(t.raised).font_semibold())
            .when(!!found && n === 0, (el) => el.opacity(0.45))
            .when(!on, (el) => el.cursor_pointer().hover((s) => s.bg(t.hover)))
            .on_click((_e, cx) => this.pickGroup(group.id, cx))
            // 按钮上只放一段文字:名字和个数写在一起,和 choice() 的分段按钮是同一种写法。
            .child(found ? `${group.title} ${n}/${group.entries.length}` : `${group.title} ${n}`),
        );
    }
    return h_flex()
      .flex_none()
      .items_center()
      .gap(12)
      .mb(14)
      .child(box)
      .child(div().flex_1())
      .when(this.group === "community", (el) => el.child(this.ghostButton("hf-mod-check", this.updating ? "正在检查…" : "检查更新", t, (_e, cx) => this.checkUpdates(cx))))
      // 「导出可更新列表」:把可更新的社区 mod 写成一份文件,交给 agent 去更新。
      .when(this.group === "community", (el) => el.child(this.ghostButton("hf-mod-export", "导出可更新列表", t, (_e, cx) => this.exportUpdates(cx))));
  }

  // 这一组里一个 mod 都对不上时写的话:说另一组里有几个。
  emptyGroup(t) {
    const other = byGroup().find((g) => g.id !== this.group);
    const n = this.searching() ? searchBoth(this.query)[other.id].length : other.entries.length;
    const text = n ? `这一组里没有对得上的 mod。另一组「${other.title}」里有 ${n} 个,点上面的按钮切过去。` : "这一组里没有对得上的 mod,另一组里也没有。";
    return this.note(text).pl(8).pr(8).pt(10).pb(14);
  }

  // 「mods」一页的主体:只显示选中的那一组。汉坊 mod 列成一表;社区 mod 按来源分组,一个仓库一组。
  // 搜索时只留对得上的行(目录名、中文名、功能、依赖里相连的 mod、项目名称、仓库地址、汉坊改动)。
  modsSections(t) {
    if (this.states === null) return [this.note("正在读取…").pl(8).pr(8).pb(14)];
    const found = this.searching() ? searchBoth(this.query) : null;
    const group = byGroup().find((g) => g.id === this.group) ?? byGroup()[0];
    const names = found ? found[group.id] : group.entries.map((m) => m.name);
    const rowsOf = (list) => list.map((name) => this.modRow(MODS.indexOf(mod(name)), mod(name), t));
    if (group.id === "hanfang") {
      const rows = rowsOf(names);
      if (!rows.length) rows.push(this.emptyGroup(t));
      const title = h_flex().flex_none().items_center().h(24).px(8).child(div().min_w(0).flex_none().text_size(TEXT.title).font_semibold().text_color(t.foreground).child(group.title));
      return [this.section(title, found ? "" : group.hint, rows, t)];
    }
    const out = [];
    for (const [i, source] of sources().entries()) {
      const members = source.entries.map((m) => m.name).filter((name) => names.includes(name));
      if (members.length) out.push(this.section(this.sourceTitle(i, source, t), "", rowsOf(members), t));
    }
    // 汉坊 mod 这一组对不上时上面已经写了这一句;这里补的是社区 mod 一组都对不上的情况。
    return out.length ? out : [this.emptyGroup(t)];
  }

  // 上次检查更新是什么时候,给卡片标题旁边的一句说明用。
  checkedText() {
    const at = this.updates?.checkedAt;
    if (typeof at !== "number") return "还没检查过更新";
    const d = new Date(at);
    const pad = (n) => String(n).padStart(2, "0");
    return `上次检查更新:${d.getMonth() + 1} 月 ${d.getDate()} 日 ${pad(d.getHours())}:${pad(d.getMinutes())}`;
  }

  // 检查更新:在后台把每个社区 mod 的上游各查一次,并进原来的记录,写进文件。不挡页面,查不到也只是保持原样。
  // 同 move():检查要联网、等得久,放进 cx.spawn 里,完成后这个页面才重画。
  checkUpdates(cx) {
    if (this.updating || checking()) return Promise.resolve();
    return cx.spawn(async (cx) => {
      await this.runCheck(cx);
      cx.notify();
    });
  }

  // 这里不再重画,由调用方在查完后重画。
  async runCheck(cx) {
    this.updating = true;
    cx.notify();
    let watch = null;
    try {
      // 每次最多等 30 秒,十条都不通时等得久了,提醒一句还在查。
      watch = cx.timer.after(1500, () => {
        if (this.updating) cx.notify();
      });
      this.updates = mergeCheck(this.updates, await fetchUpdates());
      await saveRecord(recordPath(), this.updates);
    } catch {
      // 记录写不进去时,这次查到的结果只在这次打开窗口期间有效。
    }
    watch?.cancel?.();
    this.updating = false;
  }

  // 导出可更新的社区 mod 清单,交给 agent 去更新。记录不是今天查的,先查一次;查完弹出一个新窗口,
  // 清单原文显示在窗口里,要带走就点窗口里的「复制」,不往磁盘上写文件。
  // 设置窗口(dialog)总盖在别的浮层上面:它开着的时候新窗口在它后面,看不见。所以先开新窗口,再关掉设置窗口;
  // 新窗口关掉时(exportWindow)再把设置窗口打开。
  // 同 move():联网放进 cx.spawn 里,完成后这个页面才重画。
  exportUpdates(cx) {
    if (checking()) return Promise.resolve();
    return cx.spawn(async (cx) => {
      if (!isFresh(this.updates)) await this.runCheck(cx);
      const text = exportList(UPSTREAMS, (name) => this.updates?.remote?.[name], (name) => editsOf(name));
      const dialog = props()?.overlay;
      openOverlay({ mod: "hf-settings", kind: "window", width: 760, height: 520, props: { list: text } });
      // 设置窗口关掉以后这个页面就没有了,不再重画。
      if (dialog) closeOverlay(dialog);
      else cx.notify();
    });
  }

  // 「导出可更新列表」的窗口:顶上一行是标题和「复制」「关闭」,下面是可以滚动的清单原文。
  // 这是个 window 式的浮层:按住没被拦下的地方会拖着窗口走,所以两个按钮按下时不让事件再往上冒。
  exportWindow(t) {
    const still = (_e, cx) => cx.stop_propagation();
    // 关掉这个窗口,回到刚才的设置窗口。
    const close = () => {
      closeOverlay(props().overlay);
      run("mod.open", { name: "hf-settings" });
    };
    const line = (s) => (s ? div().flex_none().text_size(TEXT.note).text_color(t.foreground).child(s) : div().flex_none().h(8));
    return v_flex()
      .id("hf-settings-export")
      .size_full()
      .track_focus(this.handle)
      .on_key_down((e, _cx) => {
        if (e.key === "escape") close();
      })      .bg(t.background)
      .p(16)
      .gap(10)
      .child(
        h_flex()
          .flex_none()
          .w_full()
          .items_center()
          .justify_between()
          .child(div().text_size(16).text_color(t.foreground).child("可更新的社区 mod"))
          .child(
            h_flex()
              .flex_none()
              .gap(8)
              .child(
                this.solidButton("hf-mod-copy", this.copied ? "已复制" : "复制", t, (_e, cx) => {
                  cx.write_to_clipboard(this.list);
                  this.copied = true;
                  cx.notify();
                }).on_mouse_down("left", still),
              )
              .child(this.ghostButton("hf-mod-close", "关闭", t, close).on_mouse_down("left", still)),
          ),
      )
      .child(div().flex_none().text_size(TEXT.note).text_color(t.muted).child("点「复制」后粘贴给 agent。清单按来源仓库分组;没法判断是否更新的列在末尾,不表示要更新。"))
      .child(
        v_flex()
          .flex_1()
          .min_h(0)
          .w_full()
          .py(10)
          .px(12)
          .gap(2)
          .rounded(8)
          .border_1()
          .border_color(t.border)
          .bg(t.raised)
          .overflow_x_scrollbar()
          .overflow_y_scrollbar()
          .mode("scrolling")
          .children(this.list.split("\n").map(line)),
      );
  }

  // 进到这一页时:读出保存的记录;上次成功检查已经过了半天多(24 小时)就在后台再查一次。
  async loadUpdates(cx) {
    this.updates = await loadRecord(recordPath(), parseRecord);
    cx.notify();
    if (!isFresh(this.updates)) await this.checkUpdates(cx);
  }
  // 右栏的标题:平时是分类名和一句说明;搜索时写匹配到几项。
  heading(groups, t) {
    const text = (size, color) => (s) => div().text_size(size).text_color(color).child(s);
    const page = PAGES.find((x) => x.id === this.page);
    if (this.searching() && this.page === "mods") {
      const n = searchMods(this.query).length;
      return [text(TEXT.note, t.muted)(n ? `「${this.query.trim()}」匹配 ${n} 个 mod,按 Esc 清空` : `没有对得上「${this.query.trim()}」的 mod,按 Esc 清空`)];
    }
    if (this.searching()) {
      const n = countItems(groups);
      return [text(TEXT.note, t.muted)(n ? `「${this.query.trim()}」匹配 ${n}项,按 Esc 回到「${page.title}」` : `没有匹配「${this.query.trim()}」的设置,按 Esc 回到「${page.title}」`)];
    }
    return [text(16, t.foreground)(page.title), div().mt(3), text(TEXT.note, t.muted)(page.desc)];
  }

  // 左栏:标题、四个分类、底下一行版本号。
  rail(t) {
    const nav = (page, i) =>
      h_flex()
        .id(`hf-page-${page.id}`)
        .h(34)
        .when(i === 3, (el) => el.mt(10))
        .flex_none()
        .items_center()
        .gap(10)
        .px(10)
        .rounded(7)
        .cursor_pointer()
        .text_size(TEXT.body)
        .text_color(page.id === this.page ? t.foreground : t.muted)
        .when(page.id === this.page, (el) => el.bg(t.raised))
        .when(page.id !== this.page, (el) => el.hover((s) => s.bg(t.hover).text_color(t.foreground)))
        // 进到 mod 页时重新看一遍目录:窗口开着的时候别的东西(比如 install.sh)可能挪过。
        .on_click((_e, cx) => this.go(page.id, cx))
        .child(svg(`${ICON}${page.id}.svg`).size(15).flex_none().text_color(page.id === this.page ? t.accent : t.muted))
        .child(div().flex_none().child(page.title));
    return v_flex()
      .flex_none()
      .w(190)
      .h_full()
      .pt(16)
      .px(10)
      .pb(12)
      .bg(t.chrome)
      .border_r(1)
      .border_color(t.border)
      .gap(2)
      .child(div().flex_none().px(10).pb(14).text_size(16).font_semibold().text_color(t.foreground).child("汉坊"))
      .child(div().flex_none().px(10).pb(10).mt(-10).text_size(TEXT.note).text_color(t.muted).child("工作台设置"))
      .children(PAGES.map(nav))
      .child(div().flex_1())
      .child(div().flex_none().px(10).text_size(TEXT.small).text_color(t.muted).child(`Herdr ${updates().app.version}`));
  }

  // 搜索框:输入时右栏换成所有分类里匹配的设置。右边的「/」是快捷键提示,点它也能把焦点放回搜索框。
  // 搜索框。page 为真时是「mods」页里、标题下面那一个:贴着内容的两边,和下面的切换按钮隔着一点;否则是其它页顶上那一个。
  searchBar(t, page = false) {
    return h_flex()
      .flex_none()
      .when(page, (el) => el.mb(14))
      .when(!page, (el) => el.mx(20).mt(14))
      .h(30)
      .px(10)
      .gap(8)
      .items_center()
      .rounded(8)
      .border_1()
      .border_color(this.inputFocused ? t.accent : t.input)
      .bg(t.background)
      .child(svg(`${ICON}search.svg`).size(14).flex_none().text_color(t.muted))
      .child(Input.new(this.input).flex_1().min_w(0).h_full().text_size(TEXT.body).text_color(t.foreground))
      .child(div().id("hf-set-search-key").flex_none().px(5).rounded(5).border_1().border_color(t.border).text_size(11).text_color(t.muted).cursor_pointer().on_click(() => this.input.focus()).child(SEARCH_KEY));
  }

  // 底栏。设置页:左边是「N 项和默认值不同」和恢复默认的按钮(恢复的是全部 24 项),右边一句说明。
  // mod 页:隐藏立即生效;有还没重启的挪动时写明有几个,并给出「重启界面」。
  footer(p, t) {
    const out = h_flex().flex_none().items_center().gap(12).px(20).py(10).border_t(1).border_color(t.border).text_size(TEXT.note);
    const hint = (s) => div().flex_none().text_color(t.muted).child(s);
    if (this.page === "mods") {
      if (this.message) out.child(div().flex_none().max_w(420).text_color(t.foreground).child(this.message));
      else out.child(hint(this.pending.length ? `隐藏立即生效,有 ${this.pending.length} 个 mod 要重启 Herdr 才生效` : "隐藏立即生效,停用或启用要重启 Herdr"));
      return out
        .child(div().flex_1())
        .when(this.pending.length > 0, (el) => el.child(this.solidButton("hf-mod-restart", "重启界面", t, (_e, _cx) => run("app.restart"))))
        .child(hint("Esc 或点窗口外关闭"));
    }
    const n = changedCount(p);
    // N 为 0 时左边的计数不显示;恢复默认的按钮一直在。
    return out
      .when(n > 0, (el) => el.child(div().flex_none().size(6).rounded_full().bg(t.accent)).child(hint(`${n} 项和默认值不同`)))
      .child(this.ghostButton("hf-set-defaults", "全部恢复默认", t, (_e, cx) => {
        restoreDefaults(io());
        cx.notify();
      }))
      .child(div().flex_1())
      .child(hint("改动立即生效,Esc 或点窗口外关闭"));
  }

  render() {
    const t = theme();
    if (this.exporting) return this.exportWindow(t);
    const p = loadPrefs(io());
    // 滑杆的状态跟着设置走:用「+」「−」改了或者恢复默认之后,滑块也要到位。
    for (const [key, state] of Object.entries(this.sliders)) if (state.value() !== p[key]) state.set_value(p[key]);
    const searching = this.searching();
    const groups = searching ? searchGroups(this.query) : groupsOf(this.page);
    const mods = this.page === "mods";
    const cards = this.settingsGroups(groups, p, t);
    return h_flex()
      .id("hf-settings")
      .size_full()
      .track_focus(this.handle)
      .on_key_down((e, cx) => this.key(e, cx))
      // 点了控件之后把键盘焦点放回窗口:之后按「/」才有人接。
      .on_mouse_up("left", (_e) => {
        if (!this.inputFocused) this.handle.focus();
      })
      .text_size(TEXT.body)
      .child(this.rail(t))
      .child(
        v_flex()
          .flex_1()
          .min_w(0)
          .h_full()
          // 「mods」页的搜索框在滚动区里、标题的下面;其它页在顶上。
          .when(!mods, (el) => el.child(this.searchBar(t)))
          .child(
            v_flex()
              .id("hf-settings-scroll")
              .flex_1()
              .min_h(0)
              .w_full()
              .overflow_y_scrollbar()
              .mode("scrolling")
              .px(20)
              .pt(searching ? 14 : 18)
              .child(v_flex().flex_none().pb(14).children(this.heading(groups, t)))
              // 「mods」页:标题下面是搜索框,搜索框下面是切换按钮,再往下是一组一组的 mod;其它页每组分一张卡片。
              .when(mods, (el) => el.child(this.searchBar(t, true)))
              .when(mods, (el) => el.child(this.modTabs(t)))
              .children(mods ? this.modsSections(t) : cards.map((c) => this.card(c.title, c.summary, c.body, t, c.hint, c.tools))),
          )
          .child(this.footer(p, t)),
      );
  }
}

