// The shell lines of files/fileops.js, run for real on a scratch folder.
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, mkdirSync, writeFileSync, existsSync, readFileSync, symlinkSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  inside, joinPath, leafOf, dirOf, upPath, nameProblem, pasteRequest, buildRequest, opCommand, opFailure, foldersToReveal, pruneFolders,
} from "../files/fileops.js";

const scratch = () => mkdtempSync(join(tmpdir(), "hanfang-files-"));
const touch = (root, name, text = name) => {
  const path = join(root, name);
  mkdirSync(dirOf(path), { recursive: true });
  writeFileSync(path, text);
  return path;
};
const run = (request, hasTrash = false) => {
  const { cmd, args } = opCommand(request, hasTrash);
  const r = spawnSync(cmd, args, { encoding: "utf8" });
  return { code: r.status, stdout: r.stdout, stderr: r.stderr };
};
const all = (root, path = "") =>
  spawnSync("sh", ["-c", `cd "$1" && find . -type f -o -type l | LC_ALL=C sort`, "sh", join(root, path)], {
    encoding: "utf8",
  }).stdout.trim().split("\n").filter(Boolean);

test("paths: joining, splitting, going up, and what is inside what", () => {
  assert.equal(joinPath("/Users/me/proj/", "a"), "/Users/me/proj/a");
  assert.equal(joinPath("/", "a"), "/a");
  assert.equal(leafOf("/a/b/c.txt"), "c.txt");
  assert.equal(dirOf("/a/b/c.txt"), "/a/b");
  assert.equal(dirOf("/a"), "/");
  assert.equal(upPath("/a/b/c"), "/a/b");
  assert.equal(upPath("/a/b/c", 2), "/a");
  assert.equal(upPath("/a/b/c", 9), "/");
  assert.equal(upPath("/", 1), null);
  assert.equal(upPath("/a"), "/");
  assert.ok(inside("/a/b", "/a"));
  assert.ok(inside("/a", "/a"));
  assert.ok(!inside("/ab", "/a"));
  assert.ok(inside("/x", "/"));
});

test("a name must be something, without a slash, and not . or ..", () => {
  assert.equal(nameProblem("新建 文件夹.txt"), null);
  assert.ok(nameProblem(""));
  assert.ok(nameProblem("   "));
  assert.ok(nameProblem("a/b"));
  assert.ok(nameProblem("."));
  assert.ok(nameProblem(".."));
  // Quotes, spaces and shell signs are a name, not shell text.
  assert.equal(nameProblem(`it's $(rm -rf) "x"`), null);
});

test("new folder and new file: made, and never over what is there", () => {
  const root = scratch();
  const on = null;
  assert.equal(buildRequest({ op: "mkdir", on, dir: root }, "").problem, "请输入一个名字。");
  const made = buildRequest({ op: "mkdir", on, dir: root }, "a folder");
  assert.deepEqual(made.request.paths, [join(root, "a folder")]);
  assert.equal(opFailure(made.request, run(made.request)), null);
  assert.ok(existsSync(join(root, "a folder")));
  assert.equal(opFailure(made.request, run(made.request)), "「a folder」已经存在，没有覆盖。");

  const file = buildRequest({ op: "mkfile", on, dir: root }, "new.txt").request;
  assert.equal(opFailure(file, run(file)), null);
  assert.equal(readFileSync(join(root, "new.txt"), "utf8"), "");
  touch(root, "kept.txt", "mine");
  const kept = buildRequest({ op: "mkfile", on, dir: root }, "kept.txt").request;
  assert.equal(opFailure(kept, run(kept)), "「kept.txt」已经存在，没有覆盖。");
  assert.equal(readFileSync(join(root, "kept.txt"), "utf8"), "mine");

  // A name with shell signs in it stays a name.
  const odd = buildRequest({ op: "mkdir", on, dir: root }, "a; touch pwned").request;
  assert.equal(opFailure(odd, run(odd)), null);
  assert.ok(existsSync(join(root, "a; touch pwned")));
  assert.ok(!existsSync(join(root, "pwned")));
  rmSync(root, { recursive: true, force: true });
});

test("rename: a file or a folder takes its new name, an empty new name keeps the old one", () => {
  const root = scratch();
  const file = touch(root, "old.txt", "text");
  const renamed = buildRequest({ op: "rename", on: null, src: file }, "new.txt").request;
  assert.equal(opFailure(renamed, run(renamed)), null);
  assert.deepEqual(all(root), ["./new.txt"]);
  assert.equal(readFileSync(join(root, "new.txt"), "utf8"), "text");

  touch(root, "other.txt");
  const clash = buildRequest({ op: "rename", on: null, src: join(root, "new.txt") }, "other.txt");
  assert.equal(opFailure(clash.request, run(clash.request)), "「other.txt」已经存在，没有覆盖。");
  assert.equal(buildRequest({ op: "rename", on: null, src: join(root, "new.txt") }, "new.txt").problem, "名字没有变。");

  mkdirSync(join(root, "folder"));
  const folder = buildRequest({ op: "rename", on: null, dir: root, src: join(root, "folder") }, "文件夹").request;
  assert.equal(opFailure(folder, run(folder)), null);
  assert.ok(existsSync(join(root, "文件夹")));

  const gone = buildRequest({ op: "rename", on: null, src: join(root, "nope") }, "x").request;
  assert.equal(opFailure(gone, run(gone)), "「nope」不存在，可能已经被移动或删除。");
  rmSync(root, { recursive: true, force: true });
});

test("paste: copy and cut, into a folder, without covering, and never into itself", () => {
  const root = scratch();
  touch(root, "src/a.txt", "a");
  touch(root, "src/deep/b.txt", "b");
  const src = join(root, "src");
  mkdirSync(join(root, "away"));

  const copied = pasteRequest({ op: "copy", path: src, on: null }, join(root, "away"), null);
  assert.equal(opFailure(copied.request, run(copied.request)), null);
  assert.deepEqual(all(root, "away/src"), ["./a.txt", "./deep/b.txt"]);
  assert.ok(existsSync(join(src, "a.txt")), "a copy leaves the original");
  assert.equal(copied.request.reveal, join(root, "away/src"));
  // The same name in another folder: the shell says so, and nothing is overwritten.
  assert.equal(opFailure({ op: "copy", paths: [src, join(root, "away/src")] }, run({ op: "copy", paths: [src, join(root, "away/src")] })), "「src」已经存在，没有覆盖。");
  assert.deepEqual(all(root, "away"), ["./src/a.txt", "./src/deep/b.txt"]);
  assert.equal(pasteRequest({ op: "copy", path: src, on: null }, join(src, "deep"), null).problem, "不能把文件夹放到它自己里面。");

  const moved = pasteRequest({ op: "cut", path: join(root, "away/src"), on: null }, join(root, "elsewhere"), null);
  mkdirSync(join(root, "elsewhere"));
  assert.equal(moved.request.op, "move");
  assert.equal(opFailure(moved.request, run(moved.request)), null);
  assert.ok(!existsSync(join(root, "away/src")));
  assert.deepEqual(all(root, "elsewhere/src"), ["./a.txt", "./deep/b.txt"]);

  assert.equal(pasteRequest({ op: "cut", path: src, on: null }, join(src, "deep"), null).problem, "不能把文件夹放到它自己里面。");
  assert.equal(pasteRequest({ op: "copy", path: src, on: null }, join(src, "deep"), null).problem, "不能把文件夹放到它自己里面。");
  assert.equal(pasteRequest(null, src, null).problem, "没有可以粘贴的内容。");
  assert.equal(pasteRequest({ op: "copy", path: src, on: "box" }, src, null).problem, "复制的内容在另一台机器上，不能粘贴到这里。");
  assert.ok(pasteRequest({ op: "cut", path: join(root, "elsewhere/src"), on: "box" }, "/tmp", "box").request, "the same other machine pastes");
  rmSync(root, { recursive: true, force: true });
});

test("trash: gone from its folder, with the trash command when there is one", () => {
  const root = scratch();
  const file = touch(root, "a/b.txt");
  const folder = buildRequest({ op: "trash", on: null, src: join(root, "a") }).request;
  assert.deepEqual(opCommand(folder, true).args.slice(3), [folder.paths[0], "1"]);
  assert.deepEqual(opCommand(folder, false).args.slice(3), [folder.paths[0], "0"]);
  assert.equal(folder.reveal, root);
  assert.equal(opFailure(folder, run(folder, false)), null);
  assert.ok(!existsSync(file));
  assert.equal(opFailure(folder, run(folder, false)), "「a」不存在，可能已经被移动或删除。");
  rmSync(root, { recursive: true, force: true });
});

test("a broken link counts as a file that is there", () => {
  const root = scratch();
  symlinkSync(join(root, "nowhere"), join(root, "link"));
  const made = buildRequest({ op: "mkfile", on: null, dir: root }, "link").request;
  assert.equal(opFailure(made, run(made)), "「link」已经存在，没有覆盖。");
  rmSync(root, { recursive: true, force: true });
});

test("reveal lists the folders to open from the root down to the thing's own folder", () => {
  assert.deepEqual(foldersToReveal("/r", "/r/a/b/c"), ["a", "a/b"]);
  assert.deepEqual(foldersToReveal("/r", "/r/a"), []);
  assert.deepEqual(foldersToReveal("/r", "/r"), []);
  assert.deepEqual(foldersToReveal("/r", "/elsewhere/a"), []);
  assert.deepEqual(foldersToReveal(null, "/r/a"), []);
});

test("open folders: followed to a new name, dropped when they are gone", () => {
  const open = new Set(["a", "a/b", "a-b/c", "keep"]);
  const root = "/r";
  assert.deepEqual(
    [...pruneFolders(open, "/r", { op: "rename", paths: ["/r/a", "/r/z"] })].sort(),
    ["a-b/c", "keep", "z", "z/b"],
  );
  assert.deepEqual([...pruneFolders(open, "/r", { op: "trash", paths: ["/r/a"] })].sort(), ["a-b/c", "keep"]);
  assert.deepEqual([...pruneFolders(open, "/r", { op: "move", paths: ["/r/a", "/elsewhere"] })].sort(), ["a-b/c", "keep"]);
  assert.equal(pruneFolders(open, "/r", { op: "rename", paths: ["/r/a", "/r/z"] }, true), open, "nothing changed when it failed");
  assert.equal(pruneFolders(open, "/r", { op: "mkdir", paths: ["/r/a"] }), open);
  assert.deepEqual([...pruneFolders(new Set(["a", "a/b"]), "/", { op: "rename", paths: ["/a", "/z"] })].sort(), ["z", "z/b"]);
});
