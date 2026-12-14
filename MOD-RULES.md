# 改 Herdr mod 的规则

给接手汉坊 mod 的 agent(人、Claude、Codex、Orca bot 都一样)看的。这些是从 2026-12-11 到
12-13 的开发记录里整理出来的,每一条都实际踩过。仓库的通用约定在 `AGENTS.md`,这里只写它没有的。

## 流程

1. 先读本文件和 `AGENTS.md`,再看要改的 mod 现有的代码。保持原有的代码风格和注释写法。
2. 纯逻辑(判断、解析、存储)放在不 import `herdr` 的 `.js` 模块里,上下文用参数注入,用
   `node --test` 写单测。App 里的数据结构和 `hc --json` 的不一样(见下),所以每种形状都要有
   一份用例。
3. 改完按顺序做:
   - 在 mod 目录运行 `node --test 'test/*.test.js'`;
   - 在仓库的 `mods/` 目录运行 `herdr-app check <mod 名>`。在别的目录运行会报假的失败;
   - 运行 `herdr-app do app.restart`,等大约 15 秒。布局里的常驻副本不会热重载,不重启看不到改动。
4. 重启后确认界面真的画出来了,比如用 `orca computer get-app-state --app Herdr` 截图。看到
   `This view could not be rendered` 就照它列出的错误继续修。后台的模拟点击经常命不中侧栏里的
   小图标,试一两次不行就请用户点开确认,不要反复点。
5. 新增功能时同步更新 `README.md` 和 `AGENTS.md` 里对应的条目。
6. 汇报时把验证过的和没验证的分开写。定位报错先读报错原文,不要凭猜测下结论。
7. 不要主动 `git commit` / `git push`,用户明说才做。

## 接口上踩过的坑

- `gpui-base` 没有 `TextField`,输入框直接用 `Input.new(state)`。要多行就用
  `TextareaState.new(...)`,并调用 `set_auto_grow(最少行数, 最多行数)`,否则只有一行高。
- `on_mouse_down` 的第一个参数是按键名:`.on_mouse_down("left", (e, cx) => …)`。把处理函数
  写在第一位,整个视图都会渲染失败。
- `InputState` 和 `TextareaState` 只能在 `init` 或事件处理里创建,不能在 `render` 里创建。
- 元素的 `child()` 只接受元素,不接受函数。要现算的内容先算成变量,再加进去。
- 在 `cx.timer` 的回调里用 `cx.spawn` 起的任务,会在回调返回后被收走。常驻循环要在 `init` 里
  用 `cx.spawn` 启动。
- mod 里的 `fs` 没有 `stat` 和 `open`,读文件属性走 `exec`。
- 侧栏里的小图标,点击事件要挂在包住 svg 的 `div` 上,并在处理里调用 `cx.stop_propagation()`。
  挂在 svg 上不会触发,点击会落到整行的事件上。
- 写进模板字符串的 shell 命令,变量要用 `${n}`。`$((n))` 是 shell 的算术展开,变量没设置时
  结果是 0。

## 数据的两种形状

App 里 `terminals()` 返回的终端,上报在 `report: { app, state }`,`status` 是一个字符串,
`pid` 在重建过程中是空的。`hc get <终端> --json` 里上报则在 `status: { app, state }`。
按程序名做判断时两种都要认。
