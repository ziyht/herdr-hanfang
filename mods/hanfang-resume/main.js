// 汉坊·恢复会话。core 重启、holder 挂了之后,终端会被重建成一个空 shell,agent 的会话就断了。
// 两件事:
//   1. 自动恢复(常驻在布局里的那个副本,高度 0):终端有会话标签、又刚被重建过,
//      就把「agent resume <id>」敲进去。判断见 core.js 的 reconcile。
//   2. 手动恢复(弹层副本):右键标签栏/侧栏的窗格图标,或命令面板「恢复会话…」,
//      列出这个窗格的上次会话和同目录最近的会话,选一个恢复。
import { View, div } from "gpui-kit";
import { h_flex, v_flex, InputState, Input } from "gpui-base";
import { panes, terminals, focused, props, theme, notify, shared, setShared, closeOverlay, checking } from "herdr";
import { AGENTS, LABEL, LIVE, kindOf, parseLabel, commandFor, reconcile, dshUnlabelled, missingSince, dueSince, GONE_MS, SWEEP_MS, HISTORY_ID } from "./core.js";
import { clip, ago } from "./sessions.js";
import { resumeIo } from "./io.js";
// 配置页的两个开关(恢复成功 / 失败时通不通知),读写在不 import herdr 的 prefs.js 里。
import { loadPrefs } from "./prefs.js";

const TEXT = { title: 13.5, body: 12.5, caption: 11 };
// 每个会话行的 agent 名颜色。认得的给固定色,不认识的兜底,别让一行炸掉整个列表。
const AGENT_COLOR = {
  claude: (t) => t.ansi5,
  codex: (t) => t.ansi4,
  hermes: (t) => t.ansi3,
  pi: (t) => t.ansi6,
  omp: (t) => t.ansi2,
  dsh: (t) => t.ansi7,
  other: (t) => t.dim,
};
const colorOf = (agent, t) => (AGENT_COLOR[agent] ?? AGENT_COLOR.other)(t);

export default class Resume extends View {
  init(_given, cx) {
    const p = props() ?? {};
    // 弹层副本才是选择器;布局里的常驻副本(picker 为 false)只做自动恢复。
    this.picker = Boolean(p.overlay);
    this.address = p.terminal || focused()?.terminal || null;
    this.rows = [];
    this.filter = "";
    this.at = 0;
    this.busy = false;
    this.error = null;
    if (!this.picker) {
      // 常驻副本:每秒对一遍终端(只是读内存里的数据)。用 init 里起的一个循环任务,
      // 不用 cx.timer:定时器回调一返回,里面起的任务(恢复要等几秒再敲命令)就被收走了。
      this.historySeen = new Set();
      this.historyGone = {};
      this.historyAsked = {};
      if (!checking()) {
        cx.spawn(async (cx) => { for (;;) { this.tick(cx); await cx.sleep(1000); } });
        cx.spawn(async (cx) => {
          try {
            this.historyDir = await resumeIo(cx).historyDir();
          } catch {}
        });
      }
      return;
    }
    if (checking()) return;
    this.handle = cx.focus_handle();
    this.handle.focus();
    this.input = InputState.new({ placeholder: "筛选会话…" });
    this.input.on("change", (_e, cx) => {
      this.filter = this.input.value();
      this.at = 0;
      cx.notify();
    });
    this.input.on("submit", (_e, cx) => this.choose(cx));
    this.input.focus();
    cx.spawn(async (cx) => {
      try {
        this.rows = await resumeIo(cx).list(this.cwd(), 30);
        // 上次的会话永远放第一行(它本来就在列表里就挪到最上面;不在,比如目录变了,就补一条):
        // 恢复的大多数时候就是它,光标一开就停在最上面那行。
        const last = this.lastKey();
        if (last) {
          const hit = this.rows.find((r) => r.agent === last.agent && r.id === last.id);
          if (hit) this.rows.splice(this.rows.indexOf(hit), 1);
          this.rows.unshift(hit ?? { ...last, title: "这个窗格上次的会话", at: 0 });
        }
      } catch (e) {
        this.error = `读不到会话列表:${String(e?.message ?? e)}`;
      }
      // 光标默认停在这个窗格的上次会话上:恢复的大多数时候就是它。
      const last = this.lastKey()?.id;
      this.at = Math.max(0, this.shown().findIndex((r) => r.id === last));
      cx.notify();
    });
  }

  term() {
    return terminals().find((t) => t.address === this.address) ?? null;
  }

  cwd() {
    const t = this.term();
    return t?.cwd || panes().find((p) => p.terminal === this.address)?.cwd || null;
  }

  // 这个终端记下的会话(hook 打的标签)。
  lastKey() {
    return parseLabel(this.term()?.labels?.[LABEL]);
  }

  shown() {
    const q = this.filter.trim().toLowerCase();
    return this.rows.filter((r) => !q || r.title.toLowerCase().includes(q) || r.id.toLowerCase().includes(q));
  }

  choose(cx, row) {
    const r = row ?? this.shown()[this.at];
    const command = r && commandFor({ agent: r.agent, id: r.id });
    if (!r || !command || this.busy) return;
    const t = this.term();
    if (!t) return;
    if (kindOf(t) !== "shell") {
      this.error = "窗格里还有程序在运行,先退出它再恢复会话。";
      cx.notify();
      return;
    }
    this.busy = true;
    this.error = null;
    cx.notify();
    cx.spawn(async (cx) => {
      const ok = await this.send(cx, t.address, command);
      if (ok) closeOverlay(props()?.overlay);
      else {
        this.error = "没能把恢复命令敲进去,终端可能还没准备好,稍后再试。";
        this.busy = false;
        cx.notify();
      }
    });
  }

  async send(cx, address, command) {
    const io = resumeIo(cx);
    await io.sleep(100);
    try {
      return await io.send(address, command);
    } catch {
      return false;
    }
  }

  // ── 自动恢复 ────────────────────────────────────────────────────────────
  // 终端数据一变就过一遍。只有「有会话标签 + 回到 shell + shell 的 pid 变了」才算。
  tick(cx) {
    if (checking()) return;
    const live = shared(LIVE) ?? {};
    const r = reconcile(terminals(), live);
    if (r.changed) setShared(LIVE, r.live);
    // 认领已经存盘(live 里记了 claimed),这里不必再防重入:同一个终端在认领有效期内
    // 不会再进名单。每个终端各跑各的,互不阻塞。
    for (const item of r.resume) cx.spawn(async (cx) => { await this.restore(cx, item); cx.notify(); });
    this.labelDsh(cx);
    this.dropHistory(cx);
  }

  // 按终端保存的命令历史(shell-history/):要管的编号有两个来源——本机终端列表里出现过的,和
  // 历史目录里有文件的(启动时和之后每 SWEEP_MS 列一次,这样 Herdr 或这里没运行的时候留下来的
  // 文件也算进来)。编号不见满 GONE_MS 才去问 Herdr,只有它明确回答「没有这个终端」才删文件;
  // 问不出来、别的回答,一律不动,留着 SWEEP_MS 后再问。关掉的标签还在已结束列表里,所以不删。
  dropHistory(cx) {
    if (!this.historyDir) return;
    const now = Date.now();
    const have = new Set();
    for (const t of terminals()) {
      if (typeof t?.address !== "string" || t.address.includes("/") || t.machine) continue;
      this.historySeen.add(t.address);
      have.add(t.address);
    }
    if (now - (this.historyListed ?? 0) >= SWEEP_MS) {
      this.historyListed = now;
      cx.spawn(async (cx) => {
        try {
          for (const id of await resumeIo(cx).historyFiles(this.historyDir)) this.historySeen.add(id);
        } catch {}
      });
    }
    this.historyGone = missingSince(this.historySeen, have, this.historyGone);
    for (const address of dueSince(this.historyGone, this.historyAsked, now)) {
      if (!HISTORY_ID.test(address)) continue;
      this.historyAsked[address] = now;
      cx.spawn(async (cx) => {
        const io = resumeIo(cx);
        if (!(await io.gone(address))) return;
        // 问的这一会儿它回来了就不删。
        if (!(address in this.historyGone)) return;
        if (await io.dropHistory(this.historyDir, address)) delete this.historyGone[address];
      });
    }
  }

  // dsh-tui 不上报恢复命令也没有 hook:这个目录下只有一个 dsh-tui 终端、它还没有 dsh 的
  // 标签时,把目录下最新的会话当成它的。每 10 秒看一次(要跑一条命令)。猜错了的后果是
  // 恢复到同目录的另一个会话,所以同一目录有两个以上 dsh-tui 终端时干脆不猜。
  // 已经有 dsh 标签的就不再动:人在里面 /resume 换了会话,最新的那个不一定是它。
  labelDsh(cx) {
    const now = Date.now();
    if (now - (this.dshAt ?? 0) < 10000) return;
    this.dshAt = now;
    for (const t of dshUnlabelled(terminals())) {
      cx.spawn(async (cx) => {
        const io = resumeIo(cx);
        const id = await io.dshLatest(t.cwd);
        if (id) await io.label(t.address, `${LABEL}=dsh:${id}`);
      });
    }
  }

  // 把恢复命令敲进重建出来的 shell。结束(成功或放弃)时把记录删掉:之后它就是普通 shell,
  // 用户自己退出 agent 不会被当成丢失。认领时间留在 shared 里,这一路要是被 app 重启
  // 打断,core 那边过一阵还会让我们再试。
  forget(cx, terminal) {
    const live = shared(LIVE) ?? {};
    if (!live[terminal]) return;
    delete live[terminal];
    setShared(LIVE, live);
  }

  async restore(cx, { terminal, key }) {
    const command = commandFor(key);
    if (!command) return;
    const io = resumeIo(cx);
    const name = AGENTS[key.agent].name;
    // 终端刚重建的那几秒 core 不收输入("retry after the restarted event"),
    // 起来的 shell 还要读一遍 rc 文件:等 4 秒再敲,不行就每 2.5 秒再试,最多试 8 次。
    for (let i = 0; i < 8; i++) {
      await io.sleep(i ? 2500 : 4000);
      const t = terminals().find((x) => x.address === terminal);
      // 终端没了,或用户已经自己起了别的东西:不捣乱。
      if (!t || kindOf(t) !== "shell") return this.forget(cx, terminal);
      let ok = false;
      try {
        ok = await io.send(terminal, command);
      } catch {}
      if (ok) {
        this.forget(cx, terminal);
        if (!loadPrefs({ shared, setShared }).rs2NotifyOk) return; // 配置页:关掉「恢复成功的通知」
        notify({ title: `已恢复 ${name} 会话`, level: "success", timeout: 4000, action: { name: "pane.focus", args: { terminal } } });
        return;
      }
    }
    this.forget(cx, terminal);
    if (!loadPrefs({ shared, setShared }).rs3NotifyFail) return; // 配置页:关掉「恢复失败的警告」
    notify({ title: `没能恢复 ${name} 会话`, body: "在窗格图标上右键 →「恢复会话…」可以手动恢复。", level: "warning", timeout: 8000 });
  }

  render() {
    return this.picker ? this.pickerView() : div();
  }

  pickerView() {
    const t = theme();
    const rows = this.shown();
    const at = Math.min(this.at, Math.max(rows.length - 1, 0));
    const last = this.lastKey();
    const term = this.term();
    const row = (r, i) =>
      h_flex()
        .id(`resume-row-${r.agent}-${r.id}`)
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
          this.choose(cx, r);
        })
        .child(div().flex_none().w(48).text_size(TEXT.caption).text_color(colorOf(r.agent, t)).child(AGENTS[r.agent]?.name ?? r.agent))
        .child(div().min_w(0).flex_1().truncate().text_color(last?.id === r.id ? t.foreground : t.muted).child(clip(r.title)))
        .when(last?.id === r.id, (el) => el.child(div().flex_none().px(6).rounded(4).bg(t.accent).text_size(10.5).font_weight(600).text_color(t.accent_foreground).child("上次")))
        .child(div().flex_none().text_size(TEXT.caption).text_color(t.dim).child(r.at ? ago(r.at) : ""));
    return v_flex()
      .id("resume-picker")
      .track_focus(this.handle)
      .size_full()
      .min_h(360)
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
          .child(div().font_semibold().text_size(TEXT.title).child("恢复会话"))
          .child(div().min_w(0).truncate().text_size(TEXT.caption).text_color(t.dim).child(this.cwd()?.replace(/^\/Users\/[^/]+/, "~") ?? "没有终端")),
      )
      .child(
        Input.new(this.input)
          .h(28)
          .flex_none()
          .px(8)
          .rounded(6)
          .border_1()
          .border_color(t.border)
          .bg(t.input)
          .text_size(TEXT.caption),
      )
      .when(Boolean(this.error), (el) => el.child(div().px(4).flex_none().text_color(t.blocked).child(this.error)))
      .child(
        v_flex()
          .id("resume-list")
          .flex_1()
          .min_h(0)
          .overflow_y_scrollbar()
          .children(rows.map(row)),
      )
      .when(!rows.length && !this.error, (el) => el.child(div().px(4).py(6).flex_none().text_color(t.dim).child("这个目录下没有找到可以恢复的会话。")))
      .when(rows.length, (el) =>
        el.child(
          h_flex()
            .px(4)
            .flex_none()
            .justify_between()
            .text_size(TEXT.caption)
            .text_color(t.dim)
            .child(div().child(term && kindOf(term) !== "shell" ? "窗格里有程序在运行,先退出才能恢复" : "↑↓ 选择 · ↵ 恢复 · esc 取消"))
            .child(div().child(`${rows.length} 个会话`)),
        ),
      );
  }
}
