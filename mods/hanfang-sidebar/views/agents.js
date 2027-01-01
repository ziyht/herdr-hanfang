// Adapted from Herdr's shipped agents mod, with grouping by main space and by
// name prefix. Agents in grouped or priority views; parents take their most urgent sub-agent's place.
// A viewed done agent stays in Done until left.

import { div, image, svg } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import {
  agents,
  terminals,
  panes,
  focused,
  spaces,
  run,
  theme,
  shared,
  setShared,
  setAgentOrder,
  window,
  layout,
  machines,
} from "herdr";

// ── Hermes 会话桥(与轨道同源:~/.hermes/herdr-status/term/<terminal>.json)──
// 落盘文件由轨道(views/rail.js)每 1s 按终端名读好,发布在 shared("hanfang.term");
// 这里按 agent 所在窗格的终端查同一份,不再自己扫表、不再按 cwd 匹配。
// 窗口不再写死:轨道每 5 秒从 Hermes 页脚学到"模型 → 窗口"写进
// localStorage("rail.context.windows"),这里与它共用。

function isHermesAgent(a) {
  return a.app === "hermes" || a.program?.key === "hermes";
}

// hermes 状态词 → Herdr 状态槽(error 归入 idle,不虚报 blocked)。
const HERMES_STATE = { working: "working", done: "done", idle: "idle", error: "idle", blocked: "blocked" };
import { findNode } from "./find-node.js";
import { TEXT, Icon, IconButton, GroupHeader, Menu, MenuLabel, MenuOption } from "./ui.js";
import { effectiveTags, loadTags, loadFilter, matches } from "../tags.js";
import { TagRow } from "./tag-ui.js";
import { tabLabel, leadPane, usableTitle, cleanTitle } from "../title.js";
// 汉坊配置(不 import herdr 的小模块):Agents 分组的折叠状态存在共享状态里,重启后记得。
import { loadPrefs, loadAgentsFold, saveAgentsFold } from "../prefs.js";

// The sidebar's rail goes by its width, not a flag: dragging its edge narrows it too.
const narrow = () => (findNode(layout(), "sidebar")?.size?.px ?? Infinity) < 160;

// To the rail (on macOS wide enough for the traffic lights), or back to the width it had.
function toggleSidebar() {
  const width = findNode(layout(), "sidebar")?.size?.px;
  if (!narrow()) setShared("sidebar.width", width);
  // Mods edited before the rail went by width still read the flag.
  setShared("sidebar.collapsed", !narrow());
  run("layout.resize", {
    id: "sidebar",
    px: narrow() ? (shared("sidebar.width") ?? 268) : window()?.platform === "macos" ? 76 : 44,
  });
}

// 一行叫什么:和标签栏同一套规则(title.js)。Herdr 给没起名的标签的名字就是序号,
// 所以没起名时改用里面 agent 的会话标题,拿不到可用的才显示序号。
const title = tabLabel;

const RANK = { blocked: 4, done: 3, working: 2, idle: 1 };
// A sub-agent without a pane isn't in agents(): its raw word, error counting as
// blocked. It's never done: it reports to its parent, and the parent's done is the news.
const kidStatus = (k, listed) => {
  const s = listed.get(k.address) ?? k.status;
  return s === "error" ? "blocked" : s === "done" ? "idle" : s;
};
const SORTS = [
  { id: "priority", label: "优先级", icon: "clock" },
  { id: "grouped", label: "按空间分组", icon: "layers" },
  { id: "parent", label: "按主空间分组", icon: "git-branch" },
  { id: "prefix", label: "按前缀分组", icon: "tag" },
];
const sortOf = () => SORTS.find((s) => s.id === shared("agents.sort")) ?? SORTS[0];
const SECTION = { 4: "需要你", 3: "已完成", 2: "进行中", 1: "空闲" };
const SECTION_STATUS = { 4: "blocked", 3: "done", 2: "working" };

// PR-12, INS-4 and PLAT-work, also after a folder such as feature/INS-4: capitals
// need nothing more, while lower case needs a number so herdr-mods is no prefix.
const PREFIX = /(?:^|\/)(?:([A-Z][A-Z0-9]*)-\S|([A-Za-z][A-Za-z0-9]*)-\d)/;
export function namePrefix(...names) {
  for (const name of names) {
    const match = PREFIX.exec(name ?? "");
    if (match) return (match[1] ?? match[2]).toUpperCase();
  }
  return null;
}

// How `sort` gathers agents: a group's key and heading. Null keeps priority's sections.
function grouping(sort, tabName) {
  if (sort === "grouped") return (a) => ({ id: `sp-${a.space}`, label: a.space_name || "" });
  if (sort === "parent") {
    const parents = shared("better-sidebar.space-parents") ?? {};
    return (a) => {
      const parent = parents[a.space];
      return parent
        ? { id: `repo-${parent.key}`, label: parent.label }
        : { id: `sp-${a.space}`, label: a.space_name || "" };
    };
  }
  if (sort === "prefix")
    return (a) => {
      const prefix = namePrefix(a.space_name, tabName(a));
      return prefix
        ? { id: `prefix-${prefix}`, label: `${prefix}-` }
        : { id: "prefix-none", label: "无前缀" };
    };
  return null;
}

function duration(ms) {
  const m = Math.floor(ms / 60000);
  if (m < 1) return "<1m";
  if (m < 60) return `${m}m`;
  const h = Math.floor(m / 60);
  return h < 24 ? `${h}h` : `${Math.floor(h / 24)}d`;
}

// The agent's icon from the app's program table: a one-color glyph or a picture.
function icon(p, size, color) {
  if (!p?.icon) return null;
  return p.tint
    ? svg(p.icon).size(size).flex_none().text_color(color)
    : image(p.icon).w(size).h(size).flex_none();
}

// What a row calls an agent: its tab's title, or failing that its own.
function agentLabel() {
  const tabs = spaces().flatMap((s) => s.tabs);
  const sessionTitle = loadPrefs({ shared, setShared }).tb2SessionTitle;
  return (a) => {
    const tab = tabs.find((candidate) => candidate.id === a.tab);
    // 找不到所在标签时(比如别的机器上的 agent),直接看 agent 自己报的终端标题。
    return tab
      ? title(tab, panes(), sessionTitle)
      : sessionTitle && usableTitle(a.title, a.program, [a.pane && panes().find((p) => p.pane === a.pane)?.terminal])
        ? cleanTitle(a.title)
        : a.program?.name || "";
  };
}

// Same group next to each other, so the list reads, and next-agent keys move, in order.
function gatherGroups(list, groupOf, sortId) {
  const gathered = new Map();
  for (const a of list) {
    const { id } = groupOf(a);
    gathered.set(id, [...(gathered.get(id) ?? []), a]);
  }
  const ids = [...gathered.keys()];
  if (sortId === "prefix")
    ids.sort((x, y) => (x === "prefix-none") - (y === "prefix-none") || x.localeCompare(y));
  return ids.flatMap((id) => gathered.get(id));
}

export class Agents {
  init(_props, cx) {
    this.sortOpen = false;
    this.sortFocus = cx.focus_handle();
    // 哪些分组收起,存在共享状态里(和机器折叠同一种存储):重启后照旧。
    this.folded = loadAgentsFold({ shared, setShared });
    // Each agent's last state and when it changed (ms), kept across restarts.
    this.changed = JSON.parse(localStorage.getItem("changed") ?? "{}");
    this.pins = JSON.parse(localStorage.getItem("pins") ?? "[]");
    cx.timer.every(30000, (cx) => cx.notify());
  }

  // Stamps agents whose state changed. Done and idle count as one: looking at a
  // finished agent turns done into idle, and looking isn't the agent doing anything.
  track(list, now) {
    let dirty = false;
    for (const a of list) {
      const s = a.status === "done" ? "idle" : a.status;
      if (this.changed[a.address]?.s === s) continue;
      this.changed[a.address] = { s, at: now };
      dirty = true;
    }
    if (!dirty) return;
    // Gone and old: the list alone is empty right after a start.
    const listed = new Set(list.map((a) => a.address));
    for (const [k, c] of Object.entries(this.changed))
      if (!listed.has(k) && now - c.at > 30 * 86400000) delete this.changed[k];
    localStorage.setItem("changed", JSON.stringify(this.changed));
  }

  setPins(pins) {
    this.pins = pins;
    localStorage.setItem("pins", JSON.stringify(pins));
  }

  // Drops pins of agents that ended. Only for machines the list has heard from:
  // right after a start, or while a machine connects, its agents aren't listed yet.
  prunePins(all) {
    const machine = (addr) => (addr.includes("/") ? addr.split("/")[0] : "");
    const heard = new Set(all.map((k) => machine(k.address)));
    const live = new Set(all.filter((k) => k.state === "live").map((k) => k.address));
    const kept = this.pins.filter((p) => !heard.has(machine(p)) || live.has(p));
    if (kept.length !== this.pins.length) this.setPins(kept);
  }

  since(a) {
    return this.changed[a.address]?.at ?? 0;
  }

  // Looking at a done agent makes it idle; it stays with Done until you leave
  // it rather than drop away under you. Any other change moves it at once.
  hold(list) {
    const cur = list.find((a) => a.focused);
    const same = cur && cur.address === this.held?.address;
    // Arriving, or any change but done turning idle, sets what it was.
    if (!same || cur.status !== "idle")
      this.held = cur ? { address: cur.address, rank: RANK[cur.status] ?? 0 } : null;
  }

  rank(a) {
    const sawDone =
      a.address === this.held?.address && this.held.rank === RANK.done && a.status === "idle";
    return sawDone ? RANK.done : (RANK[a.status] ?? 0);
  }

  // Sort menu for the lists view's tab bar.
  sortMenu() {
    return this.renderSortMenu(sortOf());
  }

  sortOptions() {
    const on = sortOf().id;
    return SORTS.map((s) =>
      MenuOption({
        id: `sort-${s.id}`,
        icon: s.icon,
        label: s.label,
        selected: s.id === on,
        onClick: (cx) => {
          setShared("agents.sort", s.id);
          this.sortOpen = false;
          cx.notify();
        },
      }),
    );
  }

  renderSortMenu(sort) {
    return Menu({
      id: "ag-sort-menu",
      open: this.sortOpen,
      focus: this.sortFocus,
      onOpenChange: (open, cx) => {
        this.sortOpen = open;
        cx.notify();
      },
      trigger: IconButton({
        id: "ag-sort",
        icon: sort.icon,
        label: `Agent 排序：${sort.label}`,
        iconSize: 14,
        muted: true,
      }),
      children: [MenuLabel("Agent 排序"), ...this.sortOptions()],
    });
  }

  peek(addr) {
    run("terminal.peek", { terminal: addr });
  }

  // Live sub-agents of `addr`, depth first, each with the tree lines in front of it.
  tree(all, addr, lead = []) {
    const kids = all.filter((k) => k.parent === addr && k.state === "live");
    return kids.flatMap((k, i) => {
      const last = i === kids.length - 1;
      return [
        { t: k, lines: [...lead, last ? "└" : "├"] },
        ...this.tree(all, k.address, [...lead, last ? "" : "│"]),
      ];
    });
  }

  subRow(t, s, shown, compact) {
    const k = s.t;
    const st = kidStatus(k, this.listed);
    const kst = st === "working" ? t.ansi3 : (t[st] ?? t.muted);
    const pic = icon(k.program, 14, kst);
    const on = k.address === shown;
    return h_flex()
      .id(`sub-${k.address}`)
      .pl(39)
      .pr(8)
      .rounded(8)
      .h(26)
      .flex_none()
      .gap(0)
      .items_center()
      .text_size(12.5)
      .when(on, (el) => el.bg(t.raised))
      .hover((s) => s.bg(t.hover))
      .on_click(() => this.peek(k.address))
      .children(
        s.lines.map((l) =>
          div()
            .self_start()
            .mt(-4)
            .w(9)
            .h(17)
            .mr(4)
            .flex_none()
            .when(Boolean(l), (el) => el.border_l(1.5).border_color(t.input))
            .when(l === "└" || l === "├", (el) => el.border_b(1.5).rounded_bl(6)),
        ),
      )
      .when(Boolean(pic), (el) => el.child(div().mr(8).child(pic)))
      .child(
        div()
          .flex_1()
          .truncate()
          .text_color(on ? t.foreground : t.muted)
          .child(k.name || k.template || k.program?.name || k.address),
      )
      .child(this.status(t, { status: st }, compact));
  }

  // compact: a ! for blocked where a header already says "需要你".
  status(t, a, compact = false) {
    const color = t[a.status] ?? t.dim;
    if (a.status === "working")
      return Icon("spinner").size(12).mx(1).flex_none().text_color(t.working).spin(900);
    if (a.status === "blocked" && compact)
      return div()
        .size(14)
        .flex_none()
        .rounded(4)
        .bg(t.blocked + "26")
        .text_size(TEXT.avatar)
        .font_bold()
        .text_color(t.blocked)
        .flex()
        .items_center()
        .justify_center()
        .child("!");
    if (a.status === "blocked")
      return div()
        .flex_none()
        .px(6)
        .h(18)
        .rounded(5)
        .bg(t.blocked + "26")
        .text_size(TEXT.avatar)
        .font_semibold()
        .text_color(t.blocked)
        .flex()
        .items_center()
        .child("需要你");
    // Idle: a ring; done: a dot.
    if (a.status === "idle")
      return div()
        .size(7)
        .mx(3)
        .flex_none()
        .rounded(4)
        .border(1.5)
        .border_color(t.idle ?? t.dim);
    return div()
      .size(7)
      .mx(3)
      .flex_none()
      .rounded(4)
      .bg(a.status === "done" ? color : t.dim + "00");
  }

  // opts, from the lists view: `view` already read, `heading: false` under its tabs.
  render(opts = {}) {
    const t = theme();
    const view = opts.view ?? this.readView();
    setAgentOrder(view.list.map((a) => a.address));
    const rows = view.collapsed
      ? view.list.flatMap((a, i) => this.agentWithSubs(a, i, view, t))
      : view.groups.flatMap((group, index) => this.groupRows(group, index, view, t));

    return v_flex()
      .size_full()
      .min_h(0)
      .bg(opts.background ?? t.chrome)
      // Under the lists view's tabs, the tab bar's space divides it instead;
      // composed under hanfang-sidebar's draggable divider, that divider is the line.
      .when(opts.heading !== false && opts.topBorder !== false, (el) => el.border_t(1).border_color(t.border))
      .text_size(TEXT.body)
      .when(!view.collapsed && opts.heading !== false, (el) => el.child(this.heading(view.sort, t)))
      .when(view.list.length === 0 && !view.collapsed, (el) => el.child(this.emptyMessage(t)))
      .child(
        v_flex()
          .id("ag-list")
          .flex_1()
          .min_h(0)
          .px(view.collapsed ? 0 : 8)
          .overflow_y_scrollbar()
          // 滚动条只在滚动时出现,停下后自动淡出(原来是「一直显示」)。
          .mode("scrolling")
          .children(rows),
      )
      .when(view.collapsed, (el) => el.child(this.expandRow(t)));
  }

  // ── What to show ──────────────────────────────────────────────────────────

  // 轨道轮询落盘后发布的那份按终端索引的记录(terminal -> {state, context_tokens, …})。
  termRecs() {
    return shared("hanfang.term") ?? {};
  }

  // 该 agent 对应的 hermes 记录:按它所在窗格的终端名在同一份 map 里直查。
  hermesRecOf(a) {
    const pane = panes().find((p) => p.pane === a.pane);
    if (!pane?.terminal) return null;
    return this.termRecs()[pane.terminal] ?? null;
  }

  hermesStatusOf(a) {
    return (this.hermesRecOf(a) && HERMES_STATE[this.hermesRecOf(a).state]) || null;
  }

  // hermes 的 token 占比:优先用空间轨道从 Hermes 页脚读到的数(和终端里显示的一致),
  // 没有则用 term 记录里的 context_tokens ÷ 页脚学到的窗口(没有 1M)。
  hermesPctOf(a) {
    const ctx = shared("hanfang.context") ?? {};
    const there = ctx[a.address];
    if (there && typeof there.pct === "number") return there.pct;
    const rec = this.hermesRecOf(a);
    if (!rec || typeof rec.context_tokens !== "number") return undefined;
    let windows = {};
    try { windows = JSON.parse(localStorage.getItem("rail.context.windows") ?? "{}"); } catch { /* 忽略坏值 */ }
    const limit = windows[rec.model ?? ""] ?? 1000000;
    return Math.min(100, Math.round((rec.context_tokens / limit) * 1000) / 10);
  }

  // Everything one render needs: the agents in order, in their groups.
  readView() {
    const sort = sortOf();
    const all = terminals();
    const now = Date.now();
    // 没起名的标签显示会话标题还是序号(配置页,和标签栏同一个开关)。
    const sessionTitle = loadPrefs({ shared, setShared }).tb2SessionTitle;
    // hermes:面板 OSC 恒 idle(launcher 只报一次),用会话记录覆盖状态,
    // 与 spaces-rail-zh 的闪烁判定一致。
    // 标签筛选:与轨道共用 shared("hanfang.tags.filter")。
    const io = { shared, setShared };
    const filter = loadFilter(io);
    const store = loadTags(io);
    const tagCtx = { spaces: spaces(), machines: machines(), panes: panes() };
    const unorderedAll = agents().map((a) => {
      if (!isHermesAgent(a)) return a;
      const st = this.hermesStatusOf(a);
      return st ? { ...a, status: st === "done" && a.focused ? "idle" : st } : a;
    });
    const unordered = filter.length
      ? unorderedAll.filter((a) => {
          // agent 的终端地址就是标签 key(space 继承已经算进有效标签)
          const tags = effectiveTags(store, "term", a.address, tagCtx);
          return matches(tags, filter);
        })
      : unorderedAll;
    this.listed = new Map(unordered.map((a) => [a.address, a.status]));
    this.track(unordered, now);
    this.hold(unordered);
    this.prunePins(all);

    const byPriority = sort.id === "priority";
    const urgency = this.urgencies(unordered, all);
    const ordered = byPriority ? this.byUrgency(unordered, urgency) : unordered;
    const pinned = this.pins.map((p) => ordered.find((a) => a.address === p)).filter(Boolean);
    const unpinned = ordered.filter((a) => !this.pins.includes(a.address));

    const label = agentLabel();
    const groupOf = grouping(sort.id, label);
    const rest = groupOf ? gatherGroups(unpinned, groupOf, sort.id) : unpinned;
    const list = [...pinned, ...rest];
    return {
      sort,
      count: unordered.length,
      all,
      now,
      byPriority,
      collapsed: narrow(),
      shown: focused()?.agent,
      list,
      label,
      groups: this.makeGroups(pinned, rest, groupOf, byPriority, urgency),
    };
  }

  // An agent's urgency is its own or its most urgent sub-agent's.
  urgencies(list, all) {
    const kids = (a) =>
      this.tree(all, a.address).map((s) => RANK[kidStatus(s.t, this.listed)] ?? 0);
    return new Map(list.map((a) => [a.address, Math.max(this.rank(a), ...kids(a))]));
  }

  byUrgency(list, urgency) {
    const rankOf = (a) => urgency.get(a.address);
    return [...list].sort(
      (x, y) => rankOf(y) - rankOf(x) || this.since(y) - this.since(x) || y.seq - x.seq,
    );
  }

  // Groups in list order: spaces (grouped) or priority sections. Agents of a
  // space are next to each other in agents(), so neighbours make a group.
  makeGroups(pinned, rest, groupOf, byPriority, urgency) {
    const groups = pinned.length
      ? [{ id: "pinned", label: "已置顶", status: null, members: pinned }]
      : [];
    for (const a of rest) {
      const rank = urgency.get(a.address) || RANK.idle;
      const group = groupOf ? groupOf(a) : { id: `sec-${rank}`, label: SECTION[rank] };
      if (groups.at(-1)?.id === group.id) groups.at(-1).members.push(a);
      else
        groups.push({ ...group, status: byPriority ? SECTION_STATUS[rank] : null, members: [a] });
    }
    return groups;
  }

  toggleFold(id, cx) {
    if (!this.folded.delete(id)) this.folded.add(id);
    saveAgentsFold({ shared, setShared }, this.folded);
    cx.notify();
  }

  // ── Drawing ───────────────────────────────────────────────────────────────

  heading(sort, t) {
    return h_flex()
      .px(16)
      .h(30)
      .pt(4)
      .pb(2)
      .flex_none()
      .items_center()
      .justify_between()
      .child(div().text_size(TEXT.label).font_medium().text_color(t.dim).child("Agents"))
      .child(this.renderSortMenu(sort));
  }

  emptyMessage(t) {
    return div()
      .px(12)
      .text_size(TEXT.small)
      .text_color(t.dim)
      .child(
        "还没有 agent 状态。agent 上报状态后会显示在这里。旧版本和 tmux 内的 agent 可能不会。",
      );
  }

  // Under the compact rail, the way back to the full sidebar.
  expandRow(t) {
    return h_flex()
      .h(28)
      .items_center()
      .justify_center()
      .child(
        div()
          .id("collapse")
          .text_size(TEXT.body)
          .text_color(t.dim)
          .hover((s) => s.text_color(t.foreground))
          .on_click(toggleSidebar)
          .child("»"),
      );
  }

  groupRows(group, index, view, t) {
    const members = this.folded.has(group.id)
      ? []
      : group.members.flatMap((a, i) => this.agentWithSubs(a, i, view, t));
    return [this.groupHeader(group, index, view, t), ...members];
  }

  // Folded, a group's header also says its most urgent state.
  groupHeader(group, index, view, t) {
    const folded = this.folded.has(group.id);
    const top = group.members.reduce(
      (most, a) => ((RANK[a.status] ?? 0) > (RANK[most] ?? 0) ? a.status : most),
      null,
    );
    const showTop = folded && !view.byPriority && top && top !== "idle";
    return GroupHeader({
      id: group.id,
      label: group.label,
      count: group.members.length,
      labelColor: t[group.status],
      folded,
      divided: index > 0,
      action: showTop ? this.status(t, { status: top }, true) : null,
      onClick: (cx) => this.toggleFold(group.id, cx),
    });
  }

  agentWithSubs(a, i, view, t) {
    if (view.collapsed) return [this.railRow(a, i, t)];
    const subs = this.tree(view.all, a.address);
    const row = this.agentRow(a, subs, view, t);
    if (this.folded.has(a.address)) return [row];
    return [row, ...subs.map((s) => this.subRow(t, s, view.shown, view.byPriority))];
  }

  railRow(a, i, t) {
    return h_flex()
      .id(`ag-${a.address}`)
      .h(26)
      .px(8)
      .flex_none()
      .items_center()
      .gap(4)
      .hover((s) => s.bg(t.hover))
      .on_click(() => run("pane.focus", { pane: a.pane }))
      .child(
        div()
          .flex_1()
          .min_w(0)
          .whitespace_nowrap()
          .text_right()
          .text_color(t.muted)
          .child(String(i + 1)),
      )
      .child(
        h_flex()
          .w(14)
          .flex_none()
          .items_center()
          .justify_center()
          .child(this.status(t, a, true)),
      );
  }

  agentRow(a, subs, view, t) {
    // 图标着色与 spaces-rail-zh 一致:working 黄色慢闪,其余主题状态色。
    const st = a.status === "working" ? t.ansi3 : (t[a.status] ?? t.muted);
    // 图标 13px(与轨道 chip 一致);进度条垫在图标下方,不压字形。
    let pic = icon(a.program, 13, st);
    if (pic && a.status === "working") pic = pic.loop("opacity", { from: 1, to: 0.35, period: 1600 });
    // hermes 的 token 占比进度条(与轨道同款:1px,绿/黄/红)。
    const hpct = isHermesAgent(a) ? this.hermesPctOf(a) : undefined;
    if (pic && hpct !== undefined) {
      pic = h_flex()
        .relative()
        .flex_none()
        .h(17)
        .items_center()
        .child(pic)
        .child(div().absolute().left(0).right(0).bottom(0).h(1).bg(t.border))
        .when(hpct > 0, (e) =>
          e.child(
            div()
              .absolute()
              .left(0)
              .bottom(0)
              .h(1)
              .w(Math.max(1, Math.round((13 * hpct) / 100)))
              .bg(hpct >= 80 ? t.ansi1 : hpct >= 50 ? t.ansi3 : t.ansi2),
          ),
        );
    }
    const hovered = this.hovered === a.address;
    const when = this.since(a);
    // An agent on another machine (`vps/t7`) says which.
    const machine = a.address.includes("/") ? a.address.split("/")[0] : null;
    // 标签:只画这个终端自己打的(自动/继承的都太吵);最多 1 个。
    const tags = (loadTags({ shared, setShared })?.term?.[a.address] ?? []).map((value) => ({ value, label: value, kind: "user" }));
    return h_flex()
      .id(`ag-${a.address}`)
      .px(8)
      .h(30)
      .flex_none()
      .rounded(8)
      .items_center()
      .gap(9)
      .when(a.focused, (el) => el.bg(t.selected))
      .cursor_pointer()
      .hover((s) => s.bg(t.hover))
      .on_hover((on, cx) => {
        if (on) this.hovered = a.address;
        else if (hovered) this.hovered = null;
        cx.notify();
      })
      .on_click(() => run("pane.focus", { pane: a.pane }))
      .when(Boolean(pic), (el) => el.child(this.agentIcon(a, pic, subs)))
      .child(this.agentName(a, view, t))
      .when(Boolean(machine), (el) =>
        el.child(div().text_size(TEXT.badge).text_color(t.dim).child(machine)),
      )
      .when(subs.length > 0, (el) => el.child(this.foldButton(a, subs, t)))
      .when(hovered, (el) => el.child(this.pinButton(a, t)))
      .when(!hovered && Boolean(when), (el) =>
        el.child(
          div()
            .flex_none()
            .text_size(TEXT.caption)
            .text_color(t.dim)
            .child(duration(view.now - when)),
        ),
      )
      .when(tags.length > 0, (el) => el.child(TagRow(tags, t, { max: 1 })))
      .child(this.status(t, a, view.byPriority && !this.pins.includes(a.address)));
  }

  // A tab with no agent, under its space in the lists view: its program and its name.
  tabRow(w, tab, lit, t) {
    const l = leadPane(tab);
    // The tab's title, as Herdr's tab bar shows it.
    const name = tab.name;
    const prog = l?.program?.name;
    // A mod's pane runs no program, but the mod may publish an icon, as Better Tabs reads it.
    const modIcon = shared("mod-icons")?.[panes().find((p) => p.tab === tab.id && p.mod)?.mod];
    const pic =
      icon(l?.program, 16, t.dim) ?? (modIcon ? svg(modIcon).size(16).flex_none().text_color(t.dim) : null);
    return h_flex()
      .id(`tab-${tab.id}`)
      .px(8)
      .h(30)
      .flex_none()
      .rounded(8)
      .items_center()
      .gap(9)
      .when(lit, (el) => el.bg(t.selected))
      .cursor_pointer()
      .hover((s) => s.bg(t.hover))
      .on_click(() => {
        run("space.select", { id: w.id });
        run("tab.select", { id: tab.id });
      })
      .child(pic ?? div().w(16).flex_none())
      .child(
        h_flex()
          .flex_1()
          .min_w(0)
          .gap(5)
          .items_center()
          .child(div().min_w(0).truncate().text_color(lit ? t.foreground : t.muted).child(name))
          .when(Boolean(prog) && prog !== name, (el) => el.child(this.programName(prog, t))),
      );
  }

  // The program, quietly after a row's name under its space.
  programName(prog, t) {
    return div().flex_1().min_w(0).truncate().text_size(TEXT.caption).text_color(t.dim).child(prog);
  }

  // With sub-agents, clicking the icon folds them.
  agentIcon(a, pic, subs) {
    return div()
      .id(`agent-fold-${a.address}`)
      .when(subs.length > 0, (el) =>
        el.on_click((_e, cx) => {
          cx.stop_propagation();
          this.toggleFold(a.address, cx);
        }),
      )
      .child(pic);
  }

  // The tab's title, then quietly its space; nested under its space's row, its program.
  agentName(a, view, t) {
    const label = view.label(a);
    const namesSpace = !view.nested;
    // 一行是它所在标签的名字,和标签栏显示的一样;图标说明是哪个 agent。
    // 不能先用 a.tab_name:没起名的标签它就是序号。
    const name = label;
    const prog = a.program?.name;
    const idle = a.status === "idle" && !a.focused;
    return h_flex()
      .flex_1()
      .min_w(0)
      .gap(5)
      .items_center()
      .child(
        div()
          .min_w(0)
          .max_w(namesSpace ? 140 : 200)
          .truncate()
          .text_color(idle ? t.muted : t.foreground)
          .child(name),
      )
      // The space, quietly after the name.
      .when(namesSpace && Boolean(a.space_name), (el) =>
        el.child(div().flex_1().min_w(0).truncate().text_size(TEXT.caption).text_color(t.dim).child(a.space_name)),
      )
      // Under its space, the program instead.
      .when(view.nested && Boolean(prog) && prog !== name, (el) => el.child(this.programName(prog, t)));
  }

  // The fold chevron; folded, the count too, colored by the most urgent one.
  foldButton(a, subs, t) {
    const statuses = subs.map((s) => kidStatus(s.t, this.listed));
    const top = statuses.reduce((m, s) => ((RANK[s] ?? 0) > (RANK[m] ?? 0) ? s : m), null);
    const open = !this.folded.has(a.address);
    return div()
      .id(`fold-${a.address}`)
      .h(18)
      .px(3)
      .gap(3)
      .flex()
      .items_center()
      .rounded(4)
      .text_size(TEXT.caption)
      .text_color(open ? t.dim : (t[top] ?? t.dim))
      .cursor_pointer()
      .hover((s) => s.bg(t.hover).text_color(t.foreground))
      .on_click((_e, cx) => {
        cx.stop_propagation();
        this.toggleFold(a.address, cx);
      })
      .child(Icon(`chevron-${open ? "down" : "right"}`, 11))
      .when(!open, (el) => el.child(String(subs.length)));
  }

  pinButton(a, t) {
    const pinned = this.pins.includes(a.address);
    return div()
      .id(`pin-${a.address}`)
      .flex_none()
      .p(2)
      .rounded(4)
      .text_color(t.dim)
      .cursor_pointer()
      .hover((s) => s.bg(t.hover).text_color(t.foreground))
      .tooltip(pinned ? "取消置顶" : "置顶")
      .on_click((_e, cx) => {
        cx.stop_propagation();
        this.setPins(pinned ? this.pins.filter((p) => p !== a.address) : [...this.pins, a.address]);
        // The row moves away from under the pointer, and no hover-out comes.
        this.hovered = null;
        cx.notify();
      })
      .child(Icon(pinned ? "pin-off" : "pin", 13));
  }
}
