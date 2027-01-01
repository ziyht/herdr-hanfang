# 汉坊的构成

这份文件讲汉坊由哪些部分组成、每一部分从哪里来、安装时怎么放进 Herdr。每个功能做什么见 [README.md](README.md) 和 [FEATURES.md](FEATURES.md);给 agent 的协作规则见 [AGENTS.md](AGENTS.md)。安装和升级的命令都在 [install.sh](install.sh) 里,以它为准。

## 分层清单

汉坊在 Herdr 的主目录 `~/.config/herdr-app/` 里安装。汉坊自己的部分用符号链接接进去,改仓库里的文件就是改运行中的配置;从社区复制的部分是拷贝,会和仓库走样,改完要拷回仓库。

| 层 | 内容 | 来源 | 怎么装 |
|---|---|---|---|
| 布局 | `layouts/hanfang.json`:窗口的结构,决定每个位置放哪个 mod | 从 Herdr 自带的 main 布局改编 | 符号链接 |
| 界面汉化 | `mods/hanfang-*`(Herdr 自带 mod 的翻译版):菜单、通知、状态栏、指令面板、新建工作树等界面的中文版 | 按 Herdr 0.1.21 自带的 mod 翻译 | 符号链接 |
| 汉坊自制 | `hanfang-sidebar`、`hanfang-tabs`、`hanfang-tip`、`hanfang-links`、`hanfang-move`、`hanfang-resume` | 自己写,或从社区 mod 改编 | 符号链接 |
| 文件、编辑器、变更 | `file-explorer`、`file-editor`、`editor-links`、`git-panel`、`git-diff` | 复制自 [herdr-powertools](https://github.com/stefanoginella/herdr-powertools) | 拷贝;前三个的界面文字在源码里直接写成了中文 |
| 其它社区 mod | `branch-pr`、`branch-issue`、`better-icons`、`herdr-nvim`、`herdr-nvim-header` | [munza/herdr-mods](https://github.com/munza/herdr-mods)、[ChmaraX/herdr-nvim](https://github.com/ChmaraX/herdr-nvim) | 拷贝,再用字典把界面文字换成中文 |
| 字典汉化 | `zh-mods-patch/`:对已安装的社区 mod 做整词替换。字典在 `dicts/`,原版快照在本机的 `pristine/` | 自己维护 | 安装器每次把引擎和字典同步到 Herdr 主目录 |
| 图标和程序表 | `programs.json`(终端里每个程序用哪个图标)、`my-icons/`(Codex 的单色图标) | 自己维护 | 符号链接 |
| 主题 | `themes/catppuccin.json` | Catppuccin Mocha 配色 | 符号链接,可选 |
| 原生界面汉化 | `zh-patch/`:设置页、命令面板、欢迎页等九个应用文件的中文版,加文件锁 | 自己维护 | 可选,`apply.sh` |
| shell 钩子 | `shell/hanfang.zsh`:命令历史、命令开始和结束状态 | 自己维护 | 可选,`shell/install.sh` 往 `~/.zshrc` 加一行 |
| 会话恢复的 hook | `resume-hooks/`:让 Claude Code 和 Codex 上报会话编号 | 自己维护 | 可选,`resume-hooks/install.sh` |
| Hermes 状态桥 | `hermes-bridge/`:让 Hermes 终端向 Herdr 上报状态和上下文用量 | 自己维护 | 可选,`hermes-bridge/install.sh` |

早期的「浏览」面板 `hanfang-files`、原版标签栏 `better-tabs`、社区版变更面板 `better-changes` 和文件浏览器汉化版 `files-zh` 已经不在仓库里:布局不用它们,也没有别的代码引用。

## 布局的结构

`layouts/hanfang.json` 是一棵树,从上到下:

- **左侧边栏**:顶部的「设置」「添加机器」一行、`hanfang-sidebar` 的空间轨道和 agent 列表、底部一行,界面的中文由 `hanfang-workspace-chrome` 提供。
- **标签栏**:`hanfang-tabs`。
- **终端区**:每个窗格的标题栏用 `herdr-nvim-header`,文字由 `hanfang-pane` 提供。
- **顶栏面板按钮**:「文件」(`file-explorer`)、「变更」(`git-panel`)、「PR」(`branch-pr`)、「议题」(`branch-issue`)。
- **状态栏**:`hanfang-workspace-status`。
- **右键菜单和通知**:终端的右键菜单用 `hanfang-menu`,通知用 `hanfang-toast`。
- **常驻部分**:`hanfang-resume` 有一个高度为 0 的常驻副本,负责在终端重建后恢复会话;`link_handlers` 决定 ⌘ 点击终端里的路径交给谁,`editor-links` 在 `hanfang-links` 前面。

## 升级移植

汉坊的汉化部分不会随 Herdr 自动更新。Herdr 升级后要做下面几件事,动手之前先看 `herdr-app --version`,确认汉坊的译文和它对得上。

1. **`hanfang-*` 翻译系列 mod**:把每个 `mods/hanfang-<name>` 和 Herdr 新版的 `mods/<name>` 逐对比较,把功能上的差异移植到中文版里,保留中文文案。`mod.json` 里的 `cloned_from.version` 记录当前对照的版本。
2. **`zh-patch`**:先 `apply.sh --restore` 还原成英文,升级 Herdr,把 `orig/` 对齐到新版的文件,再把译文移植过去,最后运行 `apply.sh`。
3. **社区的 mod**:仓库里是原版,现场是打过字典补丁的版本,所以不要直接改现场的文件,要改仓库里的原版。换成上游的新版本时:
   - 把新版本放进仓库的 `mods/`。`file-explorer`、`file-editor` 的界面文字在源码里是中文,更新时要把新版本的英文文案按整条字串换成中文,不要用正则去碰脚本和按键名里的英文。
   - 删掉 Herdr 主目录下的 `zh-mods-patch/pristine/<mod>`,让安装器按新版本重新生成原版快照。不删的话快照还是旧版本,以后 `--restore` 会把 mod 还原成旧版。
   - 重跑 `install.sh`。它把仓库里的版本拷贝到 Herdr 主目录,再重新打补丁。

   检查结果:本机 `pristine/` 里的原版加上字典,要和现场的 mod 一致。

改动规则和踩过的坑在 [AGENTS.md](AGENTS.md)。

## 有意保留英文的地方

- 「Herdr」、agent 这类名称,键名 Esc,主题名。
- 从 herdr-powertools 复制的 `git-panel` 和 `git-diff`,界面还是英文。
- 发给 agent 的提示词保留英文。
- macOS 菜单栏里的菜单项在应用本体里,汉坊改不了。
