// 汉坊·Sidebar:一个 mod 画整个侧栏(轨道 + Agents)。
// 布局里不传 view 就是整个侧栏; props.view 只用来开两个弹层:
// tag-editor(编辑机器/空间/终端的标签)、tag-picker(按标签筛选)。
import { View } from "gpui-kit";
import { props } from "herdr";
import { Sidebar } from "./views/sidebar.js";
import { TagEditor, TagPicker } from "./views/tag-ui.js";

const PARTS = { "tag-editor": TagEditor, "tag-picker": TagPicker };

export default class BetterSidebar extends View {
  init(given, cx) {
    const Part = PARTS[props()?.view] ?? Sidebar; // 默认 = 整个侧栏(轨道 + Agents)
    this.part = new Part();
    this.part.init(given, cx);
  }

  render(cx) {
    return this.part.render(cx);
  }
}
