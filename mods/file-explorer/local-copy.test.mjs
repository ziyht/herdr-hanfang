import test from "node:test";
import assert from "node:assert/strict";
import { events, functionsFrom, view } from "../../../../docs/tests/mod-view.mjs";

const source = name => new URL(`./${name}.js`, import.meta.url);
const file = { root: "/", on: "remote", path: "work/It's a file.pdf", dir: false, project: "/work", repo: "/work" };
const path = "/" + file.path;

// Run the menu, request channel and desktop launcher with a simulated local filesystem.
async function setup(menu = file, platform = "macos", probe = () => ({ code: 0 })) {
  const calls = [], state = new Map();
  const host = {
    window: () => ({ platform }), settings: () => ({}), appHome: () => "/config",
    readTextFile: async () => null, config: () => [], labels: { macos: "在 Finder 中显示" },
    shared: key => state.get(key), setShared: (key, value) => state.set(key, value),
    async exec(cmd, args, options) {
      calls.push([cmd, ...args, options?.on]);
      return cmd === "/bin/test" ? probe() : { code: 0 };
    },
  };
  const external = functionsFrom(source("external-apps"), { ...host }, ["choices", "open", "load", "isReveal"]);
  const ops = functionsFrom(source("ops"), { ...host, external }, [
    "under", "base", "parent", "canTrash", "canShare", "trashName", "request", "take", "perform", "hasLocalCopy",
  ]);
  const services = { ops, external, props: () => ({ menu }), ScrollHandle: { new() {} } };
  const popup = view(source("menu"), services);
  const { rows } = functionsFrom(source("menu"), services, ["rows"]);
  const { cx, settle } = events();
  popup.init({ ...cx, focus_handle: () => ({ focus() {} }) });
  await settle();
  const list = Array.from(rows(menu, popup.apps, false, popup.localCopy));
  const choose = label => { list.find(r => r.label === label).act(); return ops.take(); };
  return { calls, labels: list.map(r => r.label ?? r.section), choose, perform: ops.perform };
}

test("a remote file offers just the two desktop actions for its local copy on the Mac", async () => {
  const { calls, labels, choose, perform } = await setup();
  const check = ["/bin/test", "-f", path, undefined];
  assert.deepEqual(calls, [check]);
  assert.deepEqual(labels.slice(-4), ["永久删除……", "这台 Mac 上的本地副本", "用默认应用打开", "在 Finder 中显示"]);
  assert.equal(choose("创建副本").on, "remote");
  for (const label of ["用默认应用打开", "在 Finder 中显示"]) {
    const request = choose(label);
    assert.equal(request.on, null);
    assert.equal(request.repo, undefined);
    assert.equal((await perform(request)).error, undefined);
  }
  assert.deepEqual(calls, [check, check, ["open", path, undefined], check, ["open", "-R", path, undefined]]);
});

test("no actions after a failed check and no launch if the local file disappears", async () => {
  for (const probe of [() => ({ code: 1 }), () => { throw new Error("timeout"); }]) {
    const { labels } = await setup(file, "macos", probe);
    assert.equal(labels.at(-1), "永久删除……");
  }
  let present = true;
  const { calls, choose, perform } = await setup(file, "macos", () => ({ code: present ? 0 : 1 }));
  present = false;
  assert.equal((await perform(choose("在 Finder 中显示"))).title, "本地副本不可用");
  assert.ok(calls.every(([cmd]) => cmd === "/bin/test"));
});

test("only single remote files at absolute paths on a Mac trigger a local check", async () => {
  for (const changes of [{ dir: true }, { path: null }, { paths: ["x", "y"] }, { root: "relative" }, { path: "../outside" }]) {
    assert.deepEqual((await setup({ ...file, ...changes })).calls, []);
  }
  for (const platform of ["linux", "windows"]) assert.deepEqual((await setup(file, platform)).calls, []);
  const local = await setup({ ...file, on: null });
  assert.deepEqual(local.calls, []);
  assert.ok(local.labels.includes("用默认应用打开"));
  assert.ok(!local.labels.includes("这台 Mac 上的本地副本"));
});
