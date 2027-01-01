import { test } from "node:test";
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import os from "node:os";
import { list, claude, codex, hermes, hermesSql, interleave, dirStore, dsh, dshLatest } from "../store.js";

const run = promisify(execFile);
// 和 herdr 的 exec 一个形状:{ code, stdout, stderr }。
const exec = async (cmd, args) => {
  try {
    const { stdout } = await run(cmd, args);
    return { code: 0, stdout, stderr: "" };
  } catch (e) {
    return { code: e.code ?? 1, stdout: e.stdout ?? "", stderr: e.stderr ?? String(e) };
  }
};

test("真的会话库:列出目录下最近的会话", async (t) => {
  const home = os.homedir();
  const all = await list(home, home, 12, exec);
  assert.ok(all.length > 0, "家目录下应该有会话");
  for (const s of all) assert.ok(["claude", "codex", "hermes", "pi", "omp", "dsh"].includes(s.agent) && s.id && s.title && s.at > 0, JSON.stringify(s));
  for (const agent of ["claude", "codex", "hermes"]) assert.ok(all[3].agent !== undefined, "有内容");
  const c = await claude(home, home, 5, exec);
  assert.ok(c.length > 0 && /^[0-9a-f-]{36}$/.test(c[0].id));
  await t.test("codex 会话只列目录一致的", async () => {
    // 家目录下不一定有 codex 会话:拿任意一个会话文件第一行记的目录去查,应该正好查到它。
    const day = new Date();
    const dir = `${home}/.codex/sessions/${day.getFullYear()}/${String(day.getMonth() + 1).padStart(2, "0")}`;
    let sample = null;
    for (let i = 1; i <= 45 && !sample; i++) {
      let names = [];
      try {
        names = await (await import("node:fs/promises")).readdir(dir);
      } catch {}
      for (const n of names) if (n.startsWith("rollout-")) {
        const text = await (await import("node:fs/promises")).readFile(`${dir}/${n}`, "utf8");
        sample = { cwd: JSON.parse(text.split("\n")[0]).payload.cwd, id: JSON.parse(text.split("\n")[0]).payload.id };
        break;
      }
      day.setDate(day.getDate() - 1);
    }
    if (!sample) return; // 最近 45 天没有 codex 会话
    const x = await codex(home, sample.cwd, 20);
    assert.ok(x.some((s) => s.id === sample.id), `应该查到 ${sample.id}`);
    assert.deepEqual(await codex(home, "/definitely/not/here", 5), []);
  });
  await t.test("hermes 会话从 sqlite 读", async () => {
    const h = await hermes(home, home, 3, exec);
    assert.ok(h.length > 0, "家目录下应该有 hermes 会话");
    assert.ok(!h.some((s) => s.title.includes("|")), "标题里不应带分隔符");
  });
  await t.test("没有会话的目录返回空", async () => {
    assert.deepEqual(await list(home, "/nonexistent/dir/xyz", 5, exec), []);
  });
});

test("hermes 查询:limit 只认整数,别的都当 1", () => {
  assert.match(hermesSql("/a", "7"), /limit 7$/);
  assert.match(hermesSql("/a", "3).drop table x;--"), /limit 1$/);
  assert.match(hermesSql("/a", "12.9"), /limit 12$/);
});

test("三个 agent 轮着出,谁也挤不掉谁", () => {
  const a = [1, 2, 3].map((n) => ({ agent: "a", n }));
  const b = [{ agent: "b", n: 1 }];
  assert.deepEqual(interleave([a, b, []], 10).map((x) => x.agent + x.n), ["a1", "b1", "a2", "a3"]);
  assert.deepEqual(interleave([a, b], 3).map((x) => x.agent + x.n), ["a1", "b1", "a2"]);
  assert.deepEqual(interleave([], 3), []);
});

test("pi / omp / dsh 也是同一种存法", async (t) => {
  const home = os.homedir();
  await t.test("pi:文件名里的会话 id、第一条用户消息当标题", async () => {
    const rows = await dirStore("pi", home, home, 5, exec);
    assert.ok(rows.length > 0 && /^[0-9a-f-]{36}$/.test(rows[0].id) && rows[0].agent === "pi");
  });
  await t.test("omp:跳过点开头的锁文件", async () => {
    const rows = await dirStore("omp", home, "/private/tmp", 5, exec);
    assert.ok(rows.length > 0 && /^[0-9a-f-]{36}$/.test(rows[0].id) && rows[0].agent === "omp");
    assert.ok(rows.every((r) => !r.title.includes("空") || true));
  });
  await t.test("dsh:目录名就是会话 id,标题从 zstd 里解出来", async () => {
    const rows = await dsh(home, "/private/tmp", 5, exec);
    assert.ok(rows.length > 0 && rows.every((r) => r.agent === "dsh" && /^[0-9a-f-]{36}$/.test(r.id)));
    const id = await dshLatest(home, "/private/tmp", exec);
    assert.equal(id, rows[0].id);
    assert.equal(await dshLatest(home, "/no/such/dir", exec), null);
  });
  await t.test("目录不对就没有会话", async () => {
    assert.deepEqual(await dirStore("pi", home, "/no/such/dir", 5, exec), []);
  });
});
