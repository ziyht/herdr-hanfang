// 把一个标签页整个挪到同一台机器的另一个空间。纯逻辑,不 import herdr:外部通过 io 注入
// 真实操作,单测用假的 io 跑(node --test mods/hanfang-move/test/)。
//
// Herdr 没有移动标签页的命令:tab.move 只能在空间内排序。每个空间的标签页和分屏树记在
// 那台机器 core 的布局文档里(doc.get / doc.set,JSON-RPC),所以直接在文档里把这一页
// 从原空间的 tabs 挪到目标空间的 tabs。标签页 id、窗格 id、分屏树、比例、名字都不动,
// Herdr 收到文档变化后自己把它显示到新位置(实测:之后应用再写文档也不会改回去)。
//
// 摘掉窗格再按标签认领(terminal.park + hc label)也能移,但 Herdr 认领时把窗格排成
// 等宽的一行,分屏结构就没了;所以不走那条路。

export function machineOf(address) {
  const i = String(address ?? "").indexOf("/");
  return i < 0 ? null : address.slice(0, i);
}

// 应用给远程机器的 id 带「机器/」前缀;那台机器自己的文档和标签里用的是本地 id。
export function localId(id, machine) {
  return machine && id.startsWith(`${machine}/`) ? id.slice(machine.length + 1) : id;
}

// 移动前记下情况。tab 是标签页 id;右键菜单只给窗格时用 pane 反查。找不到返回 null。
export function plan({ tab, pane, spaces, panes }) {
  const tabId = tab ?? panes.find((p) => p.pane === pane)?.tab ?? null;
  const space = spaces.find((s) => s.tabs.some((t) => t.id === tabId)) ?? null;
  const info = space?.tabs.find((t) => t.id === tabId) ?? null;
  if (!space || !info) return null;
  const machine = space.machine ?? null;
  return {
    tab: tabId,
    tabIdLocal: localId(tabId, machine),
    machine,
    // 标签页里的终端(远程的带机器前缀)。文档里的分屏树也含模块窗格,它们跟着文档一起走。
    terminals: panes.filter((p) => p.tab === tabId && p.terminal).map((p) => p.terminal),
    name: info.name,
    panes: info.panes,
    shown: Boolean(info.active && space.active),
    last: space.tabs.length <= 1,
    from: { id: space.id, name: space.name },
    targets: spaces.filter((s) => (s.machine ?? null) === machine && s.id !== space.id),
  };
}

async function until(io, test, ms) {
  const end = io.now() + ms;
  for (;;) {
    const found = test();
    if (found) return found;
    if (io.now() >= end) return null;
    await io.sleep(100);
  }
}

function moveInDoc(doc, p, target) {
  const spaces = doc.spaces;
  const src = spaces.find((s) => s.tabs.some((t) => t.id === p.tabIdLocal));
  const dstId = localId(target.id, p.machine);
  const dst = spaces.find((s) => s.id === dstId);
  if (!src || !dst) throw new Error("布局文档里找不到这个标签页或目标空间,它可能刚刚变过。");
  const tab = src.tabs.find((t) => t.id === p.tabIdLocal);
  src.tabs = src.tabs.filter((t) => t !== tab);
  dst.tabs.push(tab);
}

// 执行移动。io:
//   getDoc()                 → { version, spaces } 读那台机器的布局文档;读不到返回 null
//   setDoc(spaces, version)  → 写回;成功返回 null,失败返回原因
//   relabel(terminals, spaceId) 把终端的 herdr.space 标签改到目标空间(非致命),返回没改成的个数
//   spaces() / sleep(ms) / now()
export async function move(p, target, io) {
  // 带版本号写入:期间应用或别的屏幕写过文档,这次写入会被拒,重读再试。
  let saved = null;
  for (let attempt = 0; attempt < 3; attempt++) {
    const doc = await io.getDoc();
    if (!doc) throw new Error("读不到这台机器的布局文档。");
    moveInDoc(doc, p, target);
    saved = await io.setDoc(doc.spaces, doc.version);
    if (!saved) break;
  }
  if (saved) throw new Error(`布局文档没有写成:${saved}`);
  const shown = p.machine ? `${p.machine}/${p.tabIdLocal}` : p.tabIdLocal;
  const arrived = await until(io, () => io.spaces().find((s) => s.id === target.id)?.tabs.some((t) => t.id === shown), 5000);
  if (!arrived) throw new Error("布局文档已改,但 Herdr 没有把标签页显示到目标空间。");
  // Herdr 会更新终端的 where 标签,但 herdr.space 还指着原空间:补上,别处按它归组时才对。
  const stale = await io.relabel(p.terminals, localId(target.id, p.machine));
  return { tab: shown, stale };
}
