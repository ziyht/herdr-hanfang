// 会话记忆的纯逻辑:标签怎么读、恢复命令长什么样、哪些终端该自动恢复。
// 不碰 herdr / 文件系统,方便单测(test/core.test.js)。

// 打在终端上的标签:hanfang.session=<agent>:<会话 id>。由各 agent 的 hook 写
// (resume-hooks/),core 存在 terminals.json 里,core 重启不丢。
export const LABEL = "hanfang.session";
// shared("hanfang.resume.live") 里每个终端一条:{ key, pid } —— 上次看到它
// 的 agent 在跑时的记录。pid 是终端第一个进程(shell)的 pid,终端重建后才会变。
export const LIVE = "hanfang.resume.live";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

// 各 agent 的会话 id 形状和恢复命令。id 先过正则才拼进命令:标签是外部写进来的,
// 绝不能把里面的内容原样敲进 shell。
export const AGENTS = {
  claude: { name: "Claude", id: UUID, cmd: (id) => `claude --resume ${id}` },
  codex: { name: "Codex", id: UUID, cmd: (id) => `codex resume ${id}` },
  hermes: { name: "Hermes", id: /^[A-Za-z0-9_-]{8,160}$/, cmd: (id) => `hermes --resume ${id}` },
  // pi、omp、Hermes 自己会上报 OSC 7577,在 hc 新建的终端里由 core 原生恢复,
  // 不打标签;写在这儿是为了右键列表能认它们、能把它们敲回去。
  pi: { name: "pi", id: UUID, cmd: (id) => `pi --session ${id}` },
  omp: { name: "OMP", id: UUID, cmd: (id) => `omp --resume ${id}` },
  // dsh-tui 不上报、也没有 hook:标签由常驻副本按「同目录最新的会话」补(见 store.js 的 dshLatest)。
  dsh: { name: "DSH", id: UUID, cmd: (id) => `dsh-tui --resume ${id}` },
};

// hc ls 报的 agent 名 → 我们的键。shell 不在里面(见 shellOf)。
const APP = { "claude-code": "claude", claude: "claude", codex: "codex", hermes: "hermes", pi: "pi", omp: "omp", "dsh-tui": "dsh" };

export function parseLabel(value) {
  if (typeof value !== "string") return null;
  const at = value.indexOf(":");
  if (at < 1) return null;
  const agent = value.slice(0, at);
  const id = value.slice(at + 1);
  return AGENTS[agent]?.id.test(id) ? { agent, id } : null;
}

export function commandFor(key) {
  return key && AGENTS[key.agent]?.id.test(key.id) ? AGENTS[key.agent].cmd(key.id) : null;
}

// hc 报的 agent 名对应我们的键;不认识的(或 shell)返回 null。
// app 里终端的上报字段叫 report({ app, state }),hc get 的 JSON 里叫 status:两处都认。
export function appOf(t) {
  return APP[String(t?.report?.app ?? t?.status?.app ?? t?.agent ?? "").toLowerCase()] ?? null;
}

// 需要补 dsh 标签的终端:dsh-tui 在跑、标签不是 dsh 的,并且同一目录下只有它一个
// dsh-tui 终端。dsh-tui 不上报恢复命令也没有 hook,只能认「这个目录最新的会话」;
// 两个以上终端同目录时分不清是谁的,不猜。
export function dshUnlabelled(terminals) {
  const all = (terminals ?? []).filter((t) => local(t) && kindOf(t) === "agent" && appOf(t) === "dsh");
  return all.filter((t) => parseLabel(t.labels?.[LABEL])?.agent !== "dsh" && all.filter((x) => x.cwd === t.cwd).length === 1);
}

const SHELLS = /^(zsh|bash|sh|fish|nu|pwsh|powershell|cmd|ksh)$/;

// 终端里现在跑的是什么:"shell"(可以往里敲命令)、"agent" 或 "other"。
export function kindOf(t) {
  // 重建成 shell 的终端 agent 字段是空的,只有前台进程:zsh -l。
  const first = String(t?.foreground?.argv?.[0] ?? t?.argv?.[0] ?? "").split("/").pop().toLowerCase();
  // dsh-tui 上报的是 app(dsh-tui),前台进程是 node,两边都得认。
  const name = String(t?.agent ?? t?.program?.key ?? first).toLowerCase();
  if (!name) return "shell";
  if (SHELLS.test(name) || t?.program?.shell === true) return "shell";
  if (t?.program?.agent === true || APP[name] || appOf(t)) return "agent";
  return "other";
}

const local = (t) => typeof t?.address === "string" && !t.address.includes("/") && !t.machine;

// 认领后多久没结果就算被打断了(app 重启、mod 重载),可以再试一次。
export const CLAIM_MS = 120000;

// 每秒调用一遍。now 是毫秒时间戳。
//   agent 在跑:记下 { key, pid }。标签是别的 agent 的(比如在原先是 claude 的终端里
//                跑了没打标签的 codex)就不记,免得日后恢复错。
//   回到 shell:pid 没变 = 用户自己退出的,什么都不做;pid 变了 = 终端被重建过
//               (holder 挂了、core 重启丢了 holder、机器重启),该自动恢复。
//               恢复期间(claimed 还新鲜)不重复触发。
// 返回 { live, resume, changed }:live 是新的记录表(changed 时才需要存盘),
// resume 是 [{ terminal, key }] 待恢复名单。恢复成功或放弃后由调用方把记录删掉。
export function reconcile(terminals, live, now = Date.now()) {
  const next = {};
  const resume = [];
  for (const t of terminals ?? []) {
    const prev = live?.[t.address];
    if (!local(t)) continue;
    const key = parseLabel(t.labels?.[LABEL]);
    if (!key) continue;
    const kind = kindOf(t);
    if (kind === "agent") {
      const app = APP[String(t.status?.app ?? t.agent ?? "").toLowerCase()];
      if (app && app !== key.agent) continue; // 标签是旧 agent 的,作废
      next[t.address] = { key, pid: t.pid ?? prev?.pid ?? null };
    } else if (kind === "shell") {
      const same = prev?.key?.agent === key.agent && prev.key.id === key.id;
      if (!same) continue;
      // 终端丢了、core 还在重建它的那几秒,pid 是空的:这时候看不清,记录原样留着。
      if (t.pid == null) {
        next[t.address] = prev;
        continue;
      }
      if (prev.pid && prev.pid !== t.pid) {
        const claimed = Boolean(prev.claimed && now - prev.claimed < CLAIM_MS);
        next[t.address] = claimed ? prev : { key, pid: prev.pid, claimed: now };
        if (!claimed) resume.push({ terminal: t.address, key });
      }
    } else {
      // 前台是别的程序(nvim 之类):agent 没退,记录留着。
      next[t.address] = prev;
    }
  }
  return { live: next, resume, changed: JSON.stringify(next) !== JSON.stringify(live ?? {}) };
}

// `hc send <终端> <命令>` 的结果算不算敲进去了。成功时 stdout 是 {"started":…};失败时
// 退出码常常也是 0,只是 stdout 换成了 {"error":{…}}——比如终端刚重建、新 shell 还没起来
// ("retry after the restarted event")。所以不能只看退出码。
export function sent(result) {
  if (result?.code !== 0) return false;
  try {
    const o = JSON.parse(result.stdout);
    return Boolean(o && typeof o === "object" && !o.error && "started" in o);
  } catch {
    return false;
  }
}

// ── 按终端保存的命令历史(shell-history/)────────────────────────
// 终端关掉后它的历史文件也跟着删。只在 Herdr 明确回答「没有这个终端」时才删;
// 连不上、输出看不懂、别的错误,一律不动。
export const GONE_MS = 30000;
export const HISTORY_ID = /^[A-Za-z0-9_-]+$/;
// 历史目录里还放着 shell 钩子写的公共历史 <目录>/<HISTORY_POOL>.hist,不是某个终端的文件,永远不删。
export const HISTORY_POOL = "_all";
// 历史目录多久列一次:启动时一次,之后按这个间隔。Herdr 或 mod 没运行的时候留下来的文件靠这一遍发现。
export const SWEEP_MS = 600000;

// 列目录命令的输出,一行一个文件名(不含 .hist)。名字不像终端编号的不认。
export function fileIds(text) {
  return String(text ?? "")
    .split("\n")
    .map((s) => s.trim())
    .filter((s) => s !== HISTORY_POOL && HISTORY_ID.test(s));
}

// gone 里哪些该去问 Herdr 了。头一次要等满 GONE_MS(列表可能只是一时没读全);问过、Herdr 说
// 终端还在的(关掉的标签还留在已结束列表里),隔 SWEEP_MS 再问。
export function dueSince(gone, asked, now = Date.now()) {
  const out = [];
  for (const [address, since] of Object.entries(gone ?? {})) {
    const last = asked?.[address];
    const wait = last === undefined ? GONE_MS : SWEEP_MS;
    if (now - (last ?? since) < wait) continue;
    out.push(address);
  }
  return out;
}

// `hc get <终端>` 的结果:只有 error.kind 是 not_found、而且报的就是这个终端,才算「确实没了」。
// 命令行里 hc 把错误打到 stdout;mod 里拿到的是 code 3 + stderr 里同一份 JSON,两边都认。
export function notFound(result, address) {
  try {
    const text = String(result?.stdout ?? "").trim() || String(result?.stderr ?? "").trim();
    const error = JSON.parse(text)?.error;
    return Boolean(error && error.kind === "not_found" && String(error.message ?? "").includes(`"${address}"`));
  } catch {
    return false;
  }
}

// seen 是见过的本机终端地址,have 是这一轮还在的。返回 { 地址: 第一次发现它不在的时间 };
// 中途回来过的,下次再不见时重新计时。
export function missingSince(seen, have, gone, now = Date.now()) {
  const next = {};
  for (const address of seen) if (!have.has(address)) next[address] = gone?.[address] ?? now;
  return next;
}
