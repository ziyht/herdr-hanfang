// 空间轨道:侧栏里的紧凑空间列表。每行一个空间,终端只画图标、横向换行排列;
// 图标颜色跟随状态(agent: working/blocked/done/idle,普通 shell 为中性色),
// 悬停显示终端名,右键弹出与终端区一致的菜单(关闭、改名、分屏…)。
import { div, svg, image, View } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { spaces, machines, panes, agents, terminals, run, openOverlay, closeOverlay, theme, settings, shared, setShared, hc, readTextFile, home, exec, playSound, window } from "herdr";
import { PRStatusObserver, prPlaceKey, prAppearance } from "../git/pr-status.js";
import { effectiveTags, loadTags, loadFilter, saveFilter, matches, matchesUnder, pruneOrphans, saveTags } from "../tags.js";
import { usableTitle, cleanTitle } from "../title.js";
import { commandRunning } from "../cmd.js";
import { TagChip, TagRow, openTagPicker } from "./tag-ui.js";
import { NotesButton } from "./machine-notes.js";
import { openMachineCard } from "./machine-card.js";
import { RECONN, FOLD_STORE, reconnect, loadFolded, saveFolded, toggleFolded } from "../machinecard.js";
import { notesOf, noteLines, loadNotes } from "../notes.js";
import { fitTags } from "../tagfit.js";
import { railPalette } from "../railcolors.js";
import { headReader, branchLabel, readIn, sleepOf } from "../githead.js";
import { groupPanes, countPanes, OTHER, DIR_FOLD_STORE, tipSections, middleTrim, dirKey, loadDirFold, dirOpen, toggleDirFold, pruneDirFold } from "../termgroups.js";
// 汉坊配置页的开关(存取和联动规则在 hanfang-settings/prefs.js,不 import herdr):每次渲染在读设置处现读一份,
// 拨动开关后立即生效。this.hf 是 effective() 算过的结果,渲染各处只看它。
import { loadPrefs, effective, tagBarShown, shouldReread } from "../prefs.js";

const TEXT = { caption: 11, label: 12.8 };

// 轨道里的三层色块:机器分组行、空间标题行、终端图标区。没有边框,也没有分隔线,机器 / 空间 / 终端
// 靠三种不同的底色区分(配色见 railcolors.js),一个空间的标题行和终端区上下直接相接、合成一块。
// 颜色每次渲染在 render() 里算一次(见 cardStyle),各张卡片共用;浅色、深色主题下都跟着变:
// 选中的空间标题行用强调色(叠在侧栏底色上),悬停的标题行比平时亮一档。
const CARD = { margin: 8, pad: 6, gap: 5, radius: 8, join: 3 }; // join:机器行和它下面第一张卡片之间的空隙

// 行里留给标签的宽度 = 轨道主体的宽度 - 行里其它列 - 行名至少保住的宽度。
// 标题行在空间卡片里(见 CARD):卡片的左右外边距和边框也算进行里的固定占用,列间距 6。
// 其它列都是定宽的图标和按钮;估算宽度见 tagfit.js。
const NAME_MIN = 56; // 行名至少这么宽(约 7 个英文字符),再窄就让标签折成「+N」
const TAG_FIXED = {
  // 三角 12 + 机器图标 13 + 备注 16 + 「+」14 + 连接圆点 8 + 内边距 10 + 外边距 16 + 6 段间距
  machine: 12 + 13 + 16 + 14 + 8 + 10 + 16 + 36,
  // 头像 16 + 状态符号 12 + 标题行内边距 12 + 左右外边距 16 + 4 段间距(外边距和内边距都是 CARD 的数)
  space: 16 + 12 + 12 + 16 + 24,
};

// 与其它画空间头像的 mod 相同的每色一强色表。
const AVATAR_COLORS = {
  ansi6: "#22a99a",
  ansi3: "#e3814f",
  ansi4: "#5b8def",
  ansi5: "#8b7cf6",
  ansi2: "#3fae6a",
  ansi1: "#d9649a",
};

// 断连机器的重连状态(RECONN)在 machinecard.js:和右键弹出的机器卡片共用一份。

// 状态 → 主题色(沿用应用的色彩机制:t.working/blocked/done/idle/unknown)。
function tone(t, status) {
  return status ? (t[status] ?? t.unknown) : t.muted;
}

function glyph(status) {
  return status === "blocked" || status === "done" ? "●" : "·";
}

// 运行中:agent 报告 working,或 shell 前台有程序在执行
// (zsh 跑命令、nvim、kubectl…;与 better-sidebar 的 busy 判定一致)。
// hermes 例外:由 OSC 状态驱动(agent-hooks 桥),无状态时不闪,避免误报。
function running(p) {
  if (isHermes(p)) return p.status === "working";
  return p.status === "working" || !(p.program?.shell || p.program?.agent);
}

// 「运行中」的慢闪烁:黄色,一个来回 1.6 秒,原生动画(仅可见时运行)。
const PULSE = { from: 1, to: 0.35, period: 1600 };

// pi agent:按程序表识别(与 over9k 的判定一致)。
function isPi(p) {
  return p.app === "pi" || p.program?.key === "pi";
}

// hermes agent:OSC 7501 上报 app=hermes(agent-hooks/herdr-status.py 桥)。
function isHermes(p) {
  return p.app === "hermes" || p.program?.key === "hermes";
}

// 终端名 → 状态文件名:hook 侧落盘时把 / 换成 _(见 hermes-bridge/herdr-status.py),
// 远端窗格的终端名形如 "vps/t7",这边必须同样处理才能对上。
const termKey = (term) => String(term).replace(/\//g, "_");

// hermes 会话状态词 → Herdr 状态槽(error 归入 idle,不虚报 blocked);
// 面板 OSC 只在启动时报一次 idle,非 working 状态一律以会话记录为准。
const HERMES_STATE = { working: "working", done: "done", idle: "idle", error: "idle", blocked: "blocked" };

// hermes 页脚(Hermes 自己渲染的那行):
//   " ☤ DeepSeek-V4.1-Flash-1017 · 327K/1M · [███░░░░░░░] 31% · ◎ 66.5% · …"
// 直接用它的用量/上限/占比:模型换不换、窗口多大都不用猜,和用户看到的一致。
function hermesFooter(text) {
  for (const line of (text ?? "").split("\n").reverse()) {
    const m = /(\d+(?:\.\d+)?)\s*([kKmM])?\s*\/\s*(\d+(?:\.\d+)?)\s*([kKmM])\b[^\n]*?(\d+(?:\.\d+)?)\s*%/.exec(line);
    if (!m) continue;
    const scale = (u) => (/m/i.test(u ?? "") ? 1e6 : /k/i.test(u ?? "") ? 1e3 : 1);
    return { used: Math.round(Number(m[1]) * scale(m[2])), limit: Math.round(Number(m[3]) * scale(m[4])), pct: Number(m[5]) };
  }
  return null;
}

// 页脚读不到时(无终端会话)的兜底:按模型记住页脚报过的窗口(localStorage),
// 从没见过的模型按 1M 算——比原来写死 131072 靠谱得多。
const WINDOWS_KEY = "rail.context.windows";

// pi 的页脚行:"↑5.5k ↓72 8.6%/66k (auto) …" —— 取上下文占比(参照 over9k)。
function piFooter(text) {
  // 页脚如 "↑5.5k ↓72 8.6%/66k …":占比 + 分母(上下文上限,66k / 1.0M)
  for (const line of (text ?? "").split("\n").reverse()) {
    const m = /(?:^|\s)(\d+(?:\.\d+)?)%\/([0-9.]+[kKmM])\b/.exec(line);
    if (m) {
      const n = parseFloat(m[2]);
      const limit = /[mM]$/.test(m[2]) ? n * 1e6 : n * 1e3;
      return { pct: Number(m[1]), limit };
    }
  }
  return null;
}

// 占比配色:<50% 绿,50–80% 黄,>80% 红(主题的 ansi 色)。
function contextColor(t, pct) {
  return pct >= 80 ? t.ansi1 : pct >= 50 ? t.ansi3 : t.ansi2;
}

// 拖动排序的落点指示线:atTop = 画在行顶,否则画在底边。inset 是左右各让出的宽度
// (画在圆角卡片里时让开圆角,线头不会戳出圆角)。
function dropLine(t, atTop, inset = 0) {
  return div()
    .absolute()
    .left(inset)
    .right(inset)
    .h(2)
    .rounded(1)
    .bg(t.accent)
    .when(atTop, (line) => line.top(0))
    .when(!atTop, (line) => line.bottom(0));
}

export default class Rail extends View {
  init(_props, cx) {
    // 机器折叠(参照 orca 的机器分隔:点机器头折叠整组)。存在 shared 里,机器卡片也能改;
    // 第一次升级时把以前存在 localStorage 的折叠状态搬过来,升级前折叠着的不丢。
    const io = { shared, setShared };
    if (shared(FOLD_STORE) == null) {
      let legacy = [];
      try { legacy = JSON.parse(localStorage.getItem("rail.machines.folded") ?? "[]"); } catch { /* 坏值当没折叠 */ }
      if (Array.isArray(legacy) && legacy.length) saveFolded(io, new Set(legacy));
    }
    this.foldedMachines = loadFolded(io);
    // 终端按目录分组的折叠状态(存在共享状态里,重开后还在)和每个空间现在的分组(见 termGroups)。
    this.dirFold = loadDirFold(io);
    this.groupSnap = new Map();
    this.hoverSpace = null;
    // 分组目录的 git 分支(见 refreshBranches):「机器|目录 → { branch | detached, root }」,null 是查过了、不是仓库。
    this.git = new Map();
    this.gitDirty = false;
    this.gitAt = 0; // 上一次读完分支的时刻(定时重读按它算)
    // 读分支的常驻循环,在 init 里启动:cx.timer 的回调里用 cx.spawn 起的异步任务会在回调返回之后被收走,
    // 还没读完就没了(见 MOD-RULES)。每秒看一次:有新的目录要查就读;窗口看得见时每 5 秒重读一遍。
    cx.spawn(async (cx) => {
      for (;;) {
        try {
          // 要不要读由配置决定:关掉「显示分支」后定时重读一起停止,间隔也可调(见 prefs.js 的 shouldReread)。
          if (shouldReread(effective(loadPrefs({ shared, setShared })), { dirty: this.gitDirty, visible: window()?.visible, elapsed: Date.now() - this.gitAt }))
            await this.refreshBranches(cx);
        } catch { /* 这一轮读失败了:不影响循环,下一秒再来 */ }
        await new Promise((done) => cx.timer.after(1000, done));
      }
    });
    // 图标记忆:终端上一个非 shell 程序的图标(命令结束回落 shell 后继续显示,
    // 直到执行下一条命令)。持久化,重开窗口/重启后仍保留。
    this.lastProg = JSON.parse(localStorage.getItem("rail.lastProg") ?? "{}");
    // 同时公布到共享状态:标签栏(hanfang-tabs)的图标记忆以此为底,两边重启后看到的一致。
    setShared("hanfang.lastProg", this.lastProg);
    this.updateColors(spaces());
    this.tags = loadTags({ shared, setShared });
    this.filter = loadFilter({ shared, setShared });
    this.width = 0; // 轨道主体的宽度,由 render 里 rail-body 的 on_size_change 量到
    cx.timer.every(1000, (cx) => {
      this.updateColors(spaces());
      this.pruneTags();
      // 空间没了,它终端分组的折叠记录跟着删。
      const kept = pruneDirFold(this.dirFold, new Set(spaces().map((x) => x.id)));
      if (kept) { this.dirFold = kept; setShared(DIR_FOLD_STORE, kept); }
    });
    // pi agent 的上下文占比:轮询各 agent 屏幕末尾的页脚(参照 over9k)。
    // 拖动排序状态:pressed = 按下的空间下标,over = 指针所在行,dragged = 刚拖过(抑制随后的 click)
    this.pressed = null;
    this.over = null;
    this.dragged = false;
    this.piContext = {}; // terminal address -> 上下文百分比
    // hermes 页脚直接读出来的用量/上限/占比:terminal address -> {used, limit, pct}
    this.hermesScreen = {};
    // 模型 -> 窗口(从页脚学到后记住,JSON 兜底时用)
    try { this.windows = JSON.parse(localStorage.getItem(WINDOWS_KEY) ?? "{}"); } catch { this.windows = {}; }
    this.polling = false;
    this.pollContext(cx);
    cx.timer.every(5000, (cx) => this.pollContext(cx));
    // hermes 会话状态:窗格按终端名直读 ~/.hermes/herdr-status/term/<terminal>.json
    // (agent-hooks/herdr-status.py 按 HC_TERMINAL_ID 落盘,终端本身就是身份,不用匹配)。
    this.termRecs = {}; // terminal -> {session_id, state, context_tokens, model, ts}
    this.termPolling = false;
    this.pollHermes(cx);
    cx.timer.every(1000, (cx) => this.pollHermes(cx));
    // 终端清单弹层:悬停状态驱动(看门狗负责关闭)
    this.tipChipHovered = false;
    this.tipBothLeftAt = 0;
    this.tipGen = 0;
    cx.timer.every(100, () => this.tipWatchdog());
    // PR 状态徽标(收编自 better-sidebar 的 pr-status.js;gh 查询,60s 自节流)
    this.pr = new PRStatusObserver();
    this.refreshPRs(cx);
    cx.timer.every(3000, (cx) => this.refreshPRs(cx));
  }

  // 空间的检出位置:第一个终端的 cwd,否则空间自己的 folder。
  place(s) {
    const tabs = new Set((s.tabs ?? []).map((c) => c.id));
    const pane = panes().find((p) => tabs.has(p.tab) && p.cwd);
    return { machine: s.machine, folder: pane?.cwd || s.folder, branch: pane?.branch ?? null };
  }

  refreshPRs(cx) {
    this.pr.refresh(
      spaces().filter((s) => this.place(s).folder).map((s) => this.place(s)),
      cx,
    );
  }

  // ── 标签 ──────────────────────────────────────────────────────────────
  // 上下文快照:tags.js 不 import herdr,数据由这里每次算标签时传入。
  tagCtx() {
    return { spaces: spaces(), machines: machines(), panes: panes() };
  }

  // 某一级「自己打的」用户标签(不含自动、不含继承):行上画的就是这些。
  ownTags(kind, key) {
    this.tags = loadTags({ shared, setShared });
    return (this.tags?.[kind]?.[key] ?? []).map((value) => ({ value, label: value, kind: "user" }));
  }

  // 这一行能画几个用户标签。宽度还没量到时(第一次布局之前)沿用原来的 2 个。
  tagMax(tags, kind) {
    if (!this.width) return 2;
    return fitTags(tags, this.width - (TAG_FIXED[kind] ?? 0) - NAME_MIN);
  }

  // 行里的用户标签。点一个就切换筛选里有没有它:筛选是 AND,所以连着点几个标签会逐步缩小,
  // 再点一下已在筛选里的标签就把它移出。已选的标签同时显示在上方工具条里。
  tagRow(tags, t, kind) {
    return TagRow(tags, t, { max: this.tagMax(tags, kind), onClick: (tag, cx) => this.toggleFilter(tag.value, cx) });
  }

  // 某一级的有效标签(含继承)。kind: "machine" | "space" | "term"
  // 每次从 shared 读最新:弹层里加/删标签后,下一个渲染立即生效。
  tagsOf(kind, key) {
    this.tags = loadTags({ shared, setShared });
    return effectiveTags(this.tags, kind, key, this.tagCtx());
  }

  // 孤儿清理:空间/机器/终端没了,标签跟着删(和 space.colors 一个节奏)。
  pruneTags() {
    const next = pruneOrphans(this.tags, this.tagCtx());
    if (next) {
      this.tags = next;
      saveTags({ shared, setShared }, next);
    }
  }

  // 筛选:点 chip 切换;AND 匹配;筛选值与标签一样大小写不敏感。
  toggleFilter(value, cx) {
    const norm = (v) => String(v).toLowerCase();
    const has = this.filter.map(norm).includes(norm(value));
    this.filter = has ? this.filter.filter((v) => norm(v) !== norm(value)) : [...this.filter, value];
    saveFilter({ shared, setShared }, this.filter);
    cx.notify();
  }

  clearFilter(cx) {
    this.filter = [];
    saveFilter({ shared, setShared }, []);
    cx.notify();
  }

  // 标签工具条:左筛选按钮(始终在),有筛选时中间是已选 chip、右边清空。
  tagToolBar(t) {
    return h_flex()
      .id("rail-tag-bar")
      .flex_none()
      .h(24)
      .mx(8)
      .mb(2)
      .px(2)
      .gap(4)
      .items_center()
      .rounded(6)
      .child(
        h_flex()
          .id("rail-tag-button")
          .size(20)
          .flex_none()
          .rounded(5)
          .items_center()
          .justify_center()
          .cursor_pointer()
          .text_color(this.filter.length ? t.accent : t.dim)
          .hover((s) => s.bg(t.hover).text_color(t.foreground))
          .when(this.pressed === null, (el) =>
            el.tooltip(
              this.filter.length
                ? `筛选中:${this.filter.join("、")} · 左键关闭,右键改筛选`
                : "按标签筛选 · 右键选择标签",
            ),
          )
          // 左键:有筛选就一键关掉(不弹选择器);没筛选时等同右键,打开选择器。
          .on_click((_e, cx) => {
            cx.stop_propagation();
            if (this.filter.length) this.clearFilter(cx);
            else openTagPicker();
          })
          // 右键:始终打开选择器(改筛选条件)。
          .on_mouse_down("right", (_e, cx) => {
            cx.stop_propagation();
            openTagPicker();
          })
          .child(svg("mods/hanfang-sidebar/icons/tag.svg").size(12).flex_none()),
      )
      .when(this.filter.length, (el) =>
        el
          .children(this.filter.map((v) => TagChip(this.tagValueToTag(v, t), t, { onClick: (cx) => this.toggleFilter(v, cx) })))
          .child(div().flex_1())
          .child(
            div()
              .id("rail-tag-clear")
              .flex_none()
              .px(4)
              .text_size(10)
              .text_color(t.dim)
              .cursor_pointer()
              .hover((s) => s.text_color(t.foreground))
              .on_click((_e, cx) => this.clearFilter(cx))
              .child("清空"),
          ),
      );
  }

  // 筛选条里一个 value → 药丸:按前缀判断是 machine / space / user。
  tagValueToTag(value, t) {
    if (value.startsWith("machine:")) return { value, label: value.slice(8), kind: "machine" };
    if (value.startsWith("space:")) return { value, label: value.slice(6), kind: "space" };
    return { value, label: value, kind: "user" };
  }

  // 一个空间在当前筛选下是否显示:自己的有效标签要命中全部筛选值。
  spaceMatches(s) {
    return matches(this.tagsOf("space", s.id), this.filter);
  }

  // 一个终端在当前筛选下是否显示。上层空间的标签已经满足的筛选值不用终端重复满足
  // (见 tags.js 的 matchesUnder):按机器或空间的标签筛选时终端照常显示,
  // 筛选带终端才有的标签时才只留命中的终端。
  termMatches(s, p) {
    const ctx = this.tagCtx();
    const store = loadTags({ shared, setShared });
    const own = effectiveTags(store, "term", p.terminal, ctx);
    const upper = effectiveTags(store, "space", s.id, ctx);
    return matchesUnder(upper, own, this.filter);
  }

  // 空间行右端的 PR 徽标:状态图标着状态色,悬停出标题,点击开浏览器。
  prBadge(s, t) {
    const place = this.place(s);
    if (!place.folder) return null;
    const prs = (this.pr.entries.get(prPlaceKey(place.machine, place.folder))?.prs ?? []).filter(Boolean);
    const badge = h_flex().gap(4).flex_none().items_center();
    if (!prs.length) return badge;
    const pr = prs[0];
    const st = prAppearance(pr, t);
    return badge
      .child(
        h_flex()
          .id(`rail-pr-${s.id}-${pr.number}`)
          .gap(3)
          .items_center()
          .cursor_pointer()
          .text_color(st.color)
          .when(this.pressed === null, (el) => el.tooltip(`${pr.repository}#${pr.number} · ${st.label}\n${pr.title}`))
          .on_click(() => exec("open", [pr.url]).catch(() => {}))
          .child(svg(`mods/hanfang-sidebar/icons/${st.icon}.svg`).size(12).flex_none().text_color(st.color)),
      )
      .when(
        prs.length > 1,
        (el) =>
          el
            .text_size(TEXT.caption)
            .text_color(t.dim)
            .when(this.pressed === null, (el) => el.tooltip(prs.map((p) => `${p.repository}#${p.number}`).join("\n")))
            .child(`+${prs.length - 1}`),
      );
  }

  // 每 1s:对每个 hermes 窗格读它自己终端名的状态文件。文件不存在(会话还没写过、
  // 或 on_session_end 刚删掉)就当我没记录,不猜、不兜底。
  pollHermes(cx) {
    if (this.termPolling) return; // 上一轮还没读完,别叠(cx.spawn 不排队)
    this.termPolling = true;
    cx.spawn(async (cx) => {
      try {
        const next = {};
        for (const p of panes()) {
          if (!p.terminal || !isHermes(p)) continue;
          let rec = null;
          try {
            const raw = await readTextFile(`${home()}/.hermes/herdr-status/term/${termKey(p.terminal)}.json`);
            if (raw) rec = JSON.parse(raw);
          } catch {
            /* 缺文件/正在原子替换:本轮跳过该窗格 */
          }
          if (!rec || typeof rec !== "object") continue;
          next[p.terminal] = {
            session_id: rec.session_id ?? null,
            state: rec.state ?? null,
            context_tokens: typeof rec.context_tokens === "number" ? rec.context_tokens : null,
            model: rec.model ?? null,
            ts: rec.ts ?? 0,
          };
        }
        const sig = JSON.stringify(next);
        if (sig === JSON.stringify(this.termRecs)) return;
        this.soundHermes(this.termRecs, next);
        this.termRecs = next;
        // 发布给 Agents 侧栏(同一个 sidebar 实例):它按窗格终端查同一份数据。
        setShared("hanfang.term", next);
        cx.notify();
      } finally {
        this.termPolling = false; // 中途抛错也别把轮询焊死
      }
    });
  }

  // 状态跳变提示音:同一会话 working → done/blocked 且没盯着那个终端 → 播放
  // (对齐 Herdr 原生 sounds 的"没在看才响"语义)。按 session_id 比,不看终端,
  // 这样会话中途换窗格也不会漏响;从没见过的会话(刚启动)不算跳变。
  soundHermes(prev, next) {
    if (!effective(loadPrefs({ shared, setShared })).sb14HermesSound) return; // 配置页:关掉 Hermes 提示音
    const prevState = new Map();
    for (const r of Object.values(prev ?? {})) {
      if (r?.session_id) prevState.set(r.session_id, r.state);
    }
    const live = new Map(panes().filter((p) => p.terminal).map((p) => [p.terminal, p]));
    for (const [term, r] of Object.entries(next)) {
      const was = r.session_id ? prevState.get(r.session_id) : undefined;
      if (was === undefined || was === r.state) continue;
      if (r.state !== "done" && r.state !== "blocked") continue;
      if (live.get(term)?.focused) continue;
      playSound(r.state);
    }
  }

  // 一个窗格的 hermes 记录:终端名直查。没有就是没有——不再按 cwd 猜、不看时效、不排序。
  hermesRec(p) {
    return this.termRecs[p.terminal] ?? null;
  }

  pollContext(cx) {
    if (this.polling) return;
    this.polling = true;
    cx.spawn(async (cx) => {
      const mine = panes().filter((p) => p.terminal && (isPi(p) || isHermes(p)));
      let changed = false;
      for (const p of mine) {
        const r = await hc(["read", p.terminal, "--lines", "12"]).catch(() => null);
        if (isHermes(p)) {
          // hermes:同一块屏的页脚里就有 Hermes 自己算的用量/上限/占比
          const f = hermesFooter(r?.stdout);
          if (JSON.stringify(this.hermesScreen[p.terminal]) !== JSON.stringify(f ?? null)) {
            if (f) this.hermesScreen[p.terminal] = f;
            else delete this.hermesScreen[p.terminal];
            changed = true;
          }
          // 顺手把该模型的真实窗口记住,供页脚读不到时兜底
          if (f) {
            const rec = this.hermesRec(p);
            const model = rec?.model ?? null;
            if (model && this.windows[model] !== f.limit) {
              this.windows[model] = f.limit;
              localStorage.setItem(WINDOWS_KEY, JSON.stringify(this.windows));
            }
          }
          continue;
        }
        const f = piFooter(r?.stdout);
        if (f === null) {
          if (p.terminal in this.piContext) {
            delete this.piContext[p.terminal];
            changed = true;
          }
        } else if (JSON.stringify(this.piContext[p.terminal]) !== JSON.stringify(f)) {
          this.piContext[p.terminal] = f;
          changed = true;
        }
      }
      const live = new Set(mine.map((p) => p.terminal));
      for (const k of Object.keys(this.piContext)) {
        if (!live.has(k)) {
          delete this.piContext[k];
          changed = true;
        }
      }
      for (const k of Object.keys(this.hermesScreen)) {
        if (!live.has(k)) {
          delete this.hermesScreen[k];
          changed = true;
        }
      }
      // 发布给 Agents 侧栏(hanfang-sidebar):它显示同一批终端的 token 占比,
      // 直接用这里从 Hermes 页脚读到的数,避免两处各算一套、数字对不上。
      const pubSig = JSON.stringify(this.hermesScreen);
      if (pubSig !== this.ctxSig) {
        this.ctxSig = pubSig;
        setShared("hanfang.context", this.hermesScreen);
      }
      this.polling = false;
      if (changed) cx.notify();
    });
  }

  // 空间头像配色共享给应用自己的空间菜单;在数据同步时做,不在 render 里。
  updateColors(sp) {
    const palette = ["ansi6", "ansi3", "ansi4", "ansi5", "ansi2", "ansi1"];
    const ids = new Set(sp.map((p) => p.id));
    const kept = Object.fromEntries(
      Object.entries(shared("space.colors") ?? {}).filter(([id]) => ids.has(id)),
    );
    let changed = Object.keys(kept).length !== Object.keys(shared("space.colors") ?? {}).length;
    for (const p of sp) {
      if (kept[p.id] || p.name === "~") continue;
      const uses = (c) => Object.values(kept).filter((v) => v === c).length;
      kept[p.id] = palette.reduce((best, c) => (uses(c) < uses(best) ? c : best));
      changed = true;
    }
    if (changed) setShared("space.colors", kept);
  }

  menu(tab, target) {
    openOverlay({
      mod: "hanfang-menu",
      kind: "popup",
      width: 200,
      height: 260,
      props: { tab, target },
    });
  }

  // ── 一个空间:名字行 + 终端图标横排 ────────────────────────────────────────

  avatar(s, t) {
    const color = (shared("space.colors") ?? {})[s.id] ?? "ansi6";
    const fill = color.startsWith("#") ? color : (AVATAR_COLORS[color] ?? t[color]);
    return h_flex()
      .size(16)
      .flex_none()
      .rounded(4)
      .opacity(0.55)
      .bg(fill)
      .items_center()
      .justify_center()
      .text_size(10)
      .font_bold()
      .text_color("#ffffff")
      .child([...s.name][0]?.toUpperCase() ?? "?");
  }

  // 空间状态:应用给的 s.status 基于面板 OSC(hermes 恒 idle),这里按空间内
  // 各 agent 的有效状态取最紧急自算,与轨道图标/agents 列表一致。
  spaceStatus(s) {
    const RANK = { blocked: 0, done: 1, working: 2, idle: 3 };
    const tabs = new Set((s.tabs ?? []).map((c) => c.id));
    let best = null;
    for (const p of panes()) {
      if (!tabs.has(p.tab)) continue;
      const rec = isHermes(p) ? this.hermesRec(p) : null;
      let st = rec ? (HERMES_STATE[rec.state] ?? p.status) : p.status;
      if (st === "done" && p.focused) st = "idle";
      if (st && (best === null || (RANK[st] ?? 9) < (RANK[best] ?? 9))) best = st;
    }
    return best ?? s.status;
  }

  // 空间卡片的配色:每次渲染只算一次(render 里),各张卡片共用。
  cardStyle(t) {
    return railPalette(t);
  }

  // 空间色块的标题行(图标 + 名字 + 标签 + 状态圆点等),是终端区块上面紧挨着的一条。它是可点的
  // 行:点一下切换到这个空间。拖动排序(0.1.18 窗口级 move/up):指针离开本行、甚至拖出侧栏仍跟手;
  // 松手落在哪一行就把该空间移到那一位(space.move,1 = 第一个)。只在同一台机器内允许。
  // 拖动的监听挂在标题行和终端图标区两处,往哪块上瞄都算落在这个空间。tail = 下面还有终端区块
  // (有就只圆上面两个角,和终端区块连成一块;没有就四个角都圆)。
  spaceRow(s, t, i, tail) {
    const tags = this.ownTags("space", s.id);
    const status = this.spaceStatus(s);
    const row = h_flex()
      .id(`rail-space-${s.id}`)
      .relative()
      .h(this.hf.sb36Title) // 标题行高度(配置页可调,默认 26)
      .px(CARD.pad)
      .flex_none()
      .gap(6)
      .items_center()
      .rounded_tl(this.hf.sb36Radius)
      .rounded_tr(this.hf.sb36Radius)
      .when(!tail, (el) => el.rounded_bl(this.hf.sb36Radius).rounded_br(this.hf.sb36Radius))
      .bg(s.active ? this.card.active : this.card.title)
      // 悬停:标题行换成亮一档的底色(不用边框和线条)。
      .when(!s.active, (el) => el.hover((st) => st.bg(this.card.hover)))
      .cursor_pointer()
      .on_click(() => {
        // 拖完松手也会算一次点击:别把刚排好的空间又切过去。
        if (this.dragged) {
          this.dragged = false;
          return;
        }
        run("space.select", { id: s.id });
      })
      .on_mouse_down("left", (_e, cx) => {
        this.pressed = i;
        this.over = i;
        this.dragged = false;
        // 开始拖:收起已经在显示的悬停弹层,并重绘(其它行的悬停提示同时撤掉)
        this.tipPending = null;
        this.tipChipHovered = false;
        if (this.tipId) { closeOverlay(this.tipId); this.tipId = null; }
        cx.notify();
      })
      .on_mouse_down("right", () => this.menu("space", { id: s.id }))
      .on_window_mouse_move((e, cx) => this.dragOver(i, s, e, cx))
      .on_window_mouse_up("left", (_e, cx) => this.dropOn(i, cx))
      .child(this.avatar(s, t))
      .child(
        div()
          .flex_1()
          .min_w(0)
          .truncate()
          .text_size(TEXT.label)
          .text_color(s.active ? t.foreground : t.muted)
          .child(s.name),
      )
      // 空间只显示自己打的用户标签(不显示从机器继承的,否则层层堆叠很乱)。筛选中也照常显示。
      .when(tags.length > 0, (el) => el.child(this.tagRow(tags, t, "space")))
      .child(
        div()
          .flex_none()
          .text_size(12)
          .text_color(tone(t, status))
          .child(glyph(status)),
      )
      .child(this.prBadge(s, t));
    // 落点指示线(往上拖):显示在卡片顶部。往下拖那条画在卡片里终端清单的下方
    // (见 chips()),否则会插在标题行与它自己的终端图标之间。
    if (this.pressed !== null && this.over === i && this.pressed > i)
      row.child(dropLine(t, true, this.hf.sb36Radius));
    return row;
  }

  // 一个空间的色块:标题行在上,终端图标区紧贴在下面(两块底色不同,合起来是一个空间)。
  // 左右和机器分组行对齐,空间之间留 CARD.gap。容器自己不画任何东西:底色在标题行和终端区上,
  // 正在拖动排序时,被按下的那个空间(不在落点上)整体半透明。
  spaceCard(s, t, i, row, chips) {
    return v_flex()
      .id(`rail-space-card-${s.id}`)
      .relative()
      .flex_none()
      .mx(CARD.margin)
      .mb(this.hf.sb36Gap) // 卡片之间的间距(配置页可调,默认 5)
      .when(this.pressed === i && this.over !== i, (el) => el.opacity(0.5))
      .child(row)
      .when(chips, (el) => el.child(chips));
  }

  // 窗口级移动命中:指针在本元素框内、且按下的是同一台机器的空间时,把它记为落点。
  // 空间行和它下面的终端清单都挂这个,往哪块上瞄都算落在这个空间。
  dragOver(i, s, e, cx) {
    if (this.pressed === null || e.pressed_button !== "left") return;
    const b = e.bounds;
    const inside = b && e.local_position.x >= 0 && e.local_position.y >= 0 &&
      e.local_position.x <= b.width && e.local_position.y <= b.height;
    if (!inside) return;
    const src = spaces()[this.pressed];
    if (!src || (src.machine ?? null) !== (s.machine ?? null)) return;
    if (this.over !== i) {
      this.over = i;
      this.dragged = true;
      cx.notify();
    }
  }

  // 松手落位:每行都收到窗口级 release,只有目标行(i === over)才处理。
  dropOn(i, cx) {
    if (this.pressed === null || i !== this.over) return;
    const from = this.pressed;
    this.pressed = null;
    this.over = null;
    if (from !== i) {
      const target = spaces()[from];
      if (target) run("space.move", { id: target.id, index: i + 1 });
      this.dragged = true;
    }
    cx.notify();
  }

  // 一个终端的上下文占比:pi 取屏幕页脚,hermes 取会话记录;无数据返回 {}。
  ctxPct(q, rec = null) {
    const k = (n) => (n >= 1e6 ? `${(n / 1e6).toFixed(1).replace(/\.0$/, "")}M` : n >= 1000 ? `${Math.round(n / 1000)}k` : String(n));
    let pct = this.piContext[q.terminal];
    if (pct !== undefined)
      return {
        pct: pct.pct,
        detail: `上下文 ${pct.pct}%`,
        tokens: `${k(Math.round((pct.limit * pct.pct) / 100))}/${k(pct.limit)}`,
      };
    // hermes:优先用页脚里 Hermes 自己算的那一套(和终端里显示的一致);
    // 页脚读不到(无终端会话/正在滚动)时才退回 JSON 里的 context_tokens。
    const screen = this.hermesScreen?.[q.terminal];
    if (screen) return { pct: screen.pct, detail: `上下文 ${screen.used}/${screen.limit} tok(${screen.pct}%)`, tokens: `${k(screen.used)}/${k(screen.limit)}` };
    rec = rec ?? (isHermes(q) ? this.hermesRec(q) : null);
    // 记录里只有状态、没有 token 数(该会话还没报过 pre_api_request):不画进度条。
    if (!rec || typeof rec.context_tokens !== "number") return {};
    const window = this.windows?.[rec.model ?? ""] ?? 1000000;
    pct = Math.min(100, Math.round((rec.context_tokens / window) * 1000) / 10);
    return { pct, detail: `上下文 ${rec.context_tokens}/${window} tok(${pct}%)`, tokens: `${k(rec.context_tokens)}/${k(window)}` };
  }

  // 弹层看门狗:图标和弹层都不在悬停(宽限 300ms 过渡)才关闭。
  tipWatchdog() {
    // 延迟和开关每次现读(配置页里改了下一次计时就按新的算)。
    const hf = effective(loadPrefs({ shared, setShared }));
    // 拖动排序时一律不弹悬停弹层(也不留残留)
    if (this.pressed !== null) {
      this.tipPending = null;
      this.tipChipHovered = false;
      if (this.tipId) { closeOverlay(this.tipId); this.tipId = null; }
      return;
    }
    if (this.tipPending) {
      if (!this.tipChipHovered) this.tipPending = null;
      else if (Date.now() - this.tipPending.at >= hf.tipOpenMs) {
        const { p, all, root } = this.tipPending;
        this.tipPending = null;
        this.openTip(p, all, root);
      }
    }
    if (!this.tipId) return;
    if (!hf.sb15HoverTip) { // 悬停清单被关掉了:已经弹出的清单收起
      closeOverlay(this.tipId);
      this.tipId = null;
      return;
    }
    const ph = shared("hanfang.tip.hover");
    const popupHovered = ph && ph.gen === this.tipGen && ph.hover;
    if (this.tipChipHovered || popupHovered) {
      this.tipBothLeftAt = 0;
      return;
    }
    if (!this.tipBothLeftAt) this.tipBothLeftAt = Date.now();
    else if (Date.now() - this.tipBothLeftAt > hf.tipCloseMs) {
      closeOverlay(this.tipId);
      this.tipId = null;
    }
  }

  // 悬停:弹整个空间的终端清单(hanfang-tip 弹层,指针处弹出)。
  // 关闭由弹层自管理:指针移入弹层则保持,离开才关;直接移开 0.7s 后自闭。
  tipHover(on, p, all, root) {
    if (!this.hf?.sb15HoverTip) { // 配置页:关掉悬停清单后在图标上不再弹
      this.tipChipHovered = false;
      this.tipPending = null;
      return;
    }
    if (this.pressed !== null) { // 正在拖动:不追踪悬停,不弹
      this.tipChipHovered = false;
      this.tipPending = null;
      return;
    }
    // 延时 100ms:悬停满时限才真正弹(由看门狗兑现);提前离开则取消
    this.tipChipHovered = on;
    // root 是这个空间图标区的分组,悬停清单按它分段;chip() 在画图标时把它带下来(每个空间一棵)。
    this.tipPending = on ? { p, all, root, at: Date.now() } : null;
  }

  // 悬停清单:空间里有多个目录时,终端按目录分成几段(和图标区同一棵树,见 termgroups.js 的
  // tipSections),每段前面一行目录名;只有一个目录时不带目录名。折叠状态不影响,清单里始终是全部终端。
  // root 是这个空间图标区的分组(由 chips 一路传到图标上);拿不到时按原来的顺序平铺。
  openTip(p, all, root = null) {
    if (this.tipId) closeOverlay(this.tipId);
    this.tipGen += 1;
    const s = settings();
    // 与 hanfang-tip 显示字号一致(弹层收 1.5,行高按它算)。
    const size = Math.max(9, (s.ui_font_size ?? 12.5) - 1.5);
    const list = all ?? [p];
    // 名称回退链:重命名过的标签页名 > agent 的会话标题(title.js 的判断,和标签栏、
    // Agents 列表同一套)> Herdr 给的序号;拆分标签页(多行)拼上各自的会话标题以示区分。
    const terms = new Map(terminals().map((x) => [x.address, x.name ?? null]));
    const lines = list.map((q) => {
      const program = q.program ?? {};
      const space = spaces().find((s) => (s.tabs ?? []).some((tb) => tb.id === q.tab));
      const tab = space?.tabs?.find((tb) => tb.id === q.tab) ?? {};
      const siblings = list.filter((x) => x.tab === q.tab).length;
      const base = terms.get(q.terminal) || q.title || program.name || "终端";
      // 没起名的标签 tab.name 就是序号,所以先看有没有可用的会话标题。
      // 「显示会话标题」关掉时(配置页)不取会话标题,没起名的标签就显示序号。
      const session = this.hf.tb2SessionTitle && usableTitle(q.title, program, [q.terminal]) ? cleanTitle(q.title) : null;
      const named = tab.named ? tab.name : null;
      const name = named
        ? (siblings > 1 && session ? `${named} · ${session}` : named)
        : (session || tab.name || base);
      const { pct, tokens } = this.ctxPct(q);
      return {
        key: q.pane,
        mine: q.pane === p.pane,
        name,
        program: program.name && program.name !== name ? program.name : null,
        pct,
        tokens: tokens ?? null,
        tab: q.tab,
        terminal: q.terminal,
      };
    });
    // 分段:目录名一行 + 这一段的终端。目录只显示没省略时就是完整路径,过长时中间省略;目录是 git 仓库时
    // 后面跟分叉图标和分支名(和图标区的分组标题同一张表,见 refreshBranches)。
    const home = spaces().find((x) => (x.tabs ?? []).some((tb) => tb.id === p.tab));
    const branchFor = (path) => this.branchAt(home?.machine, path);
    const byPane = new Map(lines.map((l, i) => [list[i].pane, l]));
    const shown = [];
    const seen = new Set();
    // 分不分段由配置定(关掉「按目录分段」或「按目录分组」后平铺,见 prefs.js 的 effective)。
    for (const sec of this.hf.tipSections && root ? tipSections(root, new Set(list)) : []) {
      if (sec.dir !== null) {
        const repo = this.hf.showBranch ? branchFor(sec.dir) : null;
        const branch = branchLabel(repo);
        shown.push({
          key: `head-${shown.length}`,
          head: true,
          name: middleTrim(sec.dir),
          branch,
          // 悬停这一行能看完整的目录和分支
          full: !repo ? sec.dir : repo.detached ? `${sec.dir} · HEAD ${branch}` : `${sec.dir} · ${branch}`,
        });
      }
      for (const q of sec.items) {
        const l = byPane.get(q.pane);
        if (l && !seen.has(l)) { seen.add(l); shown.push(l); }
      }
    }
    const out = shown.length ? [...shown, ...lines.filter((l) => !seen.has(l))] : lines;
    this.tipId = openOverlay({
      mod: "hanfang-tip",
      kind: "popup",
      props: { lines: out, gen: this.tipGen },
      width: 360,
      height: 12 + out.length * (size + 8),
      ...(this.tipAt ? { at: this.tipAt } : {}),
    });
  }

  // 终端标签表(地址 → labels)。终端列表要向 Herdr 取全量,几十个图标各取一遍会把重绘拖过
  // Herdr 的时限(界面报 could not be re-rendered: interrupted),所以每次重绘只取一遍,见 render()。
  cmdLabels() {
    if (!this.labels) this.labels = new Map(terminals().map((x) => [x.address, x.labels]));
    return this.labels;
  }

  // 这个窗格现在是不是在忙:hermes 看会话记录(working),其余看有没有命令或 agent 在跑;Herdr 认不出
  // 前台程序时(带特权的 top 等)按 shell 处理,再看 shell 钩子打的「命令在跑」标签。图标的状态和
  // 终端分组的换组时机都用它。返回 { busy, rec }。
  paneBusy(p) {
    const rec = isHermes(p) ? this.hermesRec(p) : null;
    let busy = rec ? rec.state === "working" : running(p);
    if (!busy && !rec && p.program?.shell && !p.program?.agent) busy = commandRunning(this.cmdLabels().get(p.terminal));
    return { busy, rec };
  }

  // 一个终端的图标块:运行中变黄慢闪烁;其余状态着状态色;
  // 不可着色的图片图标加状态角点。
  chip(p, t, all = null, root = null) {
    // hermes:会话记录驱动状态(working=黄闪)与上下文占比;其余走通用逻辑。
    const { busy, rec } = this.paneBusy(p);
    // 有效状态:hermes 用会话记录(done 被盯着看时按原生语义转 idle),其余用面板状态。
    let eff = rec ? (HERMES_STATE[rec.state] ?? p.status) : p.status;
    if (eff === "done" && p.focused) eff = "idle";
    const color = busy ? t.ansi3 : tone(t, eff);
    let prog = p.program ?? {};
    if (!prog.shell && (prog.icon || prog.name)) {
      const prev = this.lastProg[p.terminal];
      if (!prev || prev.icon !== (prog.icon ?? null) || prev.name !== (prog.name ?? null)) {
        this.lastProg[p.terminal] = { icon: prog.icon ?? null, tint: !!prog.tint, name: prog.name ?? null };
        try { localStorage.setItem("rail.lastProg", JSON.stringify(this.lastProg)); } catch { /* 存不下就算了 */ }
        setShared("hanfang.lastProg", this.lastProg);
      }
    }
    let remembered = false;
    if (!prog.shell && (prog.icon || prog.name)) {
      /* 正在跑的命令:正常着色,不改 remembered */
    } else if (this.hf.sb12KeepIcon && prog.shell && this.lastProg[p.terminal]) {
      prog = { ...this.lastProg[p.terminal] }; // 回落 shell:沿用上次命令的图标(配置页可关)
      remembered = true; // 记忆态图标用灰调,与「正在跑」区分
    }
    const program = prog;
    const { pct } = this.ctxPct(p, rec);
    const hasBar = pct !== undefined && this.hf.sb13ContextBar;
    const label = p.title || program.name || "终端";
    const icColor = remembered ? t.muted : color;
    let icon = program.icon
      ? program.tint
        ? svg(program.icon).size(13).text_color(icColor)
        : image(program.icon).size(13)
            .when(remembered, (el) => el.opacity(0.55))
      : div()
          .text_size(TEXT.caption)
          .text_color(color)
          .child([...(program.name ?? "?")][0]?.toUpperCase() ?? "?");
    if (busy && this.hf.sb11Pulse) icon = icon.loop("opacity", PULSE); // 关掉闪烁后图标常亮
    return h_flex()
      .id(`rail-term-${p.pane}`)
      .relative()
      .size(18)
      .flex_none()
      .rounded(6)
      .items_center()
      .justify_center()
      .cursor_pointer()
      .when(p.focused, (el) => el.bg(t.selected))
      .when(!p.focused, (el) => el.hover((st) => st.bg(t.hover)))
      .on_hover((h) => this.tipHover(h, p, all, root))
      .on_mouse_move((e) => {
        // 记录图标位置,弹层定位到其正下方
        this.tipAt = { x: e.bounds.x, y: e.bounds.y + e.bounds.height + 6 };
      })
      .on_click(() => {
        run("tab.select", { id: p.tab });
        run("pane.focus", { terminal: p.terminal });
      })
      .on_mouse_down("right", () => this.menu("pane", { pane: p.pane, terminal: p.terminal }))
      .child(icon)
      .when(program.icon && !program.tint, (el) =>
        el.child(
          div()
            .absolute()
            .right(-1)
            .when(hasBar, (d) => d.top(-1))
            .when(!hasBar, (d) => d.bottom(-1))
            .size(5)
            .rounded(3)
            .bg(color)
            .when(busy && this.hf.sb11Pulse, (d) => d.loop("opacity", PULSE)),
        ),
      )
      // 上下文进度条:图标底部,底轨 18px,1px 高,填充宽度=占比,颜色随占比变。
      .when(hasBar, (el) =>
        el
          .child(div().absolute().left(2).right(2).bottom(2).h(1).bg(t.border))
          .when(pct > 0, (e) =>
            e.child(
              div()
                .absolute()
                .left(2)
                .bottom(2)
                .h(1)
                .w(Math.max(1, Math.round((18 * pct) / 100)))
                .bg(contextColor(t, pct)),
            ),
          ),
      );
  }

  plusChip(s, t) {
    return h_flex()
      .id(`rail-new-${s.id}`)
      .size(22)
      .flex_none()
      .rounded(6)
      .items_center()
      .justify_center()
      .cursor_pointer()
      .text_color(t.dim)
      .hover((st) => st.bg(t.hover).text_color(t.foreground))
      .when(this.pressed === null, (el) => el.tooltip("新建标签页"))
      .on_click(() => run("tab.new", { space: s.id }))
      .child(div().text_size(13).child("+"));
  }

  // 窗格的目录每帧只向 Herdr 取一次(render 里清掉,第一次用到时取),分组时不在每个图标上各取一遍。
  paneList() {
    if (!this.panes) this.panes = panes();
    return this.panes;
  }

  // 一个空间的终端图标按工作目录分好的组(见 termgroups.js 的规则),连同换组的时机。
  // 终端 cd 之后目录就变了,每次重绘都照新目录重排的话,图标会在眼前跳。所以一个空间的分组只在
  // 「安静」的时候更新:鼠标不在这个空间的色块上,并且它里面没有正在运行的终端(有命令或 agent
  // 在跑就先不动,等回到提示符或 agent 停下来再换组——cd 生效正好是在命令结束的时候)。
  // 空间里的终端增减不受这个限制,新开的终端要立刻出现。
  termGroups(s) {
    const tabs = new Set((s.tabs ?? []).map((c) => c.id));
    const mine = this.paneList().filter((p) => tabs.has(p.tab) && p.terminal);
    const members = mine.map((p) => p.pane).join(",");
    const dirs = mine.map((p) => p.cwd).join("|");
    const snap = this.groupSnap.get(s.id);
    if (!snap || snap.members !== members) {
      this.groupSnap.set(s.id, { members, dirs, root: groupPanes(mine) });
    } else if (snap.dirs !== dirs) {
      const hovering = this.hoverSpace === s.id || this.pressed !== null; // 正在拖动排序也算
      if (!hovering && !mine.some((p) => this.paneBusy(p).busy)) {
        snap.dirs = dirs;
        snap.root = groupPanes(mine);
      }
    }
    return this.groupSnap.get(s.id).root;
  }

  // ── 分组目录的 git 分支 ───────────────────────────────────────────────────
  // 图标区里每个分组目录现在在哪个分支:读仓库的 .git/HEAD(githead.js),不启动 git 进程。
  // 结果按「机器|目录」记在这张表里,画标题时只查表(渲染时不读文件):
  //   { branch } 在分支上;{ detached } 游离 HEAD;null 查过了、不是仓库(或读不到);没有记录是还没查。
  branchAt(machine, path) {
    return this.git.get(`${machine ?? ""}|${path}`) ?? null;
  }

  // 什么时候读(由 init 里启动的常驻循环调用,每秒看一次;都不在画的时候读。打开后 Herdr 交到 mod 手里的
  // 空间、窗格是空的,所以不在 init 里直接读):
  //   - 图标区里出现一个还没有记录的目录(打开后的第一帧、新开的终端、cd 到新目录之后):groupHead 和
  //     chips 里记一笔,下一秒就补查;窗口看不见时也照查;
  //   - 窗口看得见时每 5 秒把图标区里画出来的目录重读一遍:切了分支、提交之后最多 5 秒更新;
  //   - 窗口看不见时不做定时重读,回来之后的一秒内补上。
  // 一轮里同一个文件只读一次(在子目录里的终端会反复查到同一个仓库),各个目录同时查,每个最多等 4 秒
  // (断连的机器拖不住本机的目录)。有变化才重绘。
  async refreshBranches(cx) {
    // 要查的目录 = 每个空间图标区里画出来的分组(用的是图标区当前的那棵树,见 termGroups)。
    const want = new Map();
    for (const s of spaces()) {
      const walk = (n) => {
        if (n.path !== "/" && n.path !== OTHER) want.set(`${s.machine ?? ""}|${n.path}`, { machine: s.machine, path: n.path });
        for (const c of n.children) walk(c);
      };
      walk(this.termGroups(s));
    }
    this.gitDirty = false;
    // 超时用的定时器必须是 Herdr 自己的(cx.timer.after):mod 运行时里不能调用 clearTimeout。
    const nap = sleepOf((ms, done) => cx.timer.after(ms, done));
    const reader = headReader(readTextFile);
    const found = await Promise.all(
      [...want].map(async ([key, { machine, path }]) => [key, await readIn(reader.branchOf(machine, path), 4000, nap)]),
    );
    const next = new Map(found);
    let changed = false;
    for (const [key, info] of next) {
      if (JSON.stringify(info) !== JSON.stringify(this.git.get(key) ?? null)) changed = true;
    }
    // 图标区里已经没有的目录,记录跟着删。
    for (const key of this.git.keys()) if (!next.has(key)) changed = true;
    this.git = next;
    this.gitAt = Date.now();
    if (changed) cx.notify();
  }

  // 目录和它的分支拼成悬停时看的一行:完整的目录路径 · 分支名(游离 HEAD 写明是提交)。
  dirTip(path, repo) {
    const label = branchLabel(repo);
    return !repo ? path : repo.detached ? `${path} · HEAD ${label}` : `${path} · ${label}`;
  }

  // 分支名那一小块:分叉图标 + 分支名,颜色取主题的强调色和次要文字色,没有底色和线条。
  // 最宽 max(侧栏宽的一部分),放不下时分支名在末尾省略;悬停看 tip。只是标注:点它不做任何事,
  // 也不冒泡到外面(标题行点一下是折叠分组)。
  branchTag(label, tip, t, max) {
    return h_flex()
      .flex_none()
      .max_w(max + 12) // 图标(9)和它与分支名的间距(3)不占 max,分支名仍按 max 省略
      .min_w(0)
      .gap(3)
      .items_center()
      .tooltip(tip)
      .on_click((_e, cx) => cx.stop_propagation())
      .child(svg("mods/hanfang-sidebar/icons/git-branch.svg").size(9).flex_none().text_color(t.accent))
      .child(div().min_w(0).overflow_hidden().whitespace_nowrap().truncate().text_size(10.5).text_color(t.muted).child(label));
  }

  // 分组的标题行:低调的一行小字(没有底色、没有线条),缩进表示层级;点一下折叠/展开。
  // 悬停能看目录的完整路径。收起时把收着的终端个数写在右边。
  // 目录是 git 仓库时,目录名后面跟分叉图标和分支名(见 refreshBranches);折叠时照样显示。
  groupHead(node, depth, s, t, open, hidden) {
    const repo = node.path === OTHER ? null : this.branchAt(s.machine, node.path);
    // 目录标题上的分支名跟随配置:关掉「按目录分组」后没有分组标题,关掉「显示分支」后不画(见 prefs.js)。
    const label = this.hf.groupBranch ? branchLabel(repo) : null;
    // 图标区里出现了一个还没查过的目录:让定时器补查(这里不读文件);不显示分支时不用查。
    if (this.hf.showBranch && node.path !== OTHER && !this.git.has(`${s.machine ?? ""}|${node.path}`)) this.gitDirty = true;
    // 分支名的宽度上限:约占侧栏的 45%,其余留给目录名(目录名按可用宽度中间省略)。
    const branchMax = this.width > 0 ? Math.max(56, Math.min(140, Math.floor(this.width * 0.45))) : 140;
    return h_flex()
      .id(`rail-dir-${dirKey(s.id, node.path).replace(/[^a-zA-Z0-9_-]/g, "_")}`)
      .pl(depth * 10)
      .flex_none()
      .h(16)
      .gap(4)
      .items_center()
      .cursor_pointer()
      .text_color(t.dim)
      .hover((st) => st.text_color(t.muted))
      .tooltip(node.path === OTHER ? "没有报出目录的窗格" : this.hf.showBranch ? this.dirTip(node.path, repo) : node.path)
      .on_click((_e, cx) => {
        cx.stop_propagation();
        this.dirFold = toggleDirFold(this.dirFold, dirKey(s.id, node.path), open);
        setShared(DIR_FOLD_STORE, this.dirFold);
        cx.notify();
      })
      .child(svg(`mods/hanfang-sidebar/icons/chevron-${open ? "down" : "right"}.svg`).size(10).flex_none().text_color(t.dim))
      // 目录名按自然宽度排,放不下时(有分支名时给分支名让位)按可用宽度中间省略。
      .child(div().min_w(0).overflow_hidden().whitespace_nowrap().text_ellipsis_middle().text_size(10.5).child(node.name))
      .when(label, (el) => el.child(this.branchTag(label, this.dirTip(node.path, repo), t, branchMax)))
      .child(div().flex_1().min_w(0).h(1)) // 剩下的宽度留白
      .when(!open && hidden, (el) => el.child(div().flex_none().text_size(10).child(String(hidden))));
  }

  // 一个空间里画出来的每一行(分组的标题或一行图标),按先后排好。
  groupRows(node, depth, s, t, all, out, root) {
    const key = dirKey(s.id, node.path);
    const open = dirOpen(this.dirFold, key, depth);
    const shown = node.panes.filter((p) => this.shown(s, p));
    if (shown.length === 0 && !node.children.some((c) => countPanes(c) > 0 && this.subtreeShown(s, c))) return;
    out.push({ el: this.groupHead(node, depth, s, t, open, open ? 0 : this.countShown(s, node)) });
    if (!open) return;
    // 这个目录自己有终端、下面还有子目录分组时:它自己的图标紧跟在它的标题下面(和别的组一样,
    // 不再多一行字),子目录的分组排在后面、缩进一层。
    if (shown.length) out.push({ el: this.chipRow(shown, s, depth, t, all, root), plus: true });
    for (const c of node.children) this.groupRows(c, depth + 1, s, t, all, out, root);
  }

  shown(s, p) {
    return this.filter.length === 0 || this.termMatches(s, p);
  }

  subtreeShown(s, node) {
    return node.panes.some((p) => this.shown(s, p)) || node.children.some((c) => this.subtreeShown(s, c));
  }

  countShown(s, node) {
    return node.panes.filter((p) => this.shown(s, p)).length + node.children.reduce((n, c) => n + this.countShown(s, c), 0);
  }

  // 一组里的终端图标(一行,放不下自动换行)。同一个标签页里拆出来的几个窗格仍框在一起。
  chipRow(ps, s, depth, t, all, root) {
    const parts = [];
    for (const p of ps) {
      const last = parts[parts.length - 1];
      if (last && last.some((q) => q.tab === p.tab) && last[0].tab === p.tab) last.push(p);
      else parts.push([p]);
    }
    const part = (list, k) => {
      const cells = list.map((p) => this.chip(p, t, all, root));
      if (list.length === 1) return cells[0];
      // 拆出的窗格外框可以在配置页关掉:关掉后只是挨着排,没有底色。
      const frame = this.hf.sb25SplitFrame;
      return h_flex()
        .id(`rail-split-${s.id}-${k}`)
        .flex_none()
        .gap(frame ? 0 : 1)
        .when(frame, (el) => el.p(2).rounded(7).bg(t.chrome))
        .items_center()
        .children(cells);
    };
    return h_flex()
      .relative()
      .flex_wrap()
      .gap(1)
      .pl(depth * 10)
      .flex_none()
      .children(parts.map(part));
  }

  // 终端图标区:标题行下面的一块底色。有多个目录时先按目录分组(见 termGroups),每组一行图标,
  // 最上面一层是小标题;只有一个目录时就是一行图标,不加标题。放不下自动换行(宽度不够时不会溢出)。
  chips(s, t, i) {
    const root = this.termGroups(s);
    const grouped = this.hf.sb18GroupDirs; // 按目录分组(配置页可关)
    const all = [];
    const collect = (n) => {
      for (const p of n.panes) if (this.shown(s, p)) all.push(p);
      for (const c of n.children) collect(c);
    };
    collect(root);
    const filtering = this.filter.length > 0;
    if (all.length === 0) return null; // 筛选时一个终端都没命中:整块不画
    const rows = [];
    // root 一路传到每个图标:悬停清单按图标区同一棵树分段(见 tipHover、openTip)。
    if (!grouped) {
      // 不分组:这个空间的图标按原来的先后排成(可换行的)一排,没有目录标题;悬停清单也不分段,所以不带分组树。
      const tabs = new Set((s.tabs ?? []).map((c) => c.id));
      const flat = this.paneList().filter((p) => tabs.has(p.tab) && p.terminal && this.shown(s, p));
      rows.push({ el: this.chipRow(flat, s, 0, t, all, null), plus: true });
    } else if (root.single) rows.push({ el: this.chipRow(root.children[0].panes, s, 0, t, all, root), plus: true });
    else for (const c of root.children) this.groupRows(c, 0, s, t, all, rows, root);
    // 「+」(新建标签页)始终在最后:跟着最后一行图标;都折叠起来时自己占一行。
    if (!filtering) {
      const last = rows[rows.length - 1];
      if (last && last.plus) last.el.child(this.plusChip(s, t));
      else rows.push({ el: h_flex().relative().flex_none().py(2).child(this.plusChip(s, t)) });
    }
    // 只有一个目录的空间没有分组标题:目录是 git 仓库时,把分叉图标和分支名放在图标行末尾靠右
    // (放不下自动换行),和别的空间的分组标题一样显示分支。
    const singleDir = root.single ? root.children[0] : null;
    const singleKey = singleDir ? `${s.machine ?? ""}|${singleDir.path}` : null;
    const singleRepo = singleDir ? this.branchAt(s.machine, singleDir.path) : null;
    const singleLabel = singleRepo ? branchLabel(singleRepo) : null;
    if (this.hf.showBranch && singleDir && !this.git.has(singleKey)) this.gitDirty = true;
    if (singleLabel) {
      rows[rows.length - 1].el
        .child(div().flex_1().min_w(0).h(1))
        .child(this.branchTag(singleLabel, this.dirTip(singleDir.path, singleRepo), t, Math.max(80, Math.floor(this.width * 0.5))));
    }
    const chips = v_flex()
      .id(`rail-chips-${s.id}`)
      .relative()
      .px(CARD.pad)
      .pt(4)
      .pb(4)
      .flex_none()
      .rounded_bl(this.hf.sb36Radius)
      .rounded_br(this.hf.sb36Radius)
      .bg(this.card.terminal)
      // 记下指针在不在这个空间的色块上(换组的时机要看,见 termGroups)。
      .on_hover((h) => { this.hoverSpace = h ? s.id : null; })
      .on_window_mouse_move((e, cx) => this.dragOver(i, s, e, cx))
      .on_window_mouse_up("left", (_e, cx) => this.dropOn(i, cx))
      .when(grouped && !root.single, (el) => el.gap(1))
      .children(rows.map((r) => r.el));
    // 落点指示线(往下拖):画在这个空间的终端区底部——插到标题行与它自己的终端图标
    // 之间是错的,整个空间(标题行 + 终端)作为一个整体移动。
    if (this.pressed !== null && this.over === i && this.pressed < i) chips.child(dropLine(t, false, this.hf.sb36Radius));
    return chips;
  }

  // 机器分组头(参照 orca 的机器分隔:点机器头折叠整组):一条有自己底色的圆角行(配色见
  // railcolors.js),和它下面的空间、终端区在底色上分得开,机器之间不画线。栏的其余部分照旧:
  // chevron 折叠整机(shared 持久,见 machinecard.js)、monitor/server 图标、semibold 前景色名称、
  // 右端 6px 连接圆点(绿=连通/灰=断)。
  // 断连(layout="unavailable")时灰显 + 「重连」小按钮;机器注册了就永远显示,
  // 不因断连从侧栏消失(现实逻辑:断连≠不存在)。
  machineHeader(m, t, isLocal, isFirst, layout = "ready", count = 0) {
    const dead = !isLocal && layout === "unavailable";
    const st = dead ? RECONN[m] : null;
    const key = isLocal ? "__local__" : m;
    const folded = this.foldedMachines.has(key);
    // 备注每次渲染现读:弹层里改完,关掉就是新的。
    const lines = noteLines(notesOf(loadNotes({ shared, setShared }), key));
    const notesUi = { has: lines.length > 0, lines: lines };
    const bar = h_flex()
      .id(`rail-machine-${isLocal ? "local" : m}`)
      .h(26)
      .mx(8)
      // 和下面第一个空间的色块之间留一点空隙。
      .mb(CARD.join)
      .pl(4)
      .pr(6)
      .flex_none()
      .gap(6)
      .items_center()
      .rounded(CARD.radius)
      // 机器行是一块底色(比空间的标题行再亮/暗一档),悬停时再亮/暗一点;没有线条。
      .bg(this.card.machine)
      .cursor_pointer()
      .hover((st) => st.bg(this.card.machineHover))
      .when(this.pressed === null, (el) => el.tooltip(dead ? (st?.error ? `${m} 无法连接:${st.error}` : `${m} 无法连接`) : folded ? "展开分组" : "折叠分组"))
      .on_mouse_down("right", (_e, cx) => {
        // 右键:这张机器的卡片(连接状态、标签、备注 + 折叠/编辑/重连等操作)。
        cx.stop_propagation();
        openMachineCard(key, m, { dead });
      })
      .on_click((_e, cx) => {
        this.foldedMachines = toggleFolded(this.foldedMachines, key);
        saveFolded({ shared, setShared }, this.foldedMachines);
        cx.notify();
      })
      .child(svg(`mods/hanfang-sidebar/icons/chevron-${folded ? "right" : "down"}.svg`).size(12).flex_none().text_color(t.dim))
      .child(
        svg(isLocal ? "mods/hanfang-sidebar/icons/monitor.svg" : "mods/hanfang-sidebar/icons/server.svg")
          .size(13)
          .flex_none()
          .text_color(dead ? t.dim : t.muted),
      )
      .child(
        div()
          .flex_1()
          .min_w(0)
          .truncate()
          .font_semibold()
          .text_size(12)
          .text_color(dead ? t.dim : t.foreground)
          .child(isLocal ? "本机" : m),
      )
      // 机器只显示自己打的用户标签:自动标签和行名重复、继承的更会层层堆叠,都不画。
      .when(this.ownTags("machine", key).length > 0, (el) => el.child(this.tagRow(this.ownTags("machine", key), t, "machine")))
      // 便签图标一直显示 / 只在有备注时显示 / 不显示(配置页)。
      .when(
        this.hf.sb6NoteIcon !== "never" && (this.hf.sb6NoteIcon !== "has" || lines.length > 0),
        (el) => el.child(NotesButton(key, t, notesUi)),
      )
      .when(dead, (el) =>
        el.child(
          div()
            .id(`rail-reconnect-${m}`)
            .flex_none()
            .px(5)
            .rounded(4)
            .text_size(10.5)
            .text_color(t.muted)
            .cursor_pointer()
            .hover((s) => s.bg(t.hover).text_color(t.foreground))
            .on_click((_e, cx) => { cx.stop_propagation(); this.reconnect(m, cx); })
            .child(st?.busy ? "重连中…" : "重连"),
        ))
      .when(!dead, (el) =>
        el.child(
          // 机器右侧的「+」:在该机器上新建 space(断连机器不显示,那里给的是「重连」)。
          div()
            .id(`rail-machine-new-${isLocal ? "local" : m}`)
            .flex_none()
            .px(3)
            .rounded(4)
            .cursor_pointer()
            .text_color(t.dim)
            .hover((st) => st.bg(t.hover).text_color(t.foreground))
            .when(this.pressed === null, (el2) => el2.tooltip(`${isLocal ? "本机" : m} 上新建 space`))
            .on_click((_e, cx) => { cx.stop_propagation(); run("space.new", { machine: isLocal ? "" : m }); })
            .child("+"),
        ),
      )
      .when(folded, (el) => el.child(div().flex_none().text_size(10.5).text_color(t.dim).child(String(count))))
      .child(
        div()
          .size(6)
          .mx(1)
          .rounded(3)
          .flex_none()
          .bg(dead ? t.dim : t.ansi2)
          .when(this.pressed === null, (el) => el.tooltip(dead ? (st?.busy ? "重连中" : "未连接") : "已连接")),
      );
    // 机器之间不画线,靠一段空隙和机器行的底色分开;首台之前不留空隙。
    return v_flex()
      .id(`rail-machine-section-${isLocal ? "local" : m}`)
      .flex_none()
      .mt(isFirst ? 2 : 9)
      .child(bar);
  }

  // 立即重连:非破坏性,只触发 hc machine login;成功后 machines()/spaces() 自动重渲染回正常态。
  reconnect(name, cx) {
    cx.spawn(async () => {
      await reconnect(RECONN, name, { hc });
      cx.notify();
    });
  }

  // ── 整体 ────────────────────────────────────────────────────────────────

  newSpaceButton(t) {
    return h_flex()
      .id("rail-space-new")
      .flex_none()
      .px(5)
      .rounded(5)
      .cursor_pointer()
      .text_color(t.dim)
      .hover((st) => st.bg(t.hover).text_color(t.foreground))
      .when(this.pressed === null, (el) => el.tooltip("新建空间"))
      .on_click(() => run("space.new"))
      .child(div().text_size(14).child("+"));
  }

  // 分组:机器段(见 machineHeader)+ 该机空间;每个空间是一张卡片(标题行 + 终端图标),
  // 卡片之间留空隙,不画线。
  grouped(sp, t) {
    // 机器注册表(machines() 恒含已注册机器,断连的 layout="unavailable"):
    // 断连时 space.machine 会被读成 null,只按 space 分组会让机器整组消失——
    // 所以分组 = space 的 machine ∪ 注册表,断连机器仍显示(灰态,见 machineHeader)。
    const mstate = new Map(machines().filter((x) => x.name).map((x) => [x.name, x.layout]));
    const filtering = this.filter.length > 0;
    const out = [];
    let seen = "__none__"; // 哨兵:还没遇到过任何机器
    let first = true;
    const shown = new Set();
    // 每台机器的空间数(机器折叠时在头右侧显示)。
    const counts = new Map();
    // 筛选时:这台机器下有没有命中的空间。没有就整组(连头)不画。
    const hitMachines = new Set();
    for (const s of sp) {
      const k = s.machine ?? "__local__";
      counts.set(k, (counts.get(k) ?? 0) + 1);
      if (filtering && this.spaceMatches(s)) hitMachines.add(k);
    }
    for (let i = 0; i < sp.length; i++) {
      const s = sp[i];
      const m = s.machine ?? null; // null=本机
      const key = m ?? "__local__";
      // 筛选:这台机器一个命中的空间都没有 → 头和空间都不画。
      if (filtering && !hitMachines.has(key)) continue;
      if (m !== seen) {
        out.push(this.machineHeader(m, t, m === null, first, m === null ? "ready" : (mstate.get(m) ?? "ready"), counts.get(key) ?? 0));
        if (m) shown.add(m);
        seen = m;
        first = false;
      }
      if (this.foldedMachines.has(key)) continue; // 折叠:跳过该机空间
      if (filtering && !this.spaceMatches(s)) continue; // 筛选:不匹配的空间整行跳过
      // chips() 在筛选且一个终端都没命中时返回 null,卡片里就不画终端图标那一段。
      const chips = this.chips(s, t, i); // 筛选且一个终端都没命中时是 null
      out.push(this.spaceCard(s, t, i, this.spaceRow(s, t, i, !!chips), chips));
    }
    // 注册了但当前没有 space 挂靠的机器:尾部补分组头。
    // 断连的(unavailable)显示「无法连接」;已连接但还没开 space 的(新加机器)也要能看见、能点开。
    // 筛选时只补「命中的机器」(按它的用户标签算),没命中的一律不画。
    for (const [name, layout] of mstate) {
      if (shown.has(name)) continue;
      if (filtering && !matches(this.tagsOf("machine", name), this.filter)) continue;
      out.push(this.machineHeader(name, t, false, false, layout ?? "ready"));
    }
    return out;
  }

  render() {
    const t = theme();
    // 弹层里改了筛选要立刻反映:每次渲染从 shared 读一次。
    const live = loadFilter({ shared, setShared });
    if (JSON.stringify(live) !== JSON.stringify(this.filter)) this.filter = live;
    // 终端标签表每次重绘重新取(只在有普通 shell 终端需要时才取,见 cmdLabels())。
    this.labels = null;
    // 折叠状态同理:机器卡片的「折叠分组」改的是同一份存储,这里每次渲染跟着读。
    this.foldedMachines = loadFolded({ shared, setShared });
    // 轨道色块(机器行、标题行、终端区、悬停、选中)的配色每次渲染算一次,各处共用。
    this.card = this.cardStyle(t);
    // 汉坊配置(每次渲染现读,见文件头):下面各个开关都看 this.hf。
    this.hf = effective(loadPrefs({ shared, setShared }));
    // 窗格目录每帧只取一次(见 paneList);分组折叠状态每次渲染现读,重开后和机器折叠一样保持。
    this.panes = null;
    this.dirFold = loadDirFold({ shared, setShared });
    return v_flex()
      .id("spaces-rail-root")
      .size_full()
      .min_h(0)
      .bg(t.chrome)
      .text_size(13)
      // 标签筛选:一条 24px 的工具条,左筛选按钮、中已选 chip、右清空。
      // 平时只占一个按钮的位置,有筛选时展开成条。
      // 标签筛选工具条可以在配置页隐藏;筛选还在进行时临时画着(已选的标签和「清空」在里面)。
      // 隐藏时上面多留一点空隙,机器行不贴着侧栏顶。
      .when(tagBarShown(this.hf, this.filter), (el) => el.child(this.tagToolBar(t)))
      .child(
        v_flex()
          .id("rail-body")
          .flex_1()
          .min_h(0)
          .pt(tagBarShown(this.hf, this.filter) ? 4 : 10)
          .pb(10)
          .overflow_y_scrollbar()
          // 滚动条只在滚动时出现,停下后自动淡出(原来是「一直显示」)。
          .mode("scrolling")
          // 记下主体宽度:行里的标签按它算能放下几个。宽度变了(拖动侧栏)就重画。
          .on_size_change((size, cx) => {
            if (size.width > 0 && size.width !== this.width) {
              this.width = size.width;
              cx.notify();
            }
          })
          .children(this.grouped(spaces(), t)),
      );
  }
}
