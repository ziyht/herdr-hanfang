// Reading the folder tree, and Git's view of it, for the focused pane's folder.
import { spaces, panes, focused, exec, watchFolder } from "herdr";
import { PER_FOLDER, parseStatus, sortEntries } from "./model.js";
import { leafOf, upPath } from "./fileops.js";

// Each read of a folder is bounded, and the names come back null-separated, so no file name
// can break the list. Adapted from Herdr's shipped Files mod.
// shortcut: needs `sh`, so a Windows machine shows an error; add a PowerShell listing if one is used.
async function directory(path, on) {
  const script = `n=0; for p in "$1"/* "$1"/.[!.]* "$1"/..?*; do [ -e "$p" ] || [ -L "$p" ] || continue; name=\${p##*/}; [ "$name" = .git ] && continue; if [ -d "$p" ]; then kind=d; else kind=f; fi; printf "%s\\0%s\\0" "$kind" "$name"; n=$((n+1)); [ "$n" -gt ${PER_FOLDER} ] && break; done; test -d "$1"`;
  const r = await exec("sh", ["-c", script, "files", path], { on });
  if (r.code !== 0) throw new Error(r.stderr || "Cannot list this folder.");
  const fields = r.stdout.split("\0");
  const out = [];
  for (let i = 0; i + 1 < fields.length; i += 2)
    out.push({ name: fields[i + 1], dir: fields[i] === "d" });
  return out;
}

export const readMethods = {
  // The focused pane's folder. A file or diff tab has no folder of its own, so looking at
  // one keeps the tree where it was instead of jumping back to the space's.
  location() {
    const space = spaces().find((s) => s.active);
    const f = focused();
    const pane = f?.pane ? panes().find((p) => p.pane === f.pane) : null;
    const on =
      f?.pane === null
        ? f.terminal?.includes("/")
          ? f.terminal.split("/")[0]
          : null
        : (space?.machine ?? null);
    const cwd = pane?.cwd || f?.cwd;
    if (!cwd && this.place?.space === space?.id && this.place?.cwd) return this.place;
    return (this.place = { cwd: cwd || space?.folder, on, space: space?.id });
  },

  placeKey() {
    return JSON.stringify(this.location());
  },

  // A folder's own state is kept, so coming back to it is where you left it.
  // The tree shows the focused pane's folder; `lift` is how many folders up from
  // it the person has climbed (hanfang: 返回上一级), so `root` may be above `cwd`.
  // Reads carry readKey, the place and the lift, so one climbed away from is dropped.
  refresh(cx) {
    const { cwd, on } = this.location();
    const key = this.placeKey();
    if (key !== this.key) {
      if (this.key) this.saved.set(this.key, { folders: this.folders, lift: this.lift });
      const kept = this.saved.get(key);
      this.key = key;
      this.lift = kept?.lift ?? 0;
      this.on = on;
      this.entries = new Map();
      this.folders = kept?.folders ?? new Set();
      this.marks = {};
      this.top = null;
      this.treeError = null;
      this.watch(cx);
    }
    this.root = cwd ? (upPath(cwd, this.lift) ?? cwd) : cwd;
    this.readKey = `${key}|${this.lift}`;
    const token = this.readKey;
    if (!cwd || this.loading === token) return;
    this.loading = token;
    cx.notify();
    cx.spawn(async (cx) => {
      try {
        for (const path of ["", ...this.folders]) {
          if (this.readKey !== token) return;
          await this.loadFolder(path, this.root, on, token);
        }
        await this.loadMarks(this.root, on, token);
        if (this.readKey === token) this.treeError = null;
      } catch (e) {
        if (this.readKey === token) this.treeError = e.message ?? String(e);
      } finally {
        if (this.loading === token) this.loading = null;
        cx.notify();
      }
    });
  },

  async loadFolder(path, root, on, token) {
    const list = await directory(path ? `${root}/${path}` : root, on);
    if (this.readKey !== token) return;
    this.entries.set(path, sortEntries(list));
  },

  // Writes nothing under .git, or the folder watch would see its own read and refresh again.
  async loadMarks(root, on, token) {
    const top = await exec("git", ["rev-parse", "--show-toplevel"], { cwd: root, on }).catch(
      () => null,
    );
    if (this.readKey !== token) return;
    if (top?.code !== 0) {
      this.top = null;
      this.marks = {};
      return;
    }
    const status = await exec(
      "git",
      [
        "--no-optional-locks",
        "-c",
        "core.fsmonitor=false",
        "status",
        "--porcelain=v1",
        "-z",
        "--no-renames",
        "--untracked-files=all",
      ],
      { cwd: root, on },
    ).catch(() => null);
    if (this.readKey !== token) return;
    this.top = top.stdout.trim();
    if (status?.code === 0) this.marks = parseStatus(status.stdout, this.top);
  },

  // A local folder says when it changes; another machine's is read on the timer alone.
  watch(cx) {
    const { root, on, key } = this;
    if (on || !root || this.watched === key) return;
    this.watched = key;
    cx.spawn(async (cx) => {
      try {
        while (this.key === key) {
          await watchFolder(root);
          if (this.key === key) this.refresh(cx);
        }
      } catch {
        // No watcher here: the timer still refreshes.
      }
      if (this.watched === key) this.watched = null;
    });
  },

  toggleFolder(path, cx) {
    if (!this.folders.delete(path)) {
      this.folders.add(path);
      const token = this.readKey;
      cx.spawn(async (cx) => {
        try {
          await this.loadFolder(path, this.root, this.on, token);
        } catch (e) {
          if (this.readKey === token) this.treeError = e.message ?? String(e);
        }
        cx.notify();
      });
    }
    cx.notify();
  },

  // 返回上一级: the folder on show becomes the one above, with the folder just
  // left open under it. The pane's own folder is kept (`location`), so the
  // next change of place starts again from there.
  ascend(cx) {
    const parent = upPath(this.root, 1);
    if (!parent) return;
    this.lift = (this.lift ?? 0) + 1;
    this.folders = new Set([leafOf(this.root)]);
    this.entries = new Map();
    this.marks = {};
    this.top = null;
    this.treeError = null;
    // A read of the folder left is no answer to this one.
    this.loading = null;
    this.refresh(cx);
  },
};
