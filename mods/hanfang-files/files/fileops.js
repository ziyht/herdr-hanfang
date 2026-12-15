// Creating, copying, moving and removing a file or folder. Pure: no herdr import, so
// the tests run the very same shell lines on a scratch folder with plain node.
// Every path that crosses the functions below is absolute and has no trailing slash
// (the root "/" is the one exception); every name comes from the person, so it is
// checked here and reaches the shell as a positional argument, never as shell text.

export const OPS = ["mkdir", "mkfile", "rename", "copy", "move", "trash"];

// The exit codes the lines below use to say what went wrong.
const GONE = 4;
export const EXISTS = 3;

const SCRIPTS = {
  // `-L` too: a broken link is a file to the person, though `-e` says otherwise.
  mkdir: '[ -e "$1" ] || [ -L "$1" ] && exit 3; mkdir -- "$1"',
  mkfile: '[ -e "$1" ] || [ -L "$1" ] && exit 3; set -C; : > "$1"',
  rename: '[ ! -e "$1" ] && [ ! -L "$1" ] && exit 4; [ -e "$2" ] || [ -L "$2" ] && exit 3; mv -- "$1" "$2"',
  copy: '[ ! -e "$1" ] && [ ! -L "$1" ] && exit 4; [ -e "$2" ] || [ -L "$2" ] && exit 3; cp -R -p -- "$1" "$2"',
  move: '[ ! -e "$1" ] && [ ! -L "$1" ] && exit 4; [ -e "$2" ] || [ -L "$2" ] && exit 3; mv -- "$1" "$2"',
  // The second argument says whether this machine has a trash command (1) or not.
  trash:
    '[ ! -e "$1" ] && [ ! -L "$1" ] && exit 4; if [ "$2" = 1 ]; then trash "$1"; else rm -r -- "$1"; fi',
};

export const trimPath = (path) => String(path ?? "").replace(/\/+$/, "") || "/";

export const joinPath = (dir, name) => `${trimPath(dir) === "/" ? "" : trimPath(dir)}/${name}`;

export const leafOf = (path) => trimPath(path).slice(trimPath(path).lastIndexOf("/") + 1);

export const dirOf = (path) => {
  const trimmed = trimPath(path);
  return trimmed.slice(0, trimmed.lastIndexOf("/")) || "/";
};

// The folder `levels` up from `path`; null at the root of the file system.
export function upPath(path, levels = 1) {
  let out = trimPath(path);
  for (let i = 0; i < levels && out !== "/"; i++) out = dirOf(out);
  return out === trimPath(path) && levels > 0 ? null : out;
}

// Where a path under `root` starts being relative to it.
const offsetOf = (root) => (trimPath(root) === "/" ? 1 : trimPath(root).length + 1);

// Whether `path` is the folder `dir` or inside it.
export const inside = (path, dir) => {
  const at = trimPath(dir);
  return path === at || path.startsWith(at === "/" ? "/" : `${at}/`);
};

// A name for something new: null when it will do, else why it won't.
// A file or folder's new name, or a new one's: null when it will do, else why it won't.
export function nameProblem(name) {
  const text = String(name ?? "").trim();
  if (!text) return "请输入一个名字。";
  if (text.includes("/")) return "名字里不能有 /。";
  if (text === "." || text === "..") return "这个名字不能用。";
  return null;
}

// The request a paste makes: `clip` is {op: "copy" | "cut", path, on} (the shared
// clipboard), `dir` the folder to paste into, `on` the machine it is on.
export function pasteRequest(clip, dir, on = clip?.on) {
  if (!clip?.path) return { problem: "没有可以粘贴的内容。" };
  if ((clip.on ?? null) !== (on ?? null)) return { problem: "复制的内容在另一台机器上，不能粘贴到这里。" };
  const dest = joinPath(dir, leafOf(clip.path));
  // Copying or moving a folder into itself can't work.
  if (inside(dest, clip.path) && dest !== clip.path) return { problem: "不能把文件夹放到它自己里面。" };
  return { request: { op: clip.op === "cut" ? "move" : "copy", on: clip.on, paths: [clip.path, dest], reveal: dest } };
}

// The request a dialog confirms: `spec` is what the menu chose, `value` the typed name.
//   { op: "mkdir" | "mkfile", on, dir }        something new in `dir`
//   { op: "rename", on, src }                 a new name for `src`
//   { op: "trash", on, src }                  `src` away
export function buildRequest(spec, value) {
  const { op, on } = spec;
  if (op === "trash") return { request: { op, on, paths: [spec.src], reveal: dirOf(spec.src) } };
  const problem = nameProblem(value);
  if (problem) return { problem };
  const dest = op === "rename" ? joinPath(dirOf(spec.src), String(value).trim()) : joinPath(spec.dir, String(value).trim());
  if (op === "rename" && dest === trimPath(spec.src)) return { problem: "名字没有变。" };
  return { request: { op, on, paths: op === "rename" ? [spec.src, dest] : [dest], reveal: dest } };
}

// What `sh` is run with. `paths` always come first, so `"$1"` is the old or new
// thing and `"$2"` the other one (or, for trash, whether there is a trash command).
export const opCommand = (request, hasTrash = false) => ({
  cmd: "sh",
  args: ["-c", SCRIPTS[request.op], "hanfang-files", ...request.paths, request.op === "trash" ? (hasTrash ? "1" : "0") : null].filter((a) => a !== null),
  on: request.on ?? null,
});

// Why a request did not happen: the shell's exit code when it is one of ours, else
// what it said. Null for a request that went through.
export function opFailure(request, result) {
  if (result?.code === 0) return null;
  const [first, second] = request.paths;
  if (result?.code === EXISTS) return `「${leafOf(second ?? first)}」已经存在，没有覆盖。`;
  if (result?.code === GONE) return `「${leafOf(first)}」不存在，可能已经被移动或删除。`;
  return `没有完成：${String(result?.stderr || result?.stdout || "未知错误").trim()}`;
}

// Whether this machine can move things to the trash rather than erasing them.
export const TRASH_PROBE = 'command -v trash >/dev/null 2>&1';

// Folder paths to open so that `path` is in view, from the root down to its folder.
// Empty when `path` is not under `root`.
export function foldersToReveal(root, path) {
  if (!root || !path || !inside(path, root)) return [];
  const relative = path.slice(offsetOf(root)).split("/").filter(Boolean);
  const out = [];
  for (let i = 0; i < relative.length - 1; i++) out.push(relative.slice(0, i + 1).join("/"));
  return out;
}

// The tree's open folders after a request went through or failed. A folder that
// left under another name is followed to its new one; one that left for good is
// dropped, since reading it would only fail. Root and paths are as elsewhere here.
export function pruneFolders(folders, root, request, failed = false) {
  if (failed || !root) return folders;
  const op = request.op;
  if (!["rename", "move", "trash"].includes(op)) return folders;
  const base = offsetOf(root);
  const src = request.paths[0];
  if (!inside(src, root) || src === root) return folders;
  const from = src.slice(base);
  const to = op !== "trash" && inside(request.paths[1], root) ? request.paths[1].slice(base) : null;
  const out = new Set();
  for (const folder of folders) {
    if (folder !== from && !folder.startsWith(`${from}/`)) out.add(folder);
    else if (to) out.add(`${to}${folder.slice(from.length)}`);
  }
  return out;
}
