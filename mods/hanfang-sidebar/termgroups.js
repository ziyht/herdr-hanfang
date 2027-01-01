// 一个空间里的终端图标按工作目录分组:目录相同的窗格放在一起,多个目录按路径层级组成可折叠的树。
// 本模块不 import herdr(目录由调用方从窗格上取好传进来),单测在 test/termgroups.test.js。
//
// 怎么分组:
//   - 只看窗格当前的目录(cwd)。macOS 上 /tmp 是 /private/tmp 的链接,写成哪一个都算同一个目录。
//   - 路径按层级建树,只有一条下坡路的中间层不单独成组:/Users/a/x 和 /Users/a/y 是同级两组(x、y),
//     不会再套一层 Users、a。下面有多个子目录的目录是可折叠的上级组;它自己也有终端时,这些终端
//     直接排在它的标题下面(不另起名字),子目录分组跟在后面。
//   - 先后按组里第一个窗格原来的位置,不按字母排序。
//   - 没有目录的窗格(不是终端的窗格、或还没报出目录)归最后一组「其他」。
//   - 整个空间只有一个目录(没有「其他」)时不显示分组标题。

export const OTHER = "其他";

// 一个窗格的目录;没有就返回 null。
export function dirOf(pane) {
  const cwd = typeof pane?.cwd === "string" ? pane.cwd : "";
  return cwd ? cwd.replace(/^\/private\/tmp(?=\/|$)/, "/tmp") : null;
}

const emptyNode = (path, name) => ({ path, name, panes: [], children: [] });

// 一组窗格 → 树的根。根是「容器」:它的 children 是要画成分组标题的那些组。
// 节点:{ path(完整路径,「其他」组是 OTHER), name(标题:目录名), panes(目录正好是这个的窗格), children }
export function groupPanes(panes) {
  const tree = emptyNode("/", "/");
  const otherPanes = [];
  for (const p of panes ?? []) {
    const cwd = dirOf(p);
    if (!cwd) {
      otherPanes.push(p);
      continue;
    }
    let node = tree;
    for (const seg of cwd.split("/").slice(1)) {
      if (!seg) continue; // 路径里的连续斜杠
      let next = node.children.find((c) => c.name === seg);
      if (!next) {
        next = emptyNode(`${node.path === "/" ? "" : node.path}/${seg}`, seg);
        node.children.push(next);
      }
      node = next;
    }
    node.panes.push(p);
  }
  // 一条下坡路的中间层并进下一层,直到分叉或者遇到自己有终端的目录:从根开始,也贯穿每个分叉下面
  // (/Users/a/x 和 /tmp 是 x、tmp 两组,不会再出现 Users › a 这样的空壳)。
  const compact = (node) => {
    if (node.panes.length === 0 && node.children.length === 1) return compact(node.children[0]);
    return node.children.length ? { ...node, children: node.children.map(compact) } : node;
  };
  const root = compact(tree);
  const other = otherPanes.length ? { ...emptyNode(OTHER, OTHER), panes: otherPanes } : null;
  // 根自己有终端(所有终端都在同一个目录,或它就是最深的公共目录)时它也是一组。
  const own = root.panes.length ? { ...root, children: [] } : null;
  const roots = [...(own ? [own] : []), ...root.children];
  if (other) roots.push(other);
  return {
    path: "/",
    panes: [],
    children: roots,
    // 只有一个目录、没有子分组、也没有「其他」:画成一行图标,不带标题。
    single: roots.length === 1 && roots[0].children.length === 0 && roots[0].path !== OTHER,
  };
}

// 这棵树里一共有几个窗格(「全部展开」时的数量)。
export function countPanes(node) {
  return node.panes.length + node.children.reduce((n, c) => n + countPanes(c), 0);
}

// ── 折叠状态 ──────────────────────────────────────────────────────────────
// 存在 Herdr 的共享状态里(和机器分组的折叠一样,重开后还在):{ "<空间 id>|<目录路径>": 是否展开 }。
// 没记过的:最上面一层默认展开,更深一层默认折叠(界面不一来就全部铺开)。
export const DIR_FOLD_STORE = "rail.term.dirs.folded";

export function dirKey(spaceId, path) {
  return `${spaceId}|${path}`;
}

export function loadDirFold(io) {
  const v = io.shared(DIR_FOLD_STORE);
  return v && typeof v === "object" && !Array.isArray(v) ? v : {};
}

export function dirOpen(state, key, depth) {
  return key in state ? !!state[key] : depth === 0;
}

// 翻转一组;返回新的状态对象(不改原来的)。
export function toggleDirFold(state, key, open) {
  return { ...state, [key]: !open };
}

// 空间没了,它的折叠状态跟着删;有变化才返回新对象,否则返回 null。
export function pruneDirFold(state, spaceIds) {
  const kept = Object.fromEntries(Object.entries(state).filter(([k]) => spaceIds.has(k.slice(0, k.indexOf("|")))));
  return Object.keys(kept).length === Object.keys(state).length ? null : kept;
}

// ── 悬停提示清单用 ────────────────────────────────────────────────────────
// 图标上的悬停清单(views/rail.js 的 openTip)和图标区分组共用同一棵树:按图标区的先后(本目录的终端,然后是
// 子目录分组)把 want 里的窗格分成几段,每段前面一行目录名。折叠状态不参与:提示里始终列出全部窗格。
// 根只有一个目录(root.single)时这一段不带目录名,和图标区一致。返回 [{ dir, items }]:
// dir 是目录的完整路径(没有目录的窗格那一组是 OTHER),不要目录名的那一段是 null。
export function tipSections(root, want) {
  const out = [];
  const walk = (node) => {
    const items = node.panes.filter((p) => want.has(p));
    if (items.length) out.push({ dir: root.single ? null : node.path || OTHER, items });
    for (const c of node.children) walk(c);
  };
  walk(root);
  return out;
}

// 目录名太长时按中间省略:两头各留一部分,中间用「…」接起来。max 是省略后最多几个字。
export function middleTrim(text, max = 44) {
  const t = String(text ?? "");
  if ([...t].length <= max) return t;
  const chars = [...t];
  const head = Math.max(1, Math.floor((max - 1) * 0.4));
  const tail = Math.max(1, max - 1 - head);
  return `${chars.slice(0, head).join("")}…${chars.slice(chars.length - tail).join("")}`;
}
