# herdr-hanfang(汉坊)

**在 agent 写代码的时候,离代码近一点。**

汉坊是一套中文的 [Herdr](https://herdr.dev) 桌面工作台:一个布局、一组 mod 加上界面汉化。它在终端旁边放好文件树、编辑器和 Git 变更,你不用为了看 agent 做了什么而切回别的编辑器。

它不代替 IDE。它管的是和 agent 一起干活时要做的事:读代码,看改动,做个小修改,提交。基于 Herdr 0.1.21,在 macOS 上开发和验证,不需要改 Herdr.app 本体。想在 Windows 上用,先看[Windows 支持范围](#windows-支持范围)。

![汉坊的整个窗口:左边是侧栏和终端,终端里跑着 Claude Code;右边是文件面板;顶栏是文件、变更、PR、议题四个按钮](docs/images/overview.webp)

## 功能

| 功能 | 做什么 | 来自 |
|---|---|---|
| [侧边栏](#侧边栏) | 每个空间一行,名下的终端画成一排图标,一眼看出哪个 agent 在跑、哪个在等你 | 自制 `hf-sidebar` |
| [标签和筛选](#标签和筛选) | 给机器、空间、终端加标签,再按标签筛选侧栏 | 自制 `hf-sidebar` |
| [机器备注](#机器备注) | 给每台机器记几条「名称:值」,比如登录方式;鼠标停在图标上就能看到 | 自制 `hf-sidebar` |
| [标签栏](#标签栏) | 标签上显示 agent 的会话标题;每个窗格一个图标,命令跑完按结果显示颜色 | 自制 `hf-tabs` |
| [文件面板](#文件和编辑器) | 跟着焦点终端所在文件夹的文件树;点文件用编辑器打开,右键新建、重命名、移到废纸篓 | `file-explorer`,复制自 herdr-powertools |
| [编辑器](#文件和编辑器) | 在终端旁边看和改文件;⌘ 点击终端里的路径跳到那一行 | `file-editor`、`editor-links`,复制自 herdr-powertools |
| [变更面板](#变更和差异) | 列出当前仓库的改动;指令面板里切换分支、拉取、推送、生成提交说明 | `git-panel`、`git-diff`,复制自 herdr-powertools |
| [PR 面板和议题面板](#pr-面板和议题面板) | 顶栏「PR」和「议题」,不用离开窗口 | 社区 `branch-pr`、`branch-issue` |
| [会话恢复](#会话恢复) | Herdr 重启或机器重启之后,自动把 agent 的会话恢复回去 | 自制 `hf-resume` |
| [移动标签页](#移动标签页) | 把整个标签页挪到同一台机器的另一个空间,终端不停 | 自制 `hf-move` |
| [命令历史和命令状态](#命令历史和命令状态) | 每个终端有自己的命令历史;命令跑完,终端图标按结果显示颜色 | 可选,`shell/hanfang.zsh` |
| [Hermes 集成](#hermes-集成可选) | Hermes 终端显示自己的图标、状态和上下文用量 | 可选,`hermes-bridge` |
| 中文界面 | 侧栏、标签栏、右键菜单、通知、状态栏、设置页都是中文 | `hf-*` 翻译系列 mod、`zh-mods-patch`、`zh-patch` |
| [配置页](#配置页) | 侧栏左下角的「汉坊」打开一个窗口,开关侧栏、标签栏、会话恢复的各项功能,改完立即生效;「mods」页列出全部 26 个 mod(汉坊的和社区的),可以隐藏界面里的块、停用用不到的汉坊 mod(停用后要重启),按「汉坊 mod」「社区 mod」切换着看,社区 mod 按来源分组并显示上游有没有新版本 | 自制 `hf-settings` |

每个功能的细节和限制见 [FEATURES.md](FEATURES.md)。

## 安装

前提:Herdr 0.1.21 已安装并启动过一次,它会先生成 `~/.config/herdr-app/` 和里面的 `keys.json`。

```sh
mkdir -p ~/.config/herdr-app
git clone https://github.com/ziyht/herdr-hanfang.git ~/.config/herdr-app/hanfang
~/.config/herdr-app/hanfang/install.sh
```

装完后 Herdr 切换到汉坊布局。没有出现的话运行 `herdr-app do layout.switch --name hanfang`。

几个约定:

- **仓库放在 `~/.config/herdr-app/hanfang`**。汉坊自己的布局和 mod 用符号链接接进 Herdr,改仓库里的文件就是改运行中的配置。放到别处也能装,但符号链接记的是绝对路径,装好后仓库不能再挪;挪了要重跑 `install.sh`。
- **`install.sh` 可以重复运行**。它只补缺失的部分和断掉的链接。
- **`install.sh` 最后会检查界面汉化**。装过 `zh-patch` 的话,如果译文比 Herdr 的版本旧,或者本机的界面文件和仓库里的译文不一致,它会给出提醒和更新命令。它只提醒,不会替你修改。
- **社区的 mod 是拷贝**,安装时用字典把界面文字换成中文。

### 可选部分

| 可选项 | 作用 | 装法 |
|---|---|---|
| Catppuccin 主题 | 深色配色 | 在仓库目录运行下面的两条命令 |
| [shell 钩子](FEATURES.md#shell-hooks) | 每个终端自己的命令历史;命令进行中图标闪烁,结束后按结果显示颜色 | 在仓库目录运行 `shell/install.sh`,它往 `~/.zshrc` 加一行;`--remove` 回滚 |
| [会话恢复的 hook](FEATURES.md#resume) | Claude Code 和 Codex 的会话在 Herdr 重启后自动恢复 | 运行 `resume-hooks/install.sh` |
| [原生界面中文化](#可选原生界面中文化zh-patch) | 设置页、命令面板、欢迎页等也变成中文 | 见下文 |
| [Hermes 集成](#hermes-集成可选) | Hermes 终端显示图标、状态和上下文用量 | 见下文 |

主题的装法:

```sh
cp themes/catppuccin.json ~/.config/herdr-app/themes/
herdr-app do app.theme --name catppuccin
```

### 运行依赖

缺少时只影响对应的功能,其它部分照常使用。

- GitHub CLI:PR 面板。
- `LINEARAPIKEY` 环境变量:议题面板。
- Poppler 或 MuPDF、LibreOffice、python-calamine:在编辑器里预览 PDF、Office 文档、工作簿。

### Hermes 集成(可选)

本机用 Hermes agent 的话,装上它的状态桥之后,Herdr 会把 Hermes 终端当成 agent:有专属图标,能显示它在干活、完成还是要你处理,以及上下文用了多少。不装的话 Hermes 终端只是一个普通终端。

```sh
cd hermes-bridge && ./install.sh
```

装完再按 `hermes-bridge/README.md` 里「可选:启动自报」一节,给 `~/.local/bin/hermes` 补上自报段。Hermes 升级会重新生成这个启动文件,届时要补一次。

状态桥不随汉坊安装,也不跟随 `~/.hermes` 迁移,换新机器要重装。

## 功能一览

<a id="侧边栏"></a>
### 侧边栏

每个空间是一块两层的圆角色块,没有边框和分隔线:上层是空间名和标签,下层是名下的终端图标,两层底色不同,机器分组那一行用的是第三种底色。agent 的图标随状态着色,运行中慢闪烁。

一个空间里的终端如果不在同一个目录,图标会按目录分成几组,每组上面一行小字是目录名,点一下可以收起;都在同一个目录时只有一行图标。

![侧边栏:一台机器,下面两个空间各占一行,名下的终端画成一排图标;空间名右边是标签](docs/images/sidebar.png)

- **找谁在等你**:agent 完成或需要你处理时,图标会变成对应的状态色。
目录是 git 仓库时,目录名后面会显示分叉图标和当前分支名(游离 HEAD 时显示短的提交号);收起的分组照样显示。整个空间只有一个目录时没有分组标题,分支显示在终端图标那一行的右端。

- **找谁在等你**:agent 完成或需要你处理时,图标会变成对应的状态色。
- **悬停看清单**:鼠标停在空间行里的终端图标上,会列出这个空间里的所有终端、各自的名称,以及里面运行的是哪种 agent。空间里有多个目录时,清单按目录分成几段,每段前面一行是目录名,和图标的分组一致;目录是 git 仓库时,这一行也显示分叉图标和分支名。

  ![鼠标停在终端图标上,弹出这个空间的终端清单:终端名称和对应的 agent](docs/images/sidebar-terminal-list.png)

- **机器卡片**:在机器行上右键,查看这台机器的连接状态、标签和备注,或执行「新建空间」「重连」「折叠分组」。

[侧边栏的细节](FEATURES.md#sidebar)

### 标签和筛选

标签用来标记机器、空间和终端,比如标出「生产环境」「本机调试」;筛选用来只看带某个标签的部分。

- **加标签**:在机器、空间或终端上右键,选「编辑标签…」,输入标签后回车。一次输入多个时用逗号隔开。

  ![「编辑标签」弹层:已有的标签和删除按钮,下面是输入框,再下面是别处用过的标签名](docs/images/tag-editor.png)

- **按标签筛选**:点侧栏里的标签图标打开选择器,点选标签。选了多个标签时,要全部满足才显示。
- **改筛选或退出**:筛选中的标签显示在侧栏的筛选条上,点一个可以取消它,「清空」退出筛选。再点一下标签图标也能退出。

  ![侧栏顶部的筛选条:正在筛选的标签和「清空」,下面是带标签的空间](docs/images/tag-filter.png)

[标签和筛选的细节](FEATURES.md#tags)

### 机器备注

每台机器可以记几条备注,每条是「名称:值」,名称和值都自己定,比如「项目:汉坊」「登录方式:跳板机 10.0.0.1」。

- **查看**:鼠标停在机器名旁边的便签图标上,直接看到全部备注。

  ![机器行右侧的便签图标,鼠标停在上面能看到这台机器的备注](docs/images/machine-notes-button.png)

- **编辑**:点开便签图标,点右上角「编辑」;或者在底部输入框里写「登录方式:xxx」后回车,粘贴多行可以一次加多条。

  ![「编辑备注」弹层:快速添加的输入框和填写说明,右上角是「完成」](docs/images/machine-notes-editor.png)

- **断连时也能看**:机器连不上,备注照样能看。备注只保存在这台电脑的 Herdr 里,不会同步到别的电脑。

[机器备注的细节](FEATURES.md#notes)

### 标签栏

![标签栏:一排标签,每个标签前面是窗格的图标;有 agent 在跑的标签显示会话标题,其它显示序号](docs/images/tab-bar.png)

- 没起名的标签显示 agent 的会话标题,拿不到时才显示序号。
- 每个窗格有一个图标,点它跳到那个窗格。编辑器、文件、变更、差异面板各有自己的图标。
- 装了 shell 钩子以后,一条命令跑完而终端不在焦点时,图标按成功或失败着色,变灰之前一直保留。

[标签栏的细节](FEATURES.md#tabs)

<a id="文件和编辑器"></a>
### 文件和编辑器

顶栏「文件」打开文件面板。它跟着焦点所在的终端,显示那个文件夹的文件树;标题右边是项目名,放大镜是在项目里搜索。

![顶栏的「文件」「变更」「PR」「议题」按钮;标签页里,终端旁边是打开着文件的编辑器,右边是文件面板](docs/images/files-editor.png)

- **看一个文件**:点它,在同一个标签页的编辑器里打开。
- **从终端跳过去**:⌘ 点击终端里的路径,比如 `src/app.rs:42`,在编辑器里打开并跳到那一行。
- **文件操作**:右键菜单里有新建、重命名、创建副本、复制、粘贴、移到废纸篓,以及用别的应用打开。
- **编辑器**:自动换行、查找和替换、保存,标签可以拖到边缘分屏。Markdown、HTML、图片、PDF、CSV 有预览。

[文件面板的细节](FEATURES.md#files) · [编辑器的细节](FEATURES.md#editor)

### 变更和差异

顶栏「变更」打开变更面板,它跟着焦点所在标签页的仓库。

![汉坊的整个窗口:左边是侧栏和终端,中间是一个文件的差异查看器,右边是变更面板。面板上面是提交的图形,下面是没有提交的改动和提交说明输入框](docs/images/changes-diff.webp)

- 列出改动过的文件;在 Git 仓库里右键「文件」面板中的文件,可以打开它的差异或历史。
- ⌘P 指令面板的「Git」组里有切换分支、Fetch、Pull、Push、刷新和生成提交说明。
- 「Git: Write Commit Message」把改动内容发给本机的 Claude、Codex 或 Copilot 命令行来写,只在你执行这一条指令时发送。

变更面板和差异查看器的界面还是英文。

[变更和差异的细节](FEATURES.md#git)

### PR 面板和议题面板

顶栏「PR」和「议题」分别打开 GitHub Pull Request 面板和 Linear 议题面板。

[依赖](FEATURES.md#pr)

### 会话恢复

Herdr 重启、或者机器重启之后,终端会变成一个新的空 shell,agent 的会话就断在那里。

- **自动恢复**:Claude Code 和 Codex 装上 hook 后自动恢复;Hermes 和 pi 不用装。
- **手动恢复**:在标签栏或侧边栏的窗格图标上右键,选「恢复会话…」,从列表里挑一个。

  ![窗格图标上的右键菜单,里面有「移动标签页到空间…」和「恢复会话…」](docs/images/pane-menu.png)

  ![「恢复会话」列表:可以筛选,列出这个窗格上次用的会话和同目录最近的会话](docs/images/resume-sessions.png)

[各 agent 的恢复方式和细节](FEATURES.md#resume)

### 移动标签页

终端右键菜单的「移动标签页到空间…」,把整个标签页连同所有窗格挪到同一台机器的另一个空间。终端不停,分屏布局保持原样。

![「移动标签页到空间」弹层:列出同一台机器上的各个空间和每个空间里的标签页数,可以筛选](docs/images/move-tab-dialog.png)

[细节](FEATURES.md#move)

### 命令历史和命令状态

这两项是可选的,需要装 shell 钩子(`shell/hanfang.zsh`),只支持 zsh 和本机。

- **每个终端自己的命令历史**:Herdr 重启、shell 重建之后,上方向键翻到的还是这个终端之前敲过的命令。
- **公共历史**:新开的终端一开始就有全部终端的历史可以翻。
- **命令状态**:命令运行中终端图标慢闪烁;结束后不在焦点的终端图标按成功或失败着色。

历史是明文保存的。[装法和细节](FEATURES.md#shell-hooks)

### 中文界面

侧栏、标签栏、终端右键菜单、通知、状态栏、文件面板和编辑器是中文;社区的 PR 面板和议题面板的界面文字由字典换成中文。设置页、命令面板和欢迎页要装上 zh-patch 才是中文。

「Herdr」、agent 这类名称有意保留英文。变更面板和差异查看器的界面还是英文。macOS 菜单栏里的菜单项在应用本体里,汉坊改不了。

### 配置页

点侧栏左下角「设置」旁边的「汉坊」,打开汉坊的配置窗口;也可以在命令面板里搜「汉坊设置」。按 Esc 或点窗口外面关闭。

窗口分左右两栏。左栏是四个分类:**侧栏**、**标签栏**、**会话恢复**、**mods**;右栏顶上有搜索框,输入「分支」「圆角」这样的词就能找到设置,按 `/` 跳到搜索框,按 Esc 先清空搜索、再按一次才关窗口。

每项设置一行:左边是名称和说明,右边是开关或数值;成组的设置放在一张卡片里,卡片标题旁写着它们现在的样子(比如「间距 16 px,圆角 14 px」)。

- **侧栏**:标签筛选工具条、机器行的便签图标、运行中图标闪烁、保留上次的程序图标、上下文用量线、Hermes 提示音、悬停弹出终端清单(含弹出和关闭的延迟)、终端图标按目录分组、悬停清单分段、目录标题的 git 分支(含重读间隔)、拆出窗格的外框、Agents 列表、分隔条把手、空间卡片的间距、圆角和标题行高度
- **标签栏**:没起名的标签显示会话标题还是序号
- **会话恢复**:恢复成功和恢复失败时要不要通知

改动立即生效,不用重启。和默认值不同的设置,名称前有一个小圆点,底栏写着差几项;底栏的「全部恢复默认」把这三个分类的全部设置恢复成默认值。每一项的含义见 [FEATURES.md](FEATURES.md#settings-page)。

「mods」列出装在配置目录里的 26 个 mod,分两组:「汉坊 mod」(目录名以 `hf-` 开头的 16 个)和「社区 mod」(10 个)。搜索框下面是连在一起的「汉坊 mod」「社区 mod」两个按钮,选中的一个有底色,一次只显示这一组,会记住上次选的组。每个一行:第一行是英文目录名、中文名和版本号,最右边是「配置」(只有汉坊侧栏、汉坊标签栏、汉坊恢复会话有,点了切到那一页设置)和开关;下面是「功能」「依赖」「被依赖」,没有内容的行不显示。搜索框在这一页同时搜两组:目录名、中文名、功能、和它相连的 mod 的名字,社区 mod 还按项目名称、仓库地址和汉坊改动的内容搜;按钮上写着各组对得上几个,一个都没有的那一组变淡。

- **界面里的块**(侧栏、标签栏、文件面板等):用「隐藏」开关收起来,可以随时再打开。隐藏只是不显示,mod 还在运行。
- **被依赖的**:不能在这里操作,行上写着「不能停用」和被谁使用。
- **可以停用的**:用开关停用或重新启用。停用就是把 mod 的目录从 `~/.config/herdr-app/mods/` 挪到 `~/.config/herdr-app/mods-disabled/`,启用是挪回来。改完要点窗口右下角的「重启界面」才生效,窗口不会自己重启。
- **社区 mod**:按来源的仓库分组(herdr-powertools、herdr-mods、herdr-nvim),组标题是项目名称和作者,点项目名称打开仓库地址;汉坊改过的 mod 多一行「汉坊改动」,写着类别的标签,鼠标停上去看具体内容。第一行写本地版本(社区 mod 不读 `mod.json`,照仓库里的记录写)和上游有没有新版本:上游比本地新时标着「可更新:上游 <版本>」;没查到上游版本、或者没记下本地版本时写着「未记录」。打开这一页时,如果上一次查更新已超过 24 小时,就在后台再查一次,也可以在「社区 mod」这组的切换按钮右边点「检查更新」;查更新要用 `gh`(没有时用 `curl`)访问 GitHub 在线对比,所以离线时一直显示「未记录」或上一次的结果。这一页只显示,不替你升级。
- **导出可更新列表**:「社区 mod」这一组的切换按钮右边有「检查更新」和「导出可更新列表」。点「导出可更新列表」会弹出一个新窗口(设置窗口先让开,新窗口关掉后再回到设置),里面是标着「可更新」的社区 mod 清单(Markdown 原文),点窗口里的「复制」就能粘贴给 agent 去更新,不往磁盘上写文件。记录不是当天查的,弹出前先查一次。清单按来源仓库分组,每个 mod 一行,写着目录名、本地版本、上游版本和汉坊改动;能判断但没有新版本的不列,没法判断是否更新的单独列在清单末尾(不表示要更新)。

不在名单里的 mod,这一页不碰。完整说明见 [FEATURES.md](FEATURES.md#mod-manager)。

## 可选:原生界面中文化(zh-patch)

`zh-patch/` 把设置页、命令面板、欢迎页、更新内容、反馈,以及确认、输入、快捷键帮助弹窗这九个应用文件换成中文,并加文件锁,防止 Herdr 启动时覆盖回英文。

```sh
cp -R zh-patch ~/.config/herdr-app/
~/.config/herdr-app/zh-patch/apply.sh          # 应用中文并锁定
osascript -e 'quit app "Herdr"'; sleep 3; open -a Herdr
```

装完后不需要再跑,文件锁在 Herdr 重启、系统重启后都有效。Herdr 升级后要重跑一次:不重跑不会崩溃,但设置页会停在旧版,新版本增加的选项不会出现。`apply.sh --status` 查看九个文件的锁定状态,`--restore` 回滚成英文。译文按 Herdr 0.1.21 的源码逐行对齐,升级后需要先移植再应用。

## Windows 支持范围

汉坊主要在 macOS 上开发和验证。下表是按代码核对的结果,其中「Windows 上的实测」来自 [issue #1](https://github.com/ziyht/herdr-hanfang/issues/1),在一台 Windows 11、Herdr 0.1.21 的机器上得到。

| 部分 | Windows 上的情况 |
|---|---|
| 汉坊布局、汉坊自己的 mod、`hf-*` 翻译文案、`zh-mods-patch` 字典汉化 | 可用。实测时 29 个 mod 逐个 `herdr-app check` 全部通过 |
| `install.sh` | 跑不了,它需要 bash、`rsync`、符号链接和 `python3`。需要照它的步骤手动安装 |
| 界面汉化 `zh-patch` | 不可用。它靠 macOS 专有的文件锁,设置页、命令面板、欢迎页等保持英文 |
| PR 面板、议题面板 | 不可用。它们带的辅助程序是 macOS(arm64)版的 |
| `herdr-nvim` | 只在它当初安装的那台机器上可用 |
| 依赖 `sh` 的功能 | 一部分不可用。Git for Windows 自带 `sh`,但默认不在 PATH 里。变更面板会自己找到它;机器列表、移动标签页、恢复会话、子代理窗格等直接调用 `sh` 的地方会报找不到程序 |
| 快捷键 | 未验证。键位表里写的是 `cmd-*`,Herdr 在 Windows 上是否把它当作 Ctrl 还没有确认 |

手动安装的步骤和 `install.sh` 相同:

1. 把 `install.sh` 里列出的汉坊自己的 mod、`layouts/hanfang.json`、`programs.json`、`my-icons` 和主题链接到 `%USERPROFILE%\.config\herdr-app` 下对应的位置。Windows 上建符号链接需要开发者模式或管理员权限,做不到就复制。
2. 社区的 mod 原样复制到 `mods` 下,然后运行 `python3 zh-mods-patch/apply.py`。
3. 运行 `herdr-app do layout.switch --name hanfang`。

汉坊早期的文件面板 `hanfang-files` 和英文原版的标签栏 `better-tabs` 已经从仓库里删掉:布局不用它们,也没有别的代码引用它们。旧的「浏览」面板在没有 `trash` 命令的系统上会把文件直接删除,而确认框写的是「移到废纸篓」;旧版本留下的这个面板不要再打开。

## 升级

Herdr 升级后,把每个 `mods/hf-<name>` 与新版 `mods/<name>` 逐对比较,把功能差异移植到中文版本,保留中文文案;`mod.json` 的 `cloned_from.version` 记录当前同步的版本。`zh-patch` 的做法相同:先 `--restore`,升级,移植,再运行 `apply.sh`。

## 致谢与许可

Apache-2.0,见 [LICENSE](LICENSE) 和 [NOTICE](NOTICE)。

- `hf-sidebar`、`hf-tabs` 由 [munza/herdr-mods](https://github.com/munza/herdr-mods) 里的 better-sidebar、better-tabs 改编而来(Apache-2.0);better-icons、branch-pr、branch-issue 也来自这个仓库。
- `file-explorer`、`file-editor`、`editor-links`、`git-panel`、`git-diff` 复制自 [stefanoginella/herdr-powertools](https://github.com/stefanoginella/herdr-powertools)(2026-12-15 的主干)。前三个的界面文字改成了中文。`file-explorer/icons` 里是 Material Design 图标(MIT),许可见该目录。
- `herdr-nvim`、`herdr-nvim-header` 来自 [ChmaraX/herdr-nvim](https://github.com/ChmaraX/herdr-nvim)(MIT,header 有本地修改)。
- `mods/hf-*` 里的翻译系列 mod 和 `zh-patch/` 由 Herdr 自带的 mod 和界面源码翻译而来,部分译文借自 [yzj160212/herdr-zh](https://github.com/yzj160212/herdr-zh)(Apache-2.0)。
- 图标来自 [Lucide](https://lucide.dev)(ISC);主题配色是 Catppuccin Mocha。
