import { test } from "node:test";
import assert from "node:assert/strict";
import { parseLabel, commandFor, kindOf, reconcile, LABEL, CLAIM_MS, sent, dshUnlabelled, appOf } from "../core.js";
import { claudeSlug, claudeTitle, codexMeta, codexTitle, clean, clip, ago, padSlug, messageTitle, dshTitle } from "../sessions.js";

const ID = "0f91622b-3f1a-43ee-a571-ae807299517a";
const agent = (address, extra = {}) => ({ address, agent: "claude-code", pid: 100, labels: { [LABEL]: `claude:${ID}` }, ...extra });
const shell = (address, extra = {}) => ({ address, agent: "zsh", pid: 200, labels: { [LABEL]: `claude:${ID}` }, ...extra });

test("标签:只认形状合法的 id,别的 agent 也不认", () => {
  assert.deepEqual(parseLabel(`claude:${ID}`), { agent: "claude", id: ID });
  assert.equal(parseLabel("claude:1; rm -rf ~"), null);
  assert.equal(parseLabel("vim:12345678"), null);
  assert.equal(parseLabel(undefined), null);
  assert.equal(commandFor({ agent: "codex", id: ID }), `codex resume ${ID}`);
  assert.equal(commandFor({ agent: "claude", id: "x" }), null);
});

test("终端里跑的是什么", () => {
  assert.equal(kindOf({ agent: "zsh" }), "shell");
  assert.equal(kindOf({ agent: "claude-code" }), "agent");
  assert.equal(kindOf({ agent: "nvim" }), "other");
  assert.equal(kindOf({ agent: null, foreground: { argv: ["nvim"] } }), "other");
  assert.equal(kindOf({ agent: null }), "shell");
  // core 重建出来的终端:agent 空了,前台是登录 shell。
  assert.equal(kindOf({ agent: null, foreground: { argv: ["/bin/zsh", "-l"] }, argv: ["/bin/zsh", "-l"] }), "shell");
  assert.equal(kindOf({ agent: null, foreground: { argv: ["/usr/local/bin/nvim"] } }), "other");
});

test("agent 在跑:记下会话和 shell 的 pid", () => {
  const r = reconcile([agent("t1")], {});
  assert.deepEqual(r.live.t1, { key: { agent: "claude", id: ID }, pid: 100 });
  assert.equal(r.changed, true);
  assert.deepEqual(r.resume, []);
  const again = reconcile([agent("t1")], r.live);
  assert.equal(again.changed, false);
});

test("回到 shell:pid 没变是用户自己退出的,不恢复", () => {
  const r = reconcile([shell("t1")], { t1: { key: { agent: "claude", id: ID }, pid: 200 } });
  assert.deepEqual(r.resume, []);
  assert.deepEqual(r.live, {});
});

test("回到 shell:pid 变了是终端被重建,要恢复", () => {
  const r = reconcile([shell("t1")], { t1: { key: { agent: "claude", id: ID }, pid: 100 } });
  assert.deepEqual(r.resume, [{ terminal: "t1", key: { agent: "claude", id: ID } }]);
  // 记录还在,但打上认领时间:恢复期间不会再触发,也不会再出现在待恢复名单里。
  const claimed = { t1: { key: { agent: "claude", id: ID }, pid: 100, claimed: 1000 } };
  assert.equal(r.changed, true);
  assert.deepEqual(reconcile([shell("t1")], claimed, 1000 + CLAIM_MS - 1).resume, []);
  // 认领太久没结果(比如 app 在恢复途中重启了):再试一次。
  assert.deepEqual(reconcile([shell("t1")], claimed, 1000 + CLAIM_MS + 1).resume, [{ terminal: "t1", key: { agent: "claude", id: ID } }]);
  // core 重建途中终端的 pid 是空的:看不清,记录留着,等新 shell 出来再说。
  const lost = { address: "t1", agent: null, pid: null, labels: { [LABEL]: `claude:${ID}` } };
  const kept = reconcile([lost], { t1: { key: { agent: "claude", id: ID }, pid: 100 } });
  assert.deepEqual(kept.resume, []);
  assert.deepEqual(kept.live, { t1: { key: { agent: "claude", id: ID }, pid: 100 } });
  // 恢复成功/放弃后记录被删掉,之后就是普通的 shell。
  assert.deepEqual(reconcile([shell("t1")], {}, 9999).resume, []);
});

test("没有会话标签、或前台是别的程序:不动", () => {
  assert.deepEqual(reconcile([{ address: "t1", agent: "zsh", pid: 1 }], { t1: { key: { agent: "claude", id: ID }, pid: 1 } }).live, {});
  const other = { address: "t1", agent: "nvim", pid: 50, labels: { [LABEL]: `claude:${ID}` } };
  assert.deepEqual(reconcile([other], { t1: { key: { agent: "claude", id: ID }, pid: 50 } }).live, { t1: { key: { agent: "claude", id: ID }, pid: 50 } });
});

test("标签是旧 agent 的(终端里现在跑着别的 agent):作废,不恢复", () => {
  const now = { ...agent("t1"), agent: "codex", status: { app: "codex" } };
  assert.deepEqual(reconcile([now], {}).live, {});
  assert.deepEqual(reconcile([now], { t1: { key: { agent: "claude", id: ID }, pid: 5 } }).live, {});
});

test("远程机器的终端不管(命令和会话库都在那边)", () => {
  const r = reconcile([shell("box/t1")], { "box/t1": { key: { agent: "claude", id: ID }, pid: 100 } });
  assert.deepEqual(r.resume, []);
  assert.deepEqual(r.live, {});
});

test("会话文件解析", () => {
  assert.equal(claudeSlug("/Users/z/a.b/c"), "-Users-z-a-b-c");
  const claude = [
    '{"type":"mode","sessionId":"x"}',
    '{"type":"user","isMeta":true,"message":{"role":"user","content":"<local-command-caveat>"}',
    '{"type":"user","isSidechain":true,"message":{"role":"user","content":"子 agent 的话"}}'.replace('"}}', '"}'),
    JSON.stringify({ type: "user", message: { role: "user", content: [{ type: "text", text: "  试试这个\n kubeconfig " }] } }),
  ].join("\n");
  assert.equal(claudeTitle(claude), "试试这个 kubeconfig");
  assert.equal(claudeTitle('{"type":"user","message":{"role":"user","content":"<task>内部</task>"}}'), "");

  const meta = JSON.stringify({ type: "session_meta", payload: { id: ID, cwd: "/Users/z", source: "cli" } });
  assert.deepEqual(codexMeta(meta), { id: ID, cwd: "/Users/z", sub: false });
  assert.equal(codexMeta("not json"), null);
  const codex = [
    meta,
    JSON.stringify({ type: "response_item", payload: { type: "message", role: "user", content: [{ type: "input_text", text: "<environment_context>x" }] } }),
    JSON.stringify({ type: "response_item", payload: { type: "message", role: "user", content: [{ type: "input_text", text: "阿里云的集群访问不了了" }] } }),
  ].join("\n");
  assert.equal(codexTitle(codex), "阿里云的集群访问不了了");
  assert.equal(clean("<turn_aborted>"), "");
  assert.equal(clip("abcdefghij", 5), "abcd…");
  assert.equal(ago(0, 5000), "刚刚");
  assert.equal(ago(0, 3600 * 1000 * 5), "5 小时前");
});
import { claudeTitle as _t } from "../sessions.js";
test("标题跳过系统注入的消息", () => {
  const line = (c) => JSON.stringify({ type: "user", message: { role: "user", content: c } });
  assert.equal(_t([line("[Conversation context carried over from an earlier session]"), line("真正的问题")].join("\n")), "真正的问题");
  assert.equal(_t(line("[Request interrupted]")), "");
});

test("回到 shell 时标签换了别的会话(或 agent):不恢复", () => {
  const other = { ...shell("t1"), labels: { [LABEL]: "claude:22222222-2222-4333-8444-555555555555" } };
  assert.deepEqual(reconcile([other], { t1: { key: { agent: "claude", id: ID }, pid: 100 } }).resume, []);
});

test("hc send 成没成功看 stdout,退出码不可靠", () => {
  assert.equal(sent({ code: 0, stdout: '{"started":null,"status":null,"turn":0}' }), true);
  assert.equal(sent({ code: 0, stdout: '{"error":{"kind":"unavailable","message":"t3m is lost"}}' }), false);
  assert.equal(sent({ code: 1, stdout: '{"started":null}' }), false);
  assert.equal(sent({ code: 0, stdout: "" }), false);
  assert.equal(sent(null), false);
});

test("dsh-tui 没有标签时才补,同目录有两个以上就不猜", () => {
  const ID2 = "938b6060-f493-4c71-a222-7e435d300333";
  const dshT = (address, cwd, labels = {}) => ({ address, cwd, pid: 7, foreground: { argv: ["node", "dsh-tui"] }, agent: "dsh-tui", status: { app: "dsh-tui", state: "idle" }, labels });
  assert.deepEqual(dshUnlabelled([dshT("t1", "/a")]).map((x) => x.address), ["t1"]);
  assert.deepEqual(dshUnlabelled([dshT("t1", "/a"), dshT("t2", "/a")]), [], "同目录两个:分不清");
  assert.deepEqual(dshUnlabelled([dshT("t1", "/a"), dshT("t2", "/b")]).map((x) => x.address), ["t1", "t2"]);
  assert.deepEqual(dshUnlabelled([dshT("t1", "/a", { [LABEL]: `dsh:${ID2}` })]), [], "已经有 dsh 标签");
  assert.deepEqual(dshUnlabelled([dshT("t1", "/a", { [LABEL]: `claude:${ID}` })]).map((x) => x.address), ["t1"], "标签是别的 agent 的:要换");
  assert.deepEqual(dshUnlabelled([dshT("zw/t1", "/a")]), [], "远程的不管");
  assert.equal(commandFor({ agent: "dsh", id: ID2 }), `dsh-tui --resume ${ID2}`);
  assert.equal(commandFor({ agent: "pi", id: ID }), `pi --session ${ID}`);
  assert.equal(commandFor({ agent: "omp", id: ID }), `omp --resume ${ID}`);
  assert.equal(kindOf(dshT("t1", "/a")), "agent");
  assert.equal(appOf(dshT("t1", "/a")), "dsh");
  // 真实数据里 agent 是空的,只有 status.app = dsh-tui、前台是 node。
  const real = { address: "t40", cwd: "/private/tmp", pid: 1, agent: null, foreground: { argv: ["node", "/x/dsh-tui"] }, status: { app: "dsh-tui" } };
  assert.deepEqual(dshUnlabelled([{ ...real, status: "done", report: { app: "dsh-tui", state: "done" } }]).map((x) => x.address), ["t40"], "app 里的形状:status 是字符串,上报在 report");
  assert.equal(kindOf(real), "agent");
  assert.deepEqual(dshUnlabelled([real]).map((x) => x.address), ["t40"]);
});

test("pi / omp / dsh 的会话标题", () => {
  assert.equal(padSlug("/Users/a/b-c"), "--Users-a-b-c--"); assert.equal(padSlug("/private/tmp"), "--private-tmp--");
  assert.equal(messageTitle('{"type":"session","id":"x"}\n{"type":"message","message":{"role":"user","content":[{"type":"text","text":"帮我看看这个报错"}]}}'), "帮我看看这个报错");
  assert.equal(messageTitle('{"type":"message","message":{"role":"assistant","content":[{"type":"text","text":"好的"}]}}'), "");
  assert.equal(dshTitle('{"role":"user","source":{"kind":"system"},"content":[{"type":"text","text":"<system>"}]}\n{"role":"user","source":{"kind":"user"},"content":[{"type":"text","text":"你好"}]}'), "你好");
});
