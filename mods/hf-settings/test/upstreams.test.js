import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { readVersion } from "../mods.js";
import {
  UPSTREAMS, DAY, fetchPlan, fetchRemote, checkAll, readRemote, parseVersion, compareVersions, localText, hasUpdate, remoteText, isFresh, mergeCheck, parseRecord, exportList,
} from "../upstreams.js";

const R = UPSTREAMS;
// 按「发布标签」记版本的上游现在没有 mod 在用(herdr-nvim 删掉以后),这一类的逻辑用一个假的记录来测。
const TAGGED = { repo: "owner/x", kind: "release", local: { version: "1.4.0" } };

// —— 记录本身 ——
test("每个社区 mod 有一条上游记录,汉坊 mod 没有;每条都有仓库、依据,和能和上游比的本地版本或加进仓库的日期", () => {
  const community = ["file-explorer", "git-panel", "branch-pr", "branch-issue", "file-editor", "git-diff", "editor-links", "better-icons"];
  assert.deepEqual(Object.keys(R).toSorted(), community.toSorted());
  for (const [name, r] of Object.entries(R)) {
    assert.match(r.repo, /^[\w.-]+\/[\w.-]+$/, name);
    assert.ok(r.basis?.length > 10, `${name} 要写明依据`);
    assert.ok(r.local.version || r.local.commit || r.local.imported, `${name} 要有本地版本或加进仓库的日期`);
    // cloned_from.version 是 Herdr 的版本号,不当成上游 mod 的版本。
    assert.ok(!JSON.stringify(r.local).includes("0.1."), name);
  }
});

test("本地版本(写 version 的那三个)和仓库里 mod.json 的 version 一样", () => {
  for (const name of ["branch-pr", "branch-issue", "better-icons"]) {
    const own = readVersion(readFileSync(new URL(`../../${name}/mod.json`, import.meta.url), "utf8"));
    assert.equal(R[name].local.version, own, name);
  }
  // 上游仓库里没写 version 的,记录里没有本地版本号,只有提交或日期。
  assert.equal(R["file-explorer"].local.version, undefined);
  assert.equal(R["git-panel"].local.version, undefined);
  assert.ok(!Object.values(R).some((r) => r.kind === "release"), "现在没有按发布标签记版本的 mod");
  assert.equal(existsSync(new URL("../../hf-settings/modupdate.js", import.meta.url)), true);
});

// —— 比版本 ——
test("版本号:认「主.次.修订」(可以带 v),别的比不了", () => {
  assert.deepEqual(parseVersion("2.6.0"), [2, 6, 0]);
  assert.deepEqual(parseVersion(" v1.4.0 "), [1, 4, 0]);
  for (const bad of ["2.6", "1.0.0-beta", "main", "", null, undefined]) assert.equal(parseVersion(bad), null, String(bad));
  assert.equal(compareVersions("2.6.0", "2.3.0"), 1);
  assert.equal(compareVersions("v1.4.0", "1.3.1"), 1);
  assert.equal(compareVersions("1.0.0", "v1.0.0"), 0);
  assert.equal(compareVersions("1.9.9", "1.10.0"), -1);
  assert.equal(compareVersions("1.0", "1.0.0"), null);
});

test("可更新:上游比本地新才是;查不到、比不了的都是 null,不当作没有更新", () => {
  const pr = R["branch-pr"];
  assert.equal(hasUpdate(pr, undefined, "2.6.0"), null);
  assert.equal(hasUpdate(pr, { version: "2.6.0" }), false);
  assert.equal(hasUpdate(pr, { version: "2.7.0" }), true);
  assert.equal(hasUpdate(pr, { version: "2.3.0" }), false);
  // 页面把 mod.json 里读到的版本也传进来时,以记录里的为准。
  assert.equal(hasUpdate(pr, { version: "2.7.0" }, "9.9.9"), true);
  // 发布标签。
  const nvim = TAGGED;
  assert.equal(hasUpdate(nvim, undefined), null);
  assert.equal(hasUpdate(nvim, { tag: "v1.4.1" }), true);
  assert.equal(hasUpdate(nvim, { tag: "v1.4.0" }), false);
  assert.equal(hasUpdate(nvim, { tag: "v1.3.1" }), false, "上游比本地旧不算可更新");
  // 提交:上游这个目录最近一次提交换了就是有更新。
  const panel = R["git-panel"];
  assert.equal(hasUpdate(panel, undefined), null);
  assert.equal(hasUpdate(panel, { commit: "304c7c7", date: "2026-12-14" }), true, "提交号不一样就算有更新,不比日期");
  assert.equal(hasUpdate(panel, { commit: "ac48316", date: "2026-12-30" }), false);
  // 本地是哪一次提交没记录:无论上游的提交日期在加进仓库之前还是之后,都不判断「可更新」。
  const files = { ...R["file-explorer"], local: { imported: "2026-12-15", base: "0c7c7c7" } };
  assert.equal(files.local.commit, undefined);
  assert.equal(files.local.imported, "2026-12-15");
  // 所基于的提交照仓库文档的记录显示;它只是显示,本地这一份和上游哪一次提交都对不上。
  assert.equal(localText(files, null), "0c7c7c7(2026-12-15 加进仓库)");
  assert.equal(hasUpdate(files, undefined), null);
  assert.equal(hasUpdate(files, { commit: "7e4186c", date: "2026-12-25" }), null, "上游比加进仓库的日期晚也不标「可更新」");
  assert.equal(hasUpdate(files, { commit: "f7c6b2f", date: "2026-12-14" }), null);
  assert.equal(hasUpdate({ ...files, local: {} }, { commit: "f7c6b2f", date: "2026-12-14" }), null);
  // file-explorer 和 file-editor 现在记下了所基于的提交;有汉坊改动也照提交比。
  assert.equal(hasUpdate(R["file-explorer"], { commit: "7e4186c", date: "2026-12-25" }), false);
  assert.equal(hasUpdate(R["file-editor"], { commit: "ac48316", date: "2026-12-30" }), false);
  assert.equal(hasUpdate(R["editor-links"], { commit: "2b4ec19", date: "2026-12-20" }), false);
});

test("本地和上游的写法;上游没查到时没有写法(页面上写「未记录」)", () => {
  assert.equal(localText(R["branch-pr"], "2.6.0"), "v2.6.0");
  assert.equal(localText(R["branch-pr"], null), "v2.6.0");
  assert.equal(localText(R["git-panel"], null), "ac48316(2026-12-30)");
  // 本地改了什么不写进版本,在「mods」页的「汉坊改动」一行显示。
  assert.equal(localText({ ...TAGGED, local: { version: "1.4.0", note: "有本地改动" } }, null), "v1.4.0");
  assert.equal(localText(R["file-explorer"], null), "7e4186c(2026-12-25)");
  assert.equal(localText({ ...R["file-explorer"], local: { imported: "2026-12-15", base: "0c7c7c7" } }, null), "0c7c7c7(2026-12-15 加进仓库)");
  assert.equal(localText({ ...R["file-explorer"], local: {} }, null), null);
  assert.equal(remoteText(R["branch-pr"], { version: "2.6.0" }), "2.6.0");
  assert.equal(remoteText(TAGGED, { tag: "v1.4.0" }), "v1.4.0");
  assert.equal(remoteText(R["editor-links"], { commit: "2b4ec19", date: "2026-12-20" }), "2b4ec19(2026-12-20)");
  assert.equal(remoteText(R["branch-pr"], null), null);
  assert.equal(remoteText(R["branch-pr"], undefined), null);
});

// —— 查 ——
const mk = () => {
  const calls = [];
  const run = async (plan) => {
    calls.push(plan);
    return mk.result.shift();
  };
  run.calls = calls;
  return run;
};
mk.result = [];

test("两条路的命令:先 gh,换 curl 时同一个上游,参数原样交给 exec(不经过 shell)", () => {
  const pr = R["branch-pr"];
  assert.deepEqual(fetchPlan(pr, "gh"), { cmd: "gh", args: ["api", "repos/munza/herdr-mods/contents/branch-pr/mods/branch-pr/mod.json", "--jq", ".content | @base64d"] });
  assert.deepEqual(fetchPlan(pr, "curl"), { cmd: "curl", args: ["-fsSL", "-m", "20", "https://raw.githubusercontent.com/munza/herdr-mods/HEAD/branch-pr/mods/branch-pr/mod.json"] });
  const nvim = TAGGED;
  assert.deepEqual(fetchPlan(nvim, "gh").args, ["api", "repos/owner/x/releases/latest", "--jq", ".tag_name"]);
  assert.deepEqual(fetchPlan(nvim, "curl").args, ["-fsSL", "-m", "20", "https://api.github.com/owner/x/releases/latest"]);
  const diff = R["git-diff"];
  assert.deepEqual(fetchPlan(diff, "gh").args, ["api", "repos/stefanoginella/herdr-powertools/commits?path=packages/git-diff/mods/git-diff&per_page=1", "--jq", ".[0].sha[0:7] + \" \" + .[0].commit.committer.date"]);
  assert.deepEqual(fetchPlan(diff, "curl").args, ["-fsSL", "-m", "20", "https://api.github.com/stefanoginella/herdr-powertools/commits?path=packages/git-diff/mods/git-diff&per_page=1"]);
  for (const r of Object.values(R)) for (const tool of ["gh", "curl"]) assert.equal(fetchPlan(r, tool).cmd, tool);
});

test("读命令的输出:gh 给一行字或原文,curl 给接口的 JSON;看不懂是 null", () => {
  assert.deepEqual(readRemote(R["branch-pr"], '{\n  "version": "2.6.0",\n  "title": "x"\n}'), { version: "2.6.0" });
  assert.deepEqual(readRemote(R["branch-pr"], '{"version":"2.5.0"}'), { version: "2.5.0" });
  for (const bad of ['{"title": "x"}', "404: Not Found", "", null, "{", '{"version": 2}']) assert.equal(readRemote(R["branch-pr"], bad), null);
  assert.deepEqual(readRemote(TAGGED, "v1.4.0\n"), { tag: "v1.4.0" });
  assert.deepEqual(readRemote(TAGGED, '{"tag_name":"v1.4.0"}'), { tag: "v1.4.0" });
  assert.deepEqual(readRemote(TAGGED, '{" message": "Not Found"}'), null);
  assert.deepEqual(readRemote(R["git-diff"], 'ac48316abc 2026-12-30T10:11:12Z\n'), { commit: "ac48316", date: "2026-12-30" });
  assert.deepEqual(readRemote(R["git-diff"], '[{"sha":"ac48316abc","commit":{"committer":{"date":"2026-12-30T10:11:12Z"}}}]'), { commit: "ac48316", date: "2026-12-30" });
  assert.equal(readRemote(R["git-diff"], "[]"), null);
  assert.equal(readRemote(R["git-diff"], "gh: command not found"), null);
});

test("查一个上游:gh 成功就不换 curl;gh 失败(退出码不是 0、跑不起来、输出看不懂)就换 curl;都不行是 null", async () => {
  const pr = R["branch-pr"];
  const ok = { code: 0, stdout: '{"version":"2.6.0"}', stderr: "" };
  let run = mk();
  mk.result = [ok];
  assert.deepEqual(await fetchRemote(pr, run), { version: "2.6.0" });
  assert.deepEqual(run.calls.map((c) => c.cmd), ["gh"]);
  for (const first of [{ code: 1, stdout: "", stderr: "gh: not logged in" }, { code: 127, stdout: "gh: command not found", stderr: "" }, { code: 0, stdout: "404: Not Found", stderr: "" }]) {
    run = mk();
    mk.result = [first, ok];
    assert.deepEqual(await fetchRemote(pr, run), { version: "2.6.0" }, JSON.stringify(first));
    assert.deepEqual(run.calls.map((c) => c.cmd), ["gh", "curl"]);
  }
  // exec 自己抛错(找不到 gh):也换 curl。
  run = mk();
  const seen_ = [];
  assert.deepEqual(
    await fetchRemote(pr, async (plan) => {
      seen_.push(plan.cmd);
      if (plan.cmd === "gh") throw new Error("no such command");
      return ok;
    }),
    { version: "2.6.0" },
  );
  assert.deepEqual(seen_, ["gh", "curl"]);
  run = mk();
  mk.result = [{ code: 7, stdout: "", stderr: "" }, { code: 28, stdout: "", stderr: "" }];
  assert.equal(await fetchRemote(pr, run), null);
  assert.deepEqual(run.calls.map((c) => c.cmd), ["gh", "curl"]);
});

test("一次检查:每个社区 mod 都查一遍,按名字给出结果或 null", async () => {
  const run = async ({ cmd }) => ({ code: cmd === "gh" ? 1 : 0, stdout: "", stderr: "" });
  assert.deepEqual(await checkAll(run), Object.fromEntries(Object.keys(R).map((n) => [n, null])));
  const seen = [];
  const out = await checkAll(async ({ cmd }) => {
    seen.push(cmd);
    return { code: 0, stdout: '{"version":"9.9.9"}', stderr: "" };
  });
  assert.deepEqual(Object.keys(out).toSorted(), Object.keys(R).toSorted());
  assert.deepEqual(out["branch-pr"], { version: "9.9.9" });
  assert.equal(out["git-panel"], null, "一个 version 不是提交号,读不出来");
  // 每个上游都先试 gh;读不出来(退出码 0 但内容不对)再试一次 curl,读不出来的那 7 个也没有查到。
  assert.equal(seen.filter((c) => c === "gh").length, Object.keys(R).length);
  assert.equal(seen.length, Object.keys(R).length * 2 - 3);
  assert.equal(Object.values(out).filter((v) => v).length, 3, "只有写 version 的三个读得出来");
});

// —— 记录(文件)——
test("离上次成功检查过了 24 小时就该再查;没查过、时钟往回拨了,也算", () => {
  const now = 1767225600000;
  assert.equal(DAY, 24 * 60 * 60 * 1000);
  assert.equal(isFresh({ checkedAt: now - 1 }, now), true);
  assert.equal(isFresh({ checkedAt: now - DAY + 1 }, now), true);
  assert.equal(isFresh({ checkedAt: now - DAY }, now), false);
  assert.equal(isFresh({ checkedAt: now - DAY * 3 }, now), false);
  assert.equal(isFresh({ checkedAt: null }, now), false);
  assert.equal(isFresh(null, now), false);
  assert.equal(isFresh({ checkedAt: now + 1000 }, now), false);
});

test("并进原来的记录:查到的顶替旧的并记下时间;没查到的保留上次的结果;一项都没查到时不改上次检查的时间", () => {
  const t0 = 1767225600000;
  const t1 = t0 + DAY;
  const prev = { checkedAt: t0, remote: { "branch-pr": { version: "2.6.0", at: t0 }, "better-icons": { version: "1.0.0", at: t0 } } };
  const next = mergeCheck(prev, { "branch-pr": { version: "2.7.0" }, "better-icons": null }, t1);
  assert.deepEqual(next, { checkedAt: t1, remote: { "branch-pr": { version: "2.7.0", at: t1 }, "better-icons": { version: "1.0.0", at: t0 } } });
  // 一项都没查到:时间不动(下次打开页面还会自动检查),旧结果留着。
  assert.deepEqual(mergeCheck(prev, { "branch-pr": null, "better-icons": null, "git-panel": null }, t1), { ...prev, remote: { ...prev.remote } });
  assert.deepEqual(mergeCheck(prev, {}, t1).checkedAt, t0);
  // 形状不对的结果(文件被改坏、上游换了写法)不收。
  assert.deepEqual(mergeCheck(null, { "branch-pr": { version: 2 }, "git-panel": { tag: "latest" }, "git-diff": { commit: "abc" }, "deck": { version: "1.0.0" } }, t1), { checkedAt: null, remote: {} });
  assert.deepEqual(mergeCheck(null, { "branch-pr": { version: "2.7.0" }, "git-diff": { commit: "abc1234", date: "2026-12-29" } }, t1), {
    checkedAt: t1,
    remote: { "branch-pr": { version: "2.7.0", at: t1 }, "git-diff": { commit: "abc1234", date: "2026-12-29", at: t1 } },
  });
});

test("读记录文件:坏了当没有;名单外的、形状不对的项不收", () => {
  const empty = { checkedAt: null, remote: {} };
  assert.deepEqual(parseRecord(""), empty);
  assert.deepEqual(parseRecord("{"), empty);
  assert.deepEqual(parseRecord("null"), empty);
  assert.deepEqual(parseRecord("[]"), empty);
  assert.deepEqual(parseRecord('{"checkedAt":"yesterday","remote":{}}'), empty);
  const good = { checkedAt: 1767225600000, remote: { "branch-pr": { version: "2.6.0", at: 1 }, "deck": { version: "1.0.0" }, "git-panel": { tag: "?" },"git-panel": { commit: "304c7c7", date: "2026-12-14" } } };
  assert.deepEqual(parseRecord(JSON.stringify(good)), { checkedAt: 1767225600000, remote: { "branch-pr": { version: "2.6.0", at: 1 }, "git-panel": { commit: "304c7c7", date: "2026-12-14" } } });
});

// —— 导出清单 ——
const EXPORT_REPOS = {
  "a-mod": { repo: "owner/one", kind: "version", local: { version: "2.3.0" } },
  "b-mod": { repo: "owner/one", kind: "commit", local: { commit: "304c7c7", date: "2026-12-14" } },
  "c-mod": { repo: "owner/two", kind: "version", local: { version: "1.0.0" } },
  "d-mod": { repo: "owner/two", kind: "commit", local: { imported: "2026-12-15" } },
};
const EXPORT_REMOTE = {
  "a-mod": { version: "2.6.0" },
  "b-mod": { commit: "ac48316", date: "2026-12-30" },
  "c-mod": { version: "1.0.0" },
};
test("导出清单只列可更新的 mod,按来源仓库分组,带上本地版本、上游版本和汉坊改动;比不了的单独列出,和上游一样的两边都不列", () => {
  const text = exportList(EXPORT_REPOS, (name) => EXPORT_REMOTE[name], (name) => (name === "a-mod" ? [["汉化", "界面文字翻译成中文"]] : []), new Date(2027, 0, 1, 20, 5));
  assert.match(text, /共 2 个可更新/);
  assert.match(text, /## owner\/one\(https:\/\/github\.com\/owner\/one\)/);
  const one = text.slice(text.indexOf("## owner/one"), text.indexOf("## owner/two"));
  assert.match(one, /\| a-mod \| v2\.3\.0 \| 2\.6\.0 \| 汉化:界面文字翻译成中文 \|/);
  assert.ok(one.includes("| b-mod | 304c7c7(2026-12-14) | ac48316(2026-12-30) | 无 |"));
  assert.ok(!one.includes("c-mod"));
  assert.match(text, /## 无法判断是否更新[\s\S]*\| d-mod \| 未记录\(2026-12-15 加进仓库\) \| 未查到 \| 无 \|/);
  assert.ok(text.indexOf("## owner/two") < text.indexOf("## 无法判断是否更新"));
});

test("导出清单里写明更新时要保留汉坊改动;汉坊改动里的竖线不破坏表格", () => {
  const text = exportList({ "a-mod": EXPORT_REPOS["a-mod"] }, () => EXPORT_REMOTE["a-mod"], () => [["适配", "图标 a|b"]]);
  assert.doesNotMatch(text, /汉化无/);
  assert.match(text, /\| 适配:图标 a\/b \|/);
  assert.match(text, /更新每个 mod 时,请保留「汉坊改动」一栏写的内容。/);
  assert.match(exportList({ "c-mod": EXPORT_REPOS["c-mod"] }, () => EXPORT_REMOTE["c-mod"]), /现在没有可更新的社区 mod。/);
});
