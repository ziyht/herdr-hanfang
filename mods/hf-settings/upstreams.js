// 「mods」一页里社区 mod 的上游记录(不 import herdr),和「检查更新」的纯逻辑。
//
// 上游版本不写进各 mod 的 mod.json:那里的 cloned_from.version 是 Herdr 的版本号,不是上游 mod 自己的版本,
// 而且装到本机的社区 mod 是就地改过中文的,mod.json 会被安装脚本覆盖。所以记在这里,随仓库维护。
// 改动方法(核对、补记、升级)见仓库的 AGENTS.md「社区 mod 的上游版本」。
//
// kind 是上游怎么记版本,决定检查更新时读什么:
//   version  上游 mod.json 里的 version(path 是那个文件)
//   release  上游最新的发布标签(仓库有 tag,mod 自己不写版本)
//   commit   上游目录最近一次提交(仓库没有 tag,也没有版本,只能看提交)
// local 是本地这份是上游的哪一版,basis 是依据(2027-01-01 逐个文件对了 git 的 blob 哈希)。
// local.version 或 local.commit 写不出来的,记 imported(本地第一次加进仓库的日期)。
//   imported 还可以带 base:文档里记的所基于的提交,只用来显示,不用来判断「可更新」。

export const DAY = 24 * 60 * 60 * 1000;

export const UPSTREAMS = {
  "branch-pr": {
    repo: "munza/herdr-mods",
    kind: "version",
    path: "branch-pr/mods/branch-pr/mod.json",
    local: { version: "2.3.0" },
    basis: "本地 mod.json 的 version 是 2.3.0;上游同一个文件里写着 2.6.0。",
  },
  "branch-issue": {
    repo: "munza/herdr-mods",
    kind: "version",
    path: "branch-issue/mods/branch-issue/mod.json",
    local: { version: "2.2.0" },
    basis: "本地 mod.json 的 version 是 2.2.0;上游同一个文件里写着 2.5.0。",
  },
  "better-icons": {
    repo: "munza/herdr-mods",
    kind: "version",
    path: "better-icons/mods/better-icons/mod.json",
    local: { version: "1.0.0" },
    basis: "本地 mod.json 的 version 是 1.0.0;仓库里的 1190 个文件和上游 main 的完全一样。",
  },
  "herdr-nvim": {
    repo: "ChmaraX/herdr-nvim",
    kind: "release",
    local: { version: "1.3.1" },
    basis: "上游 v1.3.1 的 17 个文件本地都有,内容完全一样(v1.3.0 和 v1.3.1 这个目录的内容相同)。",
  },
  "herdr-nvim-header": {
    repo: "ChmaraX/herdr-nvim",
    kind: "release",
    local: { version: "1.3.1", note: "有本地改动" },
    basis: "取自上游 v1.3.1(main.js 和 pane-base.js 有本地改动:v1.3.1 里这两个文件都还没有改过)。",
  },
  "editor-links": {
    repo: "stefanoginella/herdr-powertools",
    kind: "commit",
    path: "packages/file-editor/mods/editor-links",
    local: { commit: "7502df1", date: "2026-11-26" },
    basis: "本地的 link.js、mod.json 和上游提交 7502df1(2026-11-26)里的完全一样,之后上游改过一次 link.js。",
  },
  "git-panel": {
    repo: "stefanoginella/herdr-powertools",
    kind: "commit",
    path: "packages/git-panel/mods/git-panel",
    local: { commit: "304c7c7", date: "2026-12-14" },
    basis: "第一次加进仓库时(d05d2fb)的文件和上游提交 304c7c7(2026-12-14)里的完全一样。",
  },
  "git-diff": {
    repo: "stefanoginella/herdr-powertools",
    kind: "commit",
    path: "packages/git-diff/mods/git-diff",
    local: { commit: "304c7c7", date: "2026-12-14" },
    basis: "第一次加进仓库时(d05d2fb)的文件和上游提交 304c7c7(2026-12-14)里的完全一样。",
  },
  "file-explorer": {
    repo: "stefanoginella/herdr-powertools",
    kind: "commit",
    path: "packages/file-explorer/mods/file-explorer",
    local: { imported: "2026-12-15", base: "0c7c7c7" }, // base 照 AGENTS.md / README.md 的记录;上游仓库里找不到这个提交,见 basis
    basis: "确定不了是上游的哪一次提交:第一次加进仓库时就已经改过中文(main.js、naming.js 等 8 个文件),和上游哪一次提交都对不上;AGENTS.md 原先记的 0c7c7c7 在上游找不到这个提交。",
  },
  "file-editor": {
    repo: "stefanoginella/herdr-powertools",
    kind: "commit",
    path: "packages/file-editor/mods/file-editor",
    local: { imported: "2026-12-15", base: "0c7c7c7" }, // base 照 AGENTS.md / README.md 的记录;上游仓库里找不到这个提交,见 basis
    basis: "确定不了是上游的哪一次提交:第一次加进仓库时就已经改过中文(main.js、edit.js 等 7 个文件),和上游哪一次提交都对不上;AGENTS.md 原先记的 0c7c7c7 在上游找不到这个提交。",
  },
};

// 读取上游的两条路:有 gh 用 gh(登录过,限额宽),没有 gh 或 gh 失败时换成 curl(不登录,限额窄)。
// 都只发 GET,带出去的只有公开仓库的名字。args 原样交给 exec,不经过 shell。
export function fetchPlan(record, tool) {
  const api = `repos/${record.repo}`;
  if (tool === "gh") {
    if (record.kind === "version") return { cmd: "gh", args: ["api", `${api}/contents/${record.path}`, "--jq", ".content | @base64d"] };
    if (record.kind === "release") return { cmd: "gh", args: ["api", `${api}/releases/latest`, "--jq", ".tag_name"] };
    return { cmd: "gh", args: ["api", `${api}/commits?path=${record.path}&per_page=1`, "--jq", '.[0].sha[0:7] + " " + .[0].commit.committer.date'] };
  }
  const base = `https://${record.kind === "version" ? "raw.githubusercontent.com" : "api.github.com"}/${record.repo}`;
  const tail = record.kind === "version" ? `HEAD/${record.path}` : record.kind === "release" ? "releases/latest" : `commits?path=${record.path}&per_page=1`;
  return { cmd: "curl", args: ["-fsSL", "-m", "20", `${base}/${tail}`] };
}

const VERSION = /^v?(\d+)\.(\d+)\.(\d+)$/;

// 「主版本.次版本.修订号」,可以带开头的 v。不合格式的是 null。
export function parseVersion(text) {
  const m = VERSION.exec(String(text ?? "").trim());
  return m ? m.slice(1, 4).map(Number) : null;
}

// 左边比右边新是 1,一样是 0,旧是 -1;有一个不是「主.次.修订」时是 null(比不了,不猜)。
export function compareVersions(a, b) {
  const left = parseVersion(a);
  const right = parseVersion(b);
  if (!left || !right) return null;
  for (let i = 0; i < 3; i++) if (left[i] !== right[i]) return left[i] > right[i] ? 1 : -1;
  return 0;
}

// 命令的输出变成上游现在的版本;看不懂、上游没有版本,都是 null。
// gh 的输出是一行字(或 mod.json 的原文),curl 的输出是 GitHub 接口的 JSON,两种形状都认。
export function readRemote(record, text) {
  const out = String(text ?? "").trim();
  if (!out) return null;
  try {
    if (record.kind === "version") {
      const version = JSON.parse(out)?.version;
      return typeof version === "string" && version ? { version } : null;
    }
    if (record.kind === "release") {
      const tag = out.startsWith("{") ? JSON.parse(out)?.tag_name : out;
      return typeof tag === "string" && parseVersion(tag) ? { tag } : null;
    }
    const first = out.startsWith("[") ? JSON.parse(out)[0] : (() => {
      const [sha, date] = out.split(/\s+/);
      return { sha, commit: { committer: { date } } };
    })();
    const sha = String(first?.sha ?? "");
    const date = String(first?.commit?.committer?.date ?? "");
    return /^[0-9a-f]{7,40}$/.test(sha) && /^\d{4}-\d{2}-\d{2}/.test(date) ? { commit: sha.slice(0, 7), date: date.slice(0, 10) } : null;
  } catch {
    return null;
  }
}

// 本地版本的写法。local.version 是从各 mod 的 mod.json 读来的;没有的是 null。
export function localText(record, localVersion) {
  const local = record.local;
  if (local.commit) return `${local.commit}(${local.date})`;
  const version = local.version ?? localVersion;
  // note(「有本地改动」)不写进版本:本地改了什么在「mods」页的「汉坊改动」一行显示。
  if (version) return `v${version}`;
  // 对不上上游的哪一次提交时,照仓库文档的记录写所基于的提交和加进仓库的日期(base),没记提交的写「未记录」。
  // 这种本地版本不拿去判断「可更新」:本地这一份和上游哪一次提交都对不上,不按日期去猜。
  if (typeof local.imported === "string") return `${local.base ?? "未记录"}(${local.imported} 加进仓库)`;
  return null;
}

// 上游比本地新:是(true)或不是(false);比不了(上游没查到、本地版本没记录、格式对不上)是 null。
// remote 来自 readRemote;还没有检查过时是 undefined。
export function hasUpdate(record, remote, localVersion) {
  if (!remote) return null;
  const local = record.local;
  if (record.kind === "commit") {
    if (local.commit) return remote.commit === local.commit ? false : true;
    // 本地是哪一次提交没记录:不知道本地这一份是对应上游的哪一版,不按加进仓库的日期去猜。
    return null;
  }
  const version = local.version ?? localVersion;
  const order = compareVersions(remote.version ?? remote.tag, version);
  return order === null ? null : order > 0;
}

// 上游版本的写法:没查到是 null(页面上写「未记录」,不写「已是最新」)。
export function remoteText(record, remote) {
  if (!remote) return null;
  if (record.kind === "commit") return `${remote.commit}(${remote.date})`;
  const version = remote.version ?? remote.tag;
  return record.kind === "release" ? `v${parseVersion(version).join(".")}` : version;
}

// 上次成功检查距今不到一天:不用再自动检查。没有记录,或者那一次一项都没查到,都要检查。
export const isFresh = (record, now = Date.now()) => typeof record?.checkedAt === "number" && now - record.checkedAt < DAY && now >= record.checkedAt;

// 查一个上游:先 gh,不行再 curl(哪一条路都不保证有)。run 由调用方给:收 fetchPlan 的一组命令和参数,
// 退出码 0 时带出 stdout。输出看不懂也算没查到。两条路都没查到是 null。
export async function fetchRemote(record, run) {
  for (const tool of ["gh", "curl"]) {
    try {
      const r = await run(fetchPlan(record, tool));
      if (r?.code !== 0) continue;
      const value = readRemote(record, r.stdout);
      if (value) return value;
    } catch {
      // 命令没跑成(没装 gh 等):换下一条路。
    }
  }
  return null;
}

// 把所有社区 mod 的上游各查一次,按名字给出结果或 null。
export async function checkAll(run) {
  const fresh = {};
  for (const [name, record] of Object.entries(UPSTREAMS)) fresh[name] = await fetchRemote(record, run);
  return fresh;
}

// 一条上游结果的标准形状(version / tag / commit 加日期)。
const wellFormed = (record, value) =>
  !!value && typeof value === "object" && (
    record.kind === "version" ? typeof value.version === "string" && value.version.length > 0 && value.version.length <= 40
    : record.kind === "release" ? !!parseVersion(value.tag)
    : typeof value.commit === "string" && /^\d{4}-\d{2}-\d{2}$/.test(String(value.date))
  );

// 查完一次,并进原来的记录:fresh 里每项是 readRemote 的结果或 null(这一项没查到)。
// 查到的记下时间并顶掉旧值;没查到的保留上次的结果;一项都没查到时 checkedAt 不动(下次打开页面还会自动检查)。
export function mergeCheck(previous, fresh, now = Date.now()) {
  const remote = {};
  let any = false;
  for (const name of Object.keys(UPSTREAMS)) {
    const record = UPSTREAMS[name];
    const value = fresh[name];
    if (wellFormed(record, value)) {
      remote[name] = { ...value, at: now };
      any = true;
    } else if (wellFormed(record, previous?.remote?.[name])) remote[name] = previous.remote[name];
  }
  return { checkedAt: any ? now : previous?.checkedAt ?? null, remote };
}

// 读保存在文件里的记录。文件不存在、内容坏了、形状不对的项,都不算。
export function parseRecord(text) {
  const empty = { checkedAt: null, remote: {} };
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch {
    return empty;
  }
  if (!parsed || typeof parsed !== "object") return empty;
  const remote = {};
  for (const [name, value] of Object.entries(parsed.remote ?? {})) if (UPSTREAMS[name] && wellFormed(UPSTREAMS[name], value)) remote[name] = value;
  return { checkedAt: typeof parsed.checkedAt === "number" && parsed.checkedAt > 0 ? parsed.checkedAt : null, remote };
}

// 导出给 agent 去更新用的清单(Markdown 文本):按来源仓库分组,只列「可更新」的社区 mod。每一项写目录名、本地版本、
// 上游版本和汉坊改动,更新时这些改动要保留。比不了是否更新的排在最后,写明比不了。
// remoteOf(name) 是检查更新查到的上游版本(没查到时是 undefined);editsOf(name) 是汉坊改动的 [类别, 内容]。
export function exportList(repos = UPSTREAMS, remoteOf = () => undefined, editsOf = () => [], now = new Date()) {
  const rows = Object.keys(repos).map((name) => {
    const record = repos[name];
    const remote = remoteOf(name);
    return { name, record, remote, newer: hasUpdate(record, remote, null) };
  });
  const table = (list) => [
    "| mod | 本地版本 | 上游版本 | 汉坊改动 |",
    "|---|---|---|---|",
    ...list.map((row) => {
      const edits = editsOf(row.name).map(([kind, what]) => `${kind}:${what}`).join(";") || "无";
      return `| ${row.name} | ${localText(row.record, null) ?? "未记录"} | ${remoteText(row.record, row.remote) ?? "未查到"} | ${edits.replace(/\|/g, "/")} |`;
    }),
  ];
  const groups = [];
  for (const row of rows.filter((r) => r.newer === true)) {
    let group = groups.find((g) => g.repo === row.record.repo);
    if (!group) groups.push((group = { repo: row.record.repo, rows: [] }));
    group.rows.push(row);
  }
  const unknown = rows.filter((r) => r.newer === null);
  const out = ["# 汉坊可更新的社区 mod", "", `导出时间:${now.toLocaleString("sv-SE")}。共 ${rows.filter((r) => r.newer === true).length} 个可更新。`, ""];
  for (const group of groups) {
    out.push(`## ${group.repo}(${`https://github.com/${group.repo}`})`, "", ...table(group.rows), "");
  }
  if (!groups.length) out.push("现在没有可更新的社区 mod。", "");
  if (unknown.length) out.push("## 无法判断是否更新", "", "这些 mod 的本地版本和上游对不上,下面只列出它们现在的版本,不表示要更新:", "", ...table(unknown), "");
  out.push("更新每个 mod 时,请保留「汉坊改动」一栏写的内容。");
  return out.join("\n") + "\n";
}
