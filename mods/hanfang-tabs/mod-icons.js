// 面板(mod 窗格)的图标表:mod 名 → 图标路径(相对 Herdr 的安装目录)。纯数据,不 import herdr。
//
// 标签栏和侧栏给 mod 窗格画图标时读共享状态里的 `mod-icons`,由各 mod 自己发布
// (hanfang-files、better-changes 的做法)。汉坊从社区复制的四个面板(file-editor、
// file-explorer、git-panel、git-diff)自己不发布,会被画成「?」,所以由标签栏替它们发布,
// 这四个 mod 就不用改,方便跟着上游更新。
export const MOD_ICONS = {
  "file-editor": "mods/hanfang-tabs/icons/editor.svg",
  "file-explorer": "mods/hanfang-tabs/icons/folder.svg",
  "git-panel": "mods/hanfang-tabs/icons/git-branch.svg",
  "git-diff": "mods/hanfang-tabs/icons/diff.svg",
};
