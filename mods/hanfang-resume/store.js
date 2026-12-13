// 读各 agent 自己的会话库,列出一个目录下最近的会话:右键「恢复会话」的候选。
// 文件都通过 run(cmd, args) 读:mod 里的 fs 只有 readFile/readdir,没有 stat,
// 而且会话文件动辄几 MB,只要开头一小段。run 是一个执行命令的函数
// ({ code, stdout, stderr }),所以这部分能在 node 里对着真实目录测。

import { claudeSlug, claudeTitle, codexMeta, codexTitle, dshTitle, messageTitle, padSlug } from "./sessions.js";

const HEAD = 64 * 1024;
const DAYS = 45;
const ROLLOUT = /-([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\.jsonl$/;
const META_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
// 家目录、目录这些外部路径只当数据用(单引号转义),不拼进语句的逻辑里。
const q = (s) => "'" + String(s).replace(/'/g, "'\\''") + "'";
const SESSION_UUID = /_?([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\.jsonl$/;

// 一个目录下按修改时间从新到旧的文件:每项 { path, at }。pattern 里用 "$1" 代目录,
// 比如 '"$1"/*.jsonl':目录要单引号转义,通配式得留在外面。
async function newest(dir, pattern, n, run) {
  const script = `for f in ${pattern}; do [ -f "$f" ] || continue; m=$(stat -f %m "$f" 2>/dev/null || stat -c %Y "$f") || continue; printf "%s\\t%s\\n" "$m" "$f"; done | sort -rn | head -n ${n}`;
  const r = await run("sh", ["-c", script, "hanfang-resume", String(dir)], { timeout: 15000 });
  return (r.stdout ?? "")
    .split("\n")
    .filter(Boolean)
    .map((line) => {
      const tab = line.indexOf("\t");
      return { path: line.slice(tab + 1), at: Number(line.slice(0, tab)) * 1000 };
    });
}

export async function claude(home, cwd, limit, run) {
  const dir = `${home}/.claude/projects/${claudeSlug(cwd)}`;
  // 每个文件两段:一行「修改时间<TAB>路径」,然后文件开头 HEAD 字节,以空行结束。
  const script = [
    'for f in "$1"/*.jsonl; do [ -f "$f" ] || continue; m=$(stat -f %m "$f" 2>/dev/null || stat -c %Y "$f") || continue; printf "%s\\t%s\\n" "$m" "$f"; done',
    `| sort -rn | head -n $((limit + 8)) | while IFS= read -r line; do printf "@@%s\\n" "$line"; head -c ${HEAD} "\${line#*$'\\t'}"; printf "\\n@@end\\n"; done`,
  ].join(" ");
  const r = await run("sh", ["-c", script, "hanfang-resume", dir], { timeout: 15000 });
  const out = [];
  for (const block of (r.stdout ?? "").split("@@end\n")) {
    const nl = block.indexOf("\n");
    const first = block.slice(0, nl).trim();
    if (!first.startsWith("@@")) continue;
    const tab = first.indexOf("\t");
    const path = first.slice(tab + 1);
    const name = path.slice(path.lastIndexOf("/") + 1, -6);
    if (!META_UUID.test(name)) continue;
    out.push({ agent: "claude", id: name, title: claudeTitle(block.slice(nl + 1)) || "（空会话）", at: Number(first.slice(2, tab)) * 1000 });
    if (out.length >= limit) break;
  }
  return out;
}

// 最近 DAYS 天的日期文件夹:~/.codex/sessions/<年>/<月>/<日>/。
function codexDays(now, days) {
  const out = [];
  for (let i = 0; i < days; i++) {
    const d = new Date(now - i * 86400000);
    out.push(`${d.getFullYear()}/${String(d.getMonth() + 1).padStart(2, "0")}/${String(d.getDate()).padStart(2, "0")}`);
  }
  return out;
}

export async function codex(home, cwd, limit, run, now = Date.now()) {
  const dirs = codexDays(now, DAYS).map((d) => q(`${home}/.codex/sessions/${d}`)).join(" ");
  // 候选按修改时间从新到旧;会话属于哪个目录写在第一行里,要读出来才知道。
  const script = `find ${dirs} -name 'rollout-*.jsonl' -type f 2>/dev/null | while IFS= read -r f; do m=$(stat -f %m "$f" 2>/dev/null || stat -c %Y "$f") || continue; printf "%s\\t%s\\n" "$m" "$f"; done | sort -rn | head -n $((limit * 6))`;
  const r = await run("sh", ["-c", script], { timeout: 15000 });
  if (r.code !== 0) return [];
  const files = (r.stdout ?? "").split("\n").filter(Boolean).map((line) => {
    const tab = line.indexOf("\t");
    return { path: line.slice(tab + 1), at: Number(line.slice(0, tab)) * 1000 };
  });
  const out = [];
  for (const f of files) {
    if (out.length >= limit) break;
    const id = ROLLOUT.exec(f.path)?.[1];
    if (!id) continue; // 只认 rollout-<时间>-<会话 id>.jsonl
    const h = await run("head", ["-c", String(HEAD), f.path], { timeout: 8000 });
    const text = h.stdout ?? "";
    const nl = text.indexOf("\n");
    const meta = codexMeta(text.slice(0, nl));
    if (!meta || meta.id !== id || meta.cwd !== cwd) continue;
    out.push({ agent: "codex", id, title: codexTitle(text) || "（空会话）", at: f.at });
  }
  return out;
}

// Hermes 的会话在它自己的 sqlite 里,只读查询。只要人在终端里开的那些(source 为 local/cli/
// desktop/gui):cron、oneshot 起的会话不是人坐在这儿聊的,列出来只会把真正的会话挤掉。
export function hermesSql(cwd, limit) {
  // 都直接写进语句:目录转义单引号,limit 取整(sqlite3 命令行带 ? 参数时解析不对)。
  const n = Math.min(200, Math.max(1, Math.floor(Number(limit) || 1)));
  return `select id, coalesce(title, display_name, ''), cast(coalesce(last_activity_at, started_at) * 1000 as integer), message_count from sessions where cwd = '${String(cwd).replace(/'/g, "''")}' and source in ('local', 'cli', 'desktop', 'gui') and parent_session_id is null and archived = 0 and hidden = 0 order by coalesce(last_activity_at, started_at) desc limit ${n}`;
}

export async function hermes(home, cwd, limit, run) {
  const r = await run("sqlite3", ["-readonly", `${home}/.hermes/state.db`, hermesSql(cwd, limit)], { timeout: 8000 });
  // sqlite3 出错时退出码也可能是 0,所以 stderr 有内容同样当失败。
  if (r.code !== 0 || (r.stderr ?? "").trim()) return [];
  return r.stdout
    .split("\n")
    .filter(Boolean)
    .map((line) => {
      const [id, title, at, count] = line.split("|");
      return { agent: "hermes", id, title: title || `Hermes 会话 ${String(id).replace(/^local-/, "").slice(0, 8)}`, at: Number(at), count: Number(count) };
    })
    .filter((s) => s.count > 0 && /^[A-Za-z0-9_-]{8,160}$/.test(s.id));
}

// pi 和 omp 是同一种存法:<家目录>/.<agent>/agent/sessions/<目录名>/<时间>_<会话 id>.jsonl。
export async function dirStore(agent, home, cwd, limit, run) {
  const out = [];
  for (const f of await newest(`${home}/.${agent}/agent/sessions/${padSlug(cwd)}`, '"$1"/*.jsonl', limit + 5, run)) {
    const id = SESSION_UUID.exec(f.path)?.[1];
    if (!id) continue; // 点开头的临时文件、锁文件
    const h = await run("head", ["-c", String(HEAD), f.path], { timeout: 8000 });
    out.push({ agent, id, title: messageTitle(h.stdout) || "（空会话）", at: f.at });
    if (out.length >= limit) break;
  }
  return out;
}

// dsh-tui:<家目录>/.dsh/sessions/<目录名>/<会话 id>/session.v4.jsonl.zstd。要靠 zstd 解压
// 才看得到标题;没有 zstd 就只列 id。
export async function dsh(home, cwd, limit, run) {
  const out = [];
  for (const f of await newest(`${home}/.dsh/sessions/${padSlug(cwd)}`, '"$1"/*/session.v4.jsonl.zstd', limit + 5, run)) {
    const id = f.path.split("/").at(-2) ?? "";
    if (!META_UUID.test(id)) continue;
    const h = await run("sh", ["-c", 'command -v zstd >/dev/null 2>&1 || exit 0; zstd -dc "$1" 2>/dev/null | head -c $2', "hanfang-resume", f.path, String(HEAD)], { timeout: 8000 });
    out.push({ agent: "dsh", id, title: dshTitle(h.stdout) || `DSH 会话 ${id.slice(0, 8)}`, at: f.at });
    if (out.length >= limit) break;
  }
  return out;
}

// 这个目录下最新的一个 dsh 会话的 id(没有就 null)。dsh-tui 不上报恢复命令也没有 hook,
// 只能这样认:仅当这个目录下只有一个 dsh-tui 终端时才敢用(见 main.js 的 tick)。
export async function dshLatest(home, cwd, run) {
  const f = (await newest(`${home}/.dsh/sessions/${padSlug(cwd)}`, '"$1"/*/session.v4.jsonl.zstd', 1, run))[0];
  const id = f?.path.split("/").at(-2) ?? "";
  return META_UUID.test(id) ? id : null;
}

// 轮着取:每个 agent 先各出最新的一个,再出第二新的……。直接按时间排的话,
// 用得最多的那个 agent 会把别的全挤掉(一个目录下几十个 hermes 会话时看不到 claude)。
export function interleave(groups, limit) {
  const out = [];
  for (let i = 0; out.length < limit; i++) {
    let any = false;
    for (const g of groups) {
      if (i < g.length) {
        out.push(g[i]);
        any = true;
      }
    }
    if (!any) break;
  }
  return out.slice(0, limit);
}

// 一个目录下最近的会话,六个 agent 轮着来。
export async function list(home, cwd, limit, run) {
  if (!cwd) return [];
  const groups = await Promise.all([
    claude(home, cwd, limit, run),
    codex(home, cwd, limit, run),
    hermes(home, cwd, limit, run),
    dirStore("pi", home, cwd, limit, run),
    dirStore("omp", home, cwd, limit, run),
    dsh(home, cwd, limit, run),
  ]);
  return interleave(groups, limit);
}

