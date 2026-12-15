// Creating, copying, cutting, pasting, renaming and removing, as the menu offers them.
// The menu and the dialogs are short-lived copies of this mod, so they only ask:
// shared "hanfang-files.run" carries the request to the sidebar copy, which runs it
// on the right machine and shows the result. The rules and the shell lines are in
// files/fileops.js.
import { exec, notify, openOverlay, setShared, shared } from "herdr";
import {
  TRASH_PROBE,
  dirOf,
  foldersToReveal,
  leafOf,
  opCommand,
  opFailure,
  pasteRequest,
  pruneFolders,
} from "../files/fileops.js";

export const CLIPBOARD = "hanfang-files.clipboard";
const RUN = "hanfang-files.run";
const TRASH = "hanfang-files.trash";

const DONE = {
  mkdir: (name) => `已新建文件夹「${name}」。`,
  mkfile: (name) => `已新建文件「${name}」。`,
  rename: (name) => `已改名为「${name}」。`,
  copy: (name) => `已复制「${name}」。`,
  move: (name) => `已移动「${name}」。`,
};

const nextNumber = (key) => (shared(key)?.n ?? 0) + 1;

// What was copied or cut: {op, path, on}, or null. Only for the machine it is on.
export const clipboardOn = (on) => {
  const clip = shared(CLIPBOARD);
  return clip?.path && (clip.on ?? null) === (on ?? null) ? clip : null;
};

export const opsMethods = {
  // The menu's own group. Something new, or a paste, goes into the folder a right-click
  // names: a folder row is its inside, a file row the folder it is in, the blank
  // space under the tree the folder on show.
  fileOpItems(target) {
    const on = target.on ?? null;
    const dir = target.dir || target.blank ? target.path : dirOf(target.path);
    const made = (op, label) => ({
      id: op,
      label,
      run: () => this.openOpsDialog({ kind: "input", title: label, okLabel: "新建", spec: { op, on, dir } }),
    });
    const items = [
      {
        id: "paste",
        label: "粘贴",
        disabled: !clipboardOn(on),
        run: () => this.paste(dir, on),
      },
      { ...made("mkdir", "新建文件夹"), divided: true },
      made("mkfile", "新建文件"),
    ];
    if (target.blank) return items;
    const name = leafOf(target.path);
    return [
      ...items,
      { id: "cut", label: "剪切", divided: true, run: () => this.markClipboard("cut", target) },
      { id: "copy", label: "复制", run: () => this.markClipboard("copy", target) },
      {
        id: "rename",
        label: "重命名",
        run: () =>
          this.openOpsDialog({
            kind: "input",
            title: "重命名",
            okLabel: "改名",
            value: name,
            spec: { op: "rename", on, src: target.path },
          }),
      },
      {
        id: "trash",
        label: "移到废纸篓",
        run: () =>
          this.openOpsDialog({
            kind: "confirm",
            title: "移到废纸篓",
            detail: `把「${name}」移到废纸篓？`,
            okLabel: "移到废纸篓",
            request: { op: "trash", on, paths: [target.path], reveal: dir },
          }),
      },
    ];
  },

  markClipboard(op, target) {
    setShared(CLIPBOARD, { op, path: target.path, on: target.on ?? null });
  },

  paste(dir, on) {
    const { problem, request } = pasteRequest(shared(CLIPBOARD), dir, on);
    if (problem) notify({ title: "没有粘贴", body: problem, level: "warning" });
    else this.submitOp(request);
  },

  openOpsDialog(dialog) {
    openOverlay({ mod: "hanfang-files", kind: "dialog", width: 420, props: { mode: "dialog", dialog } });
  },

  // The sidebar copy is the one that runs it (see runOps).
  submitOp(request) {
    setShared(RUN, { n: nextNumber(RUN), request });
  },

  // Runs what the menu or a dialog asked for, once. Returns whether it started.
  runOps(cx) {
    const queued = shared(RUN);
    if (!queued?.request || queued.n === this.ranOps) return false;
    this.ranOps = queued.n;
    const request = queued.request;
    const on = request.on ?? null;
    cx.spawn(async () => {
      // Trash only where this machine can; elsewhere the same click erases.
      let hasTrash = false;
      if (request.op === "trash") {
        const known = shared(TRASH);
        if (known && (known.on ?? null) === on) hasTrash = Boolean(known.has);
        else {
          const probe = await exec("sh", ["-c", TRASH_PROBE], { on }).catch(() => null);
          hasTrash = probe?.code === 0;
          setShared(TRASH, { on, has: hasTrash });
        }
      }
      const { cmd, args } = opCommand(request, hasTrash);
      const result = await exec(cmd, args, { on }).catch((e) => ({ code: -1, stderr: String(e) }));
      const problem = opFailure(request, result);
      const name = leafOf(request.paths.at(-1));
      if (problem) notify({ title: "没有完成", body: problem, level: "error" });
      else {
        // What was moved is no longer waiting to be pasted.
        if (request.op === "move") setShared(CLIPBOARD, null);
        const said =
          request.op === "trash"
            ? hasTrash
              ? `已把「${name}」移到废纸篓。`
              : `已删除「${name}」：这台机器没有废纸篓。`
            : DONE[request.op]?.(name);
        if (said) notify({ title: "文件操作", body: said, level: "success" });
      }
      // And the tree shows the result: what was made or moved to is in view, and a
      // folder that left under another name is no longer tried.
      this.folders = pruneFolders(this.folders, this.root, request, problem);
      if (!problem) for (const folder of foldersToReveal(this.root, request.reveal)) this.folders.add(folder);
      if (this.loading === this.readKey) this.loading = null;
      this.refresh(cx);
    });
    return true;
  },
};
