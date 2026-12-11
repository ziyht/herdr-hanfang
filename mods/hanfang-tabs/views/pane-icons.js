// 标签里每个窗格一个图标(做法同侧栏的空间轨道,hanfang-sidebar/views/rail.js 的 chip):
// 一个标签页里有几个终端就画几个,一眼能看出它是拆分的。可着色的图标直接上状态色,
// 运行中的慢闪烁;不可着色的图片图标保持原样,右下角加状态角点。
import { div, svg, image } from "gpui-kit";
import { h_flex } from "gpui-base";
import { run, shared, terminals, openOverlay } from "herdr";

// 图标记忆(与侧栏一致):终端上一个非 shell 程序的图标。命令结束、agent 退出回落到 shell 后
// 继续显示它,直到执行下一条命令才更新;持久化,重启后仍保留。记忆态用灰调画,和「正在跑」区分。
const LAST_PROG = "tabs.lastProg";

// 普通终端的命令结束状态:shell 钩子(shell-status/hanfang-shell-status.zsh)在每条命令
// 开始、结束时往终端上打标签 hanfang.cmd=<run|ok|fail>:<毫秒时间戳>。标签是异步打的,极短的命令
// 可能「开始」比「结束」晚到,所以每个终端只认时间戳比已见过的新。
const CMD_LABEL = "hanfang.cmd";

// 最多画这么多,超出的并成「+N」,免得窗格多的标签把名字挤没。
export const MAX_PANE_ICONS = 4;

// 「运行中」的慢闪烁:黄色,一个来回 1.6 秒,原生动画(仅可见时运行)。
const PULSE = { from: 1, to: 0.35, period: 1600 };

// 状态 → 主题色(t.working/blocked/done/idle/unknown);没有状态用灰色。
const tone = (t, status) => (status ? (t[status] ?? t.unknown) : t.muted);

const isHermes = (p) => p.app === "hermes" || p.program?.key === "hermes";

// 运行中:agent 报告 working,或 shell 前台有程序在执行(zsh 跑命令、nvim、kubectl…)。
// hermes 例外:它没有 OSC 状态时不闪,避免误报(与侧栏一致)。
// mod 窗格(文件查看器、变更面板…)没有终端,不可能在跑命令,一律不算运行中——
// 否则它们会被 !(shell||agent) 判成 true,图标永远闪。
function running(p) {
  if (!p.terminal) return false;
  if (isHermes(p)) return p.status === "working";
  return p.status === "working" || !(p.program?.shell || p.program?.agent);
}

export const paneIconMethods = {
  // 终端上次跑的非 shell 程序:先看标签栏自己记的,没有再看侧栏公布的(侧栏一直在记,
  // 标签栏重启后才跟上来;两边模块的启动先后不定,所以每次画的时候现取)。
  lastProgram(terminal) {
    return this.lastProg[terminal] ?? shared("hanfang.lastProg")?.[terminal] ?? null;
  },

  // 这个终端最新一条命令的状态:ok / fail(已结束)、run(进行中),或 null(没有钩子、或钩子没报过)。
  // this.cmdAt / this.cmdLast 按终端记见过的最新时间戳和状态。
  commandState(address, labels) {
    const raw = labels?.[CMD_LABEL];
    if (typeof raw !== "string") return null;
    const cut = raw.lastIndexOf(":");
    const state = raw.slice(0, cut);
    const at = Number(raw.slice(cut + 1));
    if (!["run", "ok", "fail"].includes(state) || !Number.isFinite(at)) return null;
    // 没见过的终端按 -∞ 算,第一条总是新的;之后只认时间戳更新的。
    if (!((this.cmdAt[address] ?? -Infinity) < at)) return this.cmdLast[address] ?? null;
    this.cmdAt[address] = at;
    this.cmdLast[address] = state;
    return state;
  },

  // 记下「这个终端最新的结果已经看过了」。持久化:重启后旧的结束状态不会重新变成彩色。
  markLooked(terminal) {
    this.looked[terminal] = this.cmdAt[terminal];
    try {
      localStorage.setItem("tabs.looked", JSON.stringify(this.looked));
    } catch {
      /* 存不下就算了 */
    }
  },

  // 一个窗格的图标块。点它 = 选中这个标签页并把键盘给这个窗格(和侧栏图标一样)。
  paneIcon(p, t, labels) {
    const busy = running(p);
    // 普通终端上一条命令的结果:一结束就按成功/失败上色,之后一直留着,像一条未读提醒;
    // 你「来看它」时变灰——从别的窗格切过来(拿到焦点),或者下一条命令开跑。
    // 命令结束时你正待在这个窗格里,颜色照样出现(不然在自己终端里永远看不到),直到你离开再回来。
    // agent 有自己的状态,不走这里。
    const done = p.program?.shell && !busy ? this.commandState(p.terminal, labels) : null;
    const finished = done === "ok" || done === "fail";
    if (finished && p.focused && this.wasFocused[p.terminal] === false) this.markLooked(p.terminal);
    this.wasFocused[p.terminal] = Boolean(p.focused);
    const seen = finished && (this.looked[p.terminal] ?? -Infinity) >= this.cmdAt[p.terminal];
    const outcome = finished && !seen ? (done === "fail" ? "blocked" : "done") : null;
    // 已完成的 agent,人正在看它时按空闲色画(原生语义:看过就不算「完成待看」)。
    const status = p.status === "done" && p.focused ? "idle" : p.status;
    const color = busy ? t.ansi3 : tone(t, outcome ?? status);
    // 模块窗格没有程序,用模块自己发布的图标(better-changes / better-files 的做法)。
    // 这些图标都是单色描边 svg(stroke="currentColor"),要用 svg() 才吃得到颜色;
    // 走 image() 的话 currentColor 不生效,描边会渲染成和背景差不多的深灰。
    let program = p.terminal
      ? { ...(p.program ?? {}) }
      : { icon: shared("mod-icons")?.[p.mod] ?? null, tint: true };
    let remembered = false;
    if (!p.terminal) {
      /* 模块窗格:不参与记忆 */
    } else if (!program.shell && (program.icon || program.name)) {
      // 正在跑的程序:记下来(图标、能否着色、名字),回落 shell 后接着用。
      const icon = program.icon ?? null, name = program.name ?? null, tint = Boolean(program.tint);
      const prev = this.lastProg[p.terminal];
      if (!prev || prev.icon !== icon || prev.name !== name || prev.tint !== tint) {
        this.lastProg[p.terminal] = { icon, tint, name };
        try {
          localStorage.setItem(LAST_PROG, JSON.stringify(this.lastProg));
        } catch {
          /* 存不下就算了 */
        }
      }
    } else if (program.shell && this.lastProgram(p.terminal)) {
      program = { ...this.lastProgram(p.terminal) }; // 回落 shell:沿用上次的图标
      remembered = true;
    }
    // 记忆态用 dim(比 muted 亮一档),深色主题下也看得清;
    // 原来的 muted 和标签栏背景几乎同色,图标像消失了。
    // mod 窗格没有记忆态、没有命令结果,直接用正常前景色,别压暗。
    const ink = !p.terminal ? (p.focused ? t.foreground : t.muted) : remembered && !outcome ? t.dim : color;
    let icon = program.icon
      ? program.tint
        ? svg(program.icon).size(12).text_color(ink)
        : image(program.icon).size(12).when(remembered && !outcome, (el) => el.opacity(0.8))
      : div().text_size(10).text_color(ink).child([...(program.name ?? "?")][0]?.toUpperCase() ?? "?");
    if (busy) icon = icon.loop("opacity", PULSE);
    return h_flex()
      .id(`tab-pane-${p.pane}`)
      .relative()
      .size(16)
      .flex_none()
      .rounded(4)
      .items_center()
      .justify_center()
      .cursor_pointer()
      .tooltip(p.name || p.title || program.name || "终端")
      .hover((s) => s.bg(t.hover))
      .on_click(() => {
        // 拖动松手后可能残留一次点击,这次不算。
        if (Date.now() < this.ignoreClickUntil) return;
        run("tab.select", { id: p.tab });
        run("pane.focus", { pane: p.pane });
      })
      // 右键:恢复会话(这个窗格的上次会话 + 同目录最近的会话)。只管本机终端。
      .when(Boolean(p.terminal) && !p.terminal.includes("/"), (el) =>
        el.on_mouse_down("right", (_e, cx) => {
          cx.stop_propagation();
          run("tab.select", { id: p.tab });
          openOverlay({ mod: "hanfang-resume", kind: "popup", width: 520, height: 400, props: { terminal: p.terminal } });
        }),
      )
      .child(icon)
      .when(Boolean(program.icon) && !program.tint, (el) =>
        el.child(
          div()
            .absolute()
            .right(-1)
            .bottom(-1)
            .size(5)
            .rounded(3)
            .bg(color)
            .when(busy, (d) => d.loop("opacity", PULSE)),
        ),
      );
  },

  // 标签页里所有窗格的图标,按布局顺序(panes() 的顺序)。
  paneIcons(tab, ps, t) {
    const mine = ps.filter((p) => p.tab === tab.id);
    const shown = mine.slice(0, MAX_PANE_ICONS);
    const labels = new Map(terminals().map((x) => [x.address, x.labels]));
    return h_flex()
      .flex_none()
      .gap(2)
      .items_center()
      .children(shown.map((p) => this.paneIcon(p, t, labels.get(p.terminal))))
      .when(mine.length > shown.length, (el) =>
        el.child(
          div()
            .flex_none()
            .px(2)
            .text_size(10)
            .text_color(t.dim)
            .tooltip(`${mine.length} 个窗格`)
            .child(`+${mine.length - shown.length}`),
        ),
      );
  },
};
