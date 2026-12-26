// 通用子代理窗格 watcher:每 5 秒扫一遍各「工具适配器」声明的日志目录,
// 发现新任务 → 向右分屏 tail 它的日志;日志出现结束标记 → 关窗格。
//
// 适配器 = 一个 JSON(adapters/*.json),只描述三件事:
//   { "id": "hermes",
//     "root": "~/.hermes/cache/delegation/live",   // 往哪找
//     "pattern": "task-*.log",                      // 文件模式
//     "name": "^goal: (.*)$",                       // 从头部哪行取任务名(正则,首个捕获组)
//     "done": "^final    \\| end",                   // 什么算结束(正则,给 grep -E 用)
//     "max_age_min": 240 }                          // 只认这么多分钟内动过的日志
// 接新工具(Claude Code / Codex …)只加 JSON,不动代码。
import { View } from "gpui-kit";
import { exec, appHome, home, readTextFile } from "herdr";

const POLL_MS = 5000;
const NAME_MAX = 18;
const MAX_OPEN = 4; // 同时最多几个子代理窗格,防失控

// 只认最近多少分钟内动过的日志:适配器没写、或写的不是正整数,就按 240。
const maxAge = (a) => (Number.isFinite(Number(a.max_age_min)) && Number(a.max_age_min) >= 1 ? Math.floor(Number(a.max_age_min)) : 240);

// 调试:写 /tmp/subwatch.log(临时;验证通过后可删)
let DBG = false; // 排障时改 true,日志写 /tmp/subwatch.log
const dbg = (msg) => {
  if (!DBG) return;
  try { exec("sh", ["-c", `echo "$(date +%H:%M:%S) ${String(msg).replace(/"/g, "'")}" >> /tmp/subwatch.log`]); } catch { /* 忽略 */ }
};

export default class SubagentPanes extends View {
  init(_props, cx) {
    this.tracked = new Map(); // logPath -> {pane, adapter}
    this.seen = new Set();    // 处理过的日志(含已结束跳过的),防重复开窗
    this.adapters = [];       // 从 adapters/*.json 读
    this.scanning = false;
    this.loadAdapters(cx);
    cx.timer.every(POLL_MS, (cx) => this.tick(cx));
  }

  // ── 适配器 ────────────────────────────────────────────────────────────
  async loadAdapters(cx) {
    cx.spawn(async (cx) => {
      try {
        const dir = `${appHome()}/mods/hanfang-sidebar/adapters`;
        const ls = await exec("sh", ["-c", 'ls "$1"/*.json 2>/dev/null', "subagents", dir]);
        const files = String(ls?.stdout ?? "").split("\n").filter(Boolean);
        const out = [];
        for (const f of files) {
          try {
            const raw = await readTextFile(f);
            const a = JSON.parse(raw);
            // 四个必填字段都得是非空字符串;root、pattern、done 会交给 shell 和正则用,别的类型一律不收。
            const text = (v) => typeof v === "string" && v.trim().length > 0;
            if (a && text(a.id) && text(a.root) && text(a.pattern) && text(a.done)) {
              // 目录写成「~/…」时在这里展开成实际的家目录:目录是按参数传给 shell 的,shell 不会再展开它。
              out.push({ ...a, root: a.root.replace(/^~(?=\/|$)/, home()) });
            }
          } catch { /* 坏适配器:跳过 */ }
        }
        dbg(`adapters=${out.length} from ${files.length} files`);
        if (out.length) this.adapters = out;
      } catch { /* 目录还没建:下轮再试 */ }
    });
  }

  // ── 每轮扫描 ──────────────────────────────────────────────────────────
  tick(cx) {
    if (this.scanning) return;
    if (!this.adapters.length) { dbg("no adapters yet"); this.loadAdapters(cx); return; }
    this.scanning = true;
    cx.spawn(async (cx) => {
      try {
        for (const a of this.adapters) {
          const files = await this.freshLogs(a);
          dbg(`adapter=${a.id} files=${files.length} tracked=${this.tracked.size}`);
          if (!files.length) { this.loadAdapters(cx); continue; }
          for (const f of files) {
            if (this.tracked.has(f)) {
              if (await this.isDone(a, f)) await this.closePane(f, cx);
            } else if (!this.seen.has(f)) {
              this.seen.add(f);
              // 启动时扫到的历史日志:已经结束的直接跳过,不补开窗格
              if (await this.isDone(a, f)) continue;
              if (this.tracked.size < MAX_OPEN) await this.openPane(a, f, cx);
            }
          }
        }
        // 一个适配器都没有 → 每轮都试着加载
        if (!this.adapters.length) this.loadAdapters(cx);
      } finally {
        this.scanning = false;
      }
    });
  }

  // 目录、文件名、文件模式一律用参数传给 shell($1、$2…),不拼进命令里:文件名里带引号或 $ 也不会被执行。
  // 适配器里的字段按类型核对过才用(见 loadAdapters)。
  async freshLogs(a) {
    const r = await exec("sh", ["-c", 'find "$1" -name "$2" -mmin "-$3" 2>/dev/null | head -40', "subagents", a.root, a.pattern, maxAge(a)]).catch(() => null);
    return String(r?.stdout ?? "").split("\n").filter(Boolean);
  }

  async head(file) {
    const r = await exec("sh", ["-c", 'head -8 "$1" 2>/dev/null', "subagents", file]).catch(() => null);
    return String(r?.stdout ?? "");
  }

  async isDone(a, file) {
    const r = await exec("sh", ["-c", 'tail -4 "$1" 2>/dev/null', "subagents", file]).catch(() => null);
    try { return new RegExp(a.done).test(String(r?.stdout ?? "")); } catch { return false; }
  }

  async openPane(a, file, cx) {
    // 单窗格复用:不叠加拆分(否则每次减半)。已有窗格且未结束就跳过;
    // 已结束的先关掉,保证稳态宽度不变。
    for (const [f, t] of this.tracked) {
      const ad = this.adapters.find((x) => x.id === t.adapter) ?? a;
      if (await this.isDone(ad, f)) await this.closePane(f, cx);
    }
    if (this.tracked.size >= MAX_OPEN) { dbg(`skip (${this.tracked.size} open) ${file}`); return; }
    const head = await this.head(file);
    let name = a.id;
    try {
      const m = head.match(new RegExp(a.name ?? "", "m"));
      if (m && m[1]) {
        name = m[1].trim().split("\n")[0];
        if (name.length > NAME_MAX) name = name.slice(0, NAME_MAX) + "…";
      }
    } catch { /* 名字取不到就用 id */ }
    // 只读尾随;见到结束标记自行收尾,漏关也不会永远挂着
    // 状态里报的 agent 名只认字母、数字、下划线和连字符,它会写进窗格脚本的文字里。
    const app = /^[A-Za-z0-9_-]+$/.test(String(a.app ?? "")) ? a.app : /^[A-Za-z0-9_-]+$/.test(String(a.id)) ? a.id : "subagent";
    // 文件路径和结束标记同样走参数:在双引号里引用($1、$2),不会被 shell 展开或执行。
    const loop = `printf '\\033]7501;state=working:app=${app}\\033\\\\' > /dev/tty 2>/dev/null\n` +
      `f="$1"\n` +
      `tail -n +1 -F "$f" &\n` +
      `t=$!\n` +
      `while kill -0 $t 2>/dev/null; do\n` +
      `  grep -Eq -- "$2" "$f" && break\n` +
      `  sleep 2\n` +
      `done\n` +
      `sleep 2\n kill $t 2>/dev/null\n` +
      `printf '\\033]7501;state=done:app=${app}\\033\\\\' > /dev/tty 2>/dev/null\n` +
      `echo ''\n echo '── 子代理已结束 ──'\n`;
    const resp = await exec("herdr-app", ["do", "pane.split", "--direction", "right",
      "--argv", JSON.stringify(["/bin/sh", "-c", loop, "subagent", file, a.done])]).catch(() => null);
    let pane = null;
    try { pane = JSON.parse(String(resp?.stdout ?? "")).pane ?? null; } catch { /* 失败静默 */ }
    dbg(`split file=${file} pane=${pane} resp=${String(resp?.stdout ?? resp?.error ?? "").slice(0,80)}`);
    if (pane) {
      exec("herdr-app", ["do", "pane.rename", "--pane", pane, "--name", `子代理·${name}`]).catch(() => null);
      this.tracked.set(file, { pane, adapter: a.id });
      cx.notify();
    }
  }

  async closePane(file, cx) {
    const t = this.tracked.get(file);
    this.tracked.delete(file);
    if (t?.pane) exec("herdr-app", ["do", "pane.close", "--pane", t.pane]).catch(() => null);
    cx.notify();
  }

  render() {
    return null; // 无界面:纯后台 watcher
  }
}
