// 读各 agent 自己的会话库,列出一个目录下最近的会话:右键「恢复会话」的候选。
// 解析是纯函数(有单测),读文件在 io.js。

const SKIP = /^(<|#[ <>]|Caveat:|\[|\{)/;

export function clean(text) {
  const s = String(text ?? "").replace(/\s+/g, " ").trim();
  return SKIP.test(s) ? "" : s;
}

export function clip(text, max = 70) {
  const s = String(text ?? "");
  return s.length > max ? s.slice(0, max - 1) + "…" : s;
}

// Claude 把目录里的非字母数字都换成 -,当作 ~/.claude/projects 下的文件夹名。
export function claudeSlug(cwd) {
  return String(cwd ?? "").replace(/[^A-Za-z0-9]/g, "-");
}

// Claude 会话文件(每行一个 JSON)的开头:第一条真正的用户消息当标题。
export function claudeTitle(head) {
  let fallback = "";
  for (const line of String(head ?? "").split("\n")) {
    const at = line.indexOf('"type":"user"');
    if (at < 0) continue;
    let o;
    try {
      o = JSON.parse(line);
    } catch {
      continue;
    }
    if (o.type !== "user" || o.isSidechain || o.isMeta) continue;
    const c = o.message?.content;
    const text = typeof c === "string" ? c : (c ?? []).filter((x) => x?.type === "text").map((x) => x.text).join(" ");
    const t = clean(text);
    if (t) return t;
    fallback ||= clean(String(c ?? ""));
  }
  return fallback;
}

// Codex 会话文件第一行是 session_meta:会话 id 和目录都在里面。
export function codexMeta(line) {
  try {
    const o = JSON.parse(line);
    const p = o?.payload;
    if (o?.type !== "session_meta" || typeof p?.id !== "string" || typeof p?.cwd !== "string") return null;
    return { id: p.id, cwd: p.cwd, sub: Boolean(p.source && typeof p.source === "object") };
  } catch {
    return null;
  }
}

export function codexTitle(head) {
  for (const line of String(head ?? "").split("\n")) {
    const at = line.indexOf('"role":"user"');
    if (at < 0) continue;
    let o;
    try {
      o = JSON.parse(line);
    } catch {
      continue;
    }
    if (o?.payload?.role !== "user") continue;
    const t = clean((o.payload.content ?? []).filter((x) => x?.type === "input_text").map((x) => x.text).join(" "));
    if (t) return t;
  }
  return "";
}

// 相对时间,列表里显示用。
export function ago(ms, now = Date.now()) {
  const s = Math.max(0, Math.floor((now - ms) / 1000));
  if (s < 60) return "刚刚";
  if (s < 3600) return `${Math.floor(s / 60)} 分钟前`;
  if (s < 86400) return `${Math.floor(s / 3600)} 小时前`;
  if (s < 86400 * 30) return `${Math.floor(s / 86400)} 天前`;
  return new Date(ms).toLocaleDateString("zh-CN", { month: "numeric", day: "numeric" });
}

// pi、omp、dsh 的目录名:同上,只是前后再各补一个 -(末尾补 / 是为了让收尾的 - 不被裁掉:/Users/a/b → --Users-a-b--)。
export function padSlug(cwd) {
  return `-${claudeSlug(cwd + "/")}-`;
}

// pi、omp 的会话文件(每行一个 JSON):第一条用户消息当标题。
//   pi :{"type":"message",…,"message":{"role":"user","content":[{"type":"text","text":"…"}]}}
//   omp:同上,message 里多几个字段
export function messageTitle(head) {
  for (const line of String(head ?? "").split("\n")) {
    const at = line.indexOf('"role":"user"');
    if (at < 0) continue;
    let o;
    try {
      o = JSON.parse(line);
    } catch {
      continue;
    }
    const t = clean((o?.message?.content ?? []).filter((x) => x?.type === "text").map((x) => x.text).join(" "));
    if (t) return t;
  }
  return "";
}

// dsh 的会话文件解压后(每行一个 JSON):用户消息是 role:"user" 且 source.kind:"user"。
export function dshTitle(text) {
  for (const line of String(text ?? "").split("\n")) {
    const at = line.indexOf('"role":"user"');
    if (at < 0) continue;
    let o;
    try {
      o = JSON.parse(line);
    } catch {
      continue;
    }
    if (o?.role !== "user" || o?.source?.kind !== "user") continue;
    const t = clean((o.content ?? []).filter((x) => x?.type === "text").map((x) => x.text).join(" "));
    if (t) return t;
  }
  return "";
}
