# herdr-hanfang(汉坊)

中文的 Herdr 桌面工作台:main 布局的骨架 + 社区最强 mod 组合
(hanfang-tabs / git-panel / file-explorer / branch-pr /
branch-issue)+ 自制紧凑侧栏「空间轨道」(hanfang-sidebar 的轨道视图)+
全套中文界面。基于 **Herdr 0.1.21**(译文;布局自 0.1.16 的 main 克隆演化)。
复刻说明见 [RECIPE.md](RECIPE.md)。

![预览](preview.png)

## 安装

前提:Herdr 已安装并启动过一次(先生成 `~/.config/herdr-app/` 和里面的 `keys.json`)。

```sh
mkdir -p ~/.config/herdr-app
git clone https://github.com/ziyht/herdr-hanfang.git ~/.config/herdr-app/hanfang
~/.config/herdr-app/hanfang/install.sh
```

仓库的约定位置是 **`~/.config/herdr-app/hanfang`**:Herdr 主目录下的一个子文件夹,和 `mods/`、`layouts/` 平级。
Herdr 只读它自己的 `mods/`、`layouts/` 等固定位置,不会把这个子文件夹当成模块或布局,
里面的文件变了它也没有反应。放别的位置也能装,但符号链接记的是绝对路径,**装好后仓库不能再挪**
(挪了要重跑 `install.sh`,它会重建断掉的链接)。

安装器采用**符号链接架构:仓库即现场**——汉坊自有件(布局、hanfang-*/-zh mod、
programs.json、my-icons、主题)以符号链接接入 `~/.config/herdr-app/`,现场热编辑
就是改仓库文件(git status 即时可见,不再有"两边同步"问题);社区 mod(better-*/
branch-*/herdr-nvim*)保持拷贝并自动跑 zh-mods-patch 字典汉化;最后逐 mod check
验收并切换布局。幂等,重复运行只修复缺失与断链,现场独立新内容先回写仓库再链。

`programs.json` 覆盖 Codex 的图标为单色 OpenAI 标(随状态着色,与其它 agent 一致);
不复制也不影响其它功能,只是 Codex 显示为默认的多色图标。

可选主题:`cp themes/catppuccin.json ~/.config/herdr-app/themes/`
然后 `herdr-app do app.theme --name catppuccin`。

可选:Hermes agent 集成(图标/状态/上下文用量)。上述 mod 已内置支持,
但需要 hermes 侧的状态桥(见下方「第四步」与 `hermes-bridge/` 目录)才能
拿到状态与 token 数据;不装则 hermes 终端仅显示为普通图标。

herdr-nvim 在汉坊里已经没有顶栏按钮(见下面「文件」面板),只剩窗格标题(herdr-nvim-header)还在用它;
        以下键位只在装了 Neovim 时有用:

可选键位(herdr-nvim,合并进 keys.json 的 global 段,勿整份覆盖):

```json
"cmd-e": "mod.open:herdr-nvim",
"cmd-o": "herdr-nvim.pick",
"cmd-shift-e": "herdr-nvim.reveal"
```

⌘P 指向中文 picker(`"cmd-p": "mod.open:picker-zh"`)由 install.sh 第 3 步自动合并:
已指向 `picker-zh` 时跳过,是 Herdr 默认的 `mod.open:picker` 就替换,其它自定义绑定不覆盖。
注意 keys.json 一旦被改过就是用户自有文件,升级不再补默认键位。

⌘+点击终端里的文件路径(0.1.17+ 的 link_handlers):先交给 `mods/editor-links`,在**点击处所在标签页**的
编辑器(`file-editor`,那个标签页里还没有编辑器时在点击的窗格旁边拆一块)里打开并跳到行号
(`file.rs:42`、`:5-12`、`#L5-L12` 都取首行)。文件夹、压缩包等二进制文件、不存在的文件、不在任何标签页里的终端,
编辑器显示不了,交回 Herdr 原生打开方式。`mods/hanfang-links`(交给 herdr-nvim)排在它后面,
只有前面都没接住时才轮到。布局 root 的 `"link_handlers": ["editor-links", "hanfang-links"]` 决定顺序。

**文件**面板(顶栏「文件」,`mods/file-explorer`)是一棵跟着焦点所在终端所在文件夹走的文件树,标题右边是项目名,
再右边的放大镜是去项目里搜索。顶栏原来的「文件」(herdr-nvim,这台机器没装 Neovim,打开是空白的)和
「浏览」(`mods/hanfang-files`)两个按钮已经去掉,由这一个面板代替;`hanfang-files` 的代码还在仓库里,布局不再引用它。

- 点文件:在点击处所在标签页的编辑器(`mods/file-editor`)里打开。编辑器工具栏有自动换行、查找/替换、保存,
  标签可以拖到边缘分屏(⌘ 点标签有菜单),Markdown、HTML、图片、PDF、CSV 有预览;其它动作在 ⌘P 指令面板的「编辑器」组里
- 右键菜单:用 VS Code、Obsidian、TextEdit 等应用打开(这台机器装了才列出)、用默认应用打开、在 Finder 中显示、
  新建文件、新建文件夹、重命名、创建副本、复制、粘贴到某一层、添加文件、移到废纸篓(没有废纸篓的机器上是永久删除,会先确认)、
  复制路径、复制相对路径。在 Git 仓库里还有「打开差异」「打开历史」,由 `mods/git-diff` 显示
- 外部应用列表可以自己配:Herdr 主目录下的 `external-apps.json`(格式见 `file-explorer/app-config.js`),没有这个文件时用内置的三个

这三个 mod(`file-explorer`、`file-editor`、`editor-links`)复制自社区的 herdr-powertools(见文末致谢),
界面文字直接写成了中文(同 hanfang-tabs 的做法);内部名字、指令 id(`file-editor.*`、`file-explorer.*`)和共享状态的键没改,
以后对照上游更新时改的是文案以外的代码。

**变更**面板(顶栏「变更」)是 `mods/git-panel`:跟着焦点所在标签页的仓库,列出改动的文件,
指令面板「Git」组里有切换分支、Fetch、Pull、Push、刷新、生成提交说明。「Git: Write Commit Message」会把改动内容
发给本机的 Claude、Codex 或 Copilot 命令行来写提交说明,只在这一条指令被执行时才发送。
`git-panel` 和 `git-diff` 也是从 powertools 原样复制的,界面还是英文。顶栏「变更」原来打开的是 `better-changes`,
它仍随 install.sh 安装,布局不再用它。
把整个标签页挪到同一台机器的另一个空间(`mods/hanfang-move`):终端右键菜单的「移动标签页到空间…」,
或命令面板的「移动标签页到其它空间…」(焦点所在的标签页)。所有窗格一起走,终端不停;
标签页 id、窗格 id、名字、分屏树和比例都原样保留。做法是在那台机器 core 的布局文档里
(`doc.get` / `doc.set`)把这一页从原空间挪到目标空间,Herdr 收到文档变化后自己显示到新位置,
再把终端的 `herdr.space` 标签补到目标空间。原空间只剩这一页时,移走后它会空着。
详见 `mods/hanfang-move/move.js`(纯逻辑,有单测)和 `io.js`。

会话恢复(`mods/hanfang-resume`):hc core 重启丢了 holder、holder 崩溃或机器重启之后,终端会被重建成
一个空 shell,里面 agent 的会话就断了。现在:① 记住每个终端上次的会话;② 终端被重建后自动把恢复命令
敲回去(你自己退出 agent 不会触发);③ 在**标签栏或侧边的窗格图标上右键**→「恢复会话…」,列出这个窗格的
上次会话和同目录最近的 Claude / Codex / Hermes / pi / omp / dsh 会话,回车恢复。

| agent | 怎么记住 | 丢了之后 |
|---|---|---|
| Claude Code | hook(`resume-hooks/install.sh`) | 自动恢复 |
| Codex | hook(同上,第一次开 Codex 时要确认一次「Trust all and continue」) | 自动恢复 |
| Hermes、pi | 不用装:自己上报恢复命令,core 原生恢复 | 自动恢复(要在 hc 新建且带 keep 的终端里;pi 得发过一条消息) |
| dsh-tui | 不用装:mod 按「同目录最新的会话」猜 | 同目录只有一个 dsh-tui 终端时自动恢复 |
| omp | 不用装,但它上报的命令不带会话 id | 只能右键手动恢复 |

①里的 hook 是可选的,只支持本机,往 `~/.claude/settings.json` 和 `~/.codex/hooks.json` 各追加一条
SessionStart;装之前跑的会话不会被记住。
详见 `resume-hooks/README.md`;判断逻辑在 `mods/hanfang-resume/core.js`(纯逻辑,有单测)。

侧栏(`mods/hanfang-sidebar`)的滚动条只在滚动时出现,停下后自动淡出,平时不占视线;滑块是直角的(Herdr 没有改形状的接口)。
机器备注(`mods/hanfang-sidebar`):侧栏每台机器的名字右边有个便签图标。点开可以查看和编辑这台机器的备注,
每条是「名称:值」,名称和值都自己定,比如「登录方式:跳板机 10.0.0.1」。改完自动保存,有备注的图标会亮起来,
鼠标停在图标上能直接看全部内容。弹层默认是查看状态(备注当文本看,名称是小标题,值按行排,
多行原样显示);点右上角「编辑」才出现输入框,改完点「完成」或按 esc 回到查看。底部输入框可以快速添加:写「登录方式:xxx」回车,粘贴多行就一次加多条,
名称相同的会覆盖旧的。值可以写多行(回车换行)。断连的机器也能看备注。只存在本机的 app 里,不会同步到别的电脑。

机器卡片(`mods/hanfang-sidebar`):在**机器栏的一行上右键**,先看到这台机器现在的样子,再做操作。
上面是连接状态(已连接 / 未连接)、标签和备注,有多少显示多少,没有的写「还没有标签」「还没有备注」;
点一个标签就按它筛选(和在行里点标签一样),「编辑」进去改标签或改备注。
下面是操作:「折叠分组」(折叠后变成「展开分组」);连得上的机器有「新建空间」,连不上的有「重连」。
按 esc 或回车关掉卡片。

标签上的图标(`mods/hanfang-tabs`)每个窗格一个,画法同侧栏:agent 的图标跟状态着色,运行中慢闪烁;
终端回到 shell 后保留上一次程序的图标。编辑器、文件、变更、差异四种面板在标签栏里各有一个图标(铅笔、
文件夹、分支、带加减的文件),表在 `mods/hanfang-tabs/mod-icons.js`。**没起名的标签显示会话标题**(`mods/hanfang-tabs`):里面跑着
Claude Code、omp、Codex 这类 agent 时,标签上显示它的会话标题(如「青海H200 隧道」)而不是序号;
拿不到可用标题(纯终端、pi、Hermes 等)时仍显示序号。F2 起过的名字始终优先。**普通终端也有结束状态**(可选,需装 shell 钩子):
一条命令跑完,终端不在焦点时图标按结果上色——成功用主题里「已完成」的颜色、失败用红色;
拿到过焦点之后变灰,直到下一条命令结束。**命令进行中,侧栏和标签里的图标慢闪烁**也靠它:Herdr 认不出
前台程序时(macOS 的 `top` 带特权,读不到它的命令行)会按 shell 处理,钩子在每条命令开始、结束时通知,
图标照样闪;agent 的图标不看它,只认 agent 自己报的状态。钩子是 `shell/hanfang.zsh`,和命令历史是同一个文件,
装法见下面「按终端保存命令历史」。没装钩子的终端照旧靠 Herdr 自己的判断。

**按终端保存命令历史**(可选,同样要改 ~/.zshrc):Herdr 重启后 shell 会被重建,原来只存在内存里的
命令历史会丢。装上后每个终端写自己的历史文件(`~/.local/state/herdr/hanfang-history/<终端编号>.hist`),
重建出来的 shell 读的还是这个文件,上方向键翻到的仍是这个终端之前敲过的命令。
每个终端自己的文件最多留 2000 条。
**公共历史**:各记各的以后新开的终端是空的,所以同一个钩子还维护一份公共历史(同目录下的 `_all.hist`,
最多留 1 万条):每个 Herdr 终端每跑一条命令也往里追加一行;shell 启动时把它读进内存。效果是
新开的终端一上来就有全部历史,上方向键先翻这个终端自己的命令、翻完接着是公共的,Ctrl-R 两边都搜得到。
公共历史只读进内存,不写进终端自己的文件。文件第一次建的时候把 `~/.zsh_history` 最近的命令导入一份
(只导入这一次,`~/.zsh_history` 本身不动)。
只对装上之后启动的 shell 生效(zsh 只在启动时读 ~/.zshrc):已经开着的终端要等它的 shell 重启
(比如在里面执行 `exec zsh -l`)才切过来,在那之前它照旧用原来的历史文件。
历史是明文,命令里带过的密码之类会留在里面;只支持 zsh、只管本机。

历史文件的删除也是自动的,但只认一种情况:Herdr 明确回答「没有这个终端」(`hc get` 返回
`not_found`)时,几秒内删掉它的 `.hist`。只关掉标签不算——Herdr 还把这个终端留在已结束列表里,
历史跟着保留,等这条记录从 Herdr 里移除(`hc rm <终端>`)才删。连不上 Herdr、回答看不懂、
终端只是暂时没出现在列表里,一律不删。所以要彻底清掉一个终端的历史:先 `hc rm` 它。Herdr 或 mod 没运行的时候终端被移除了也不怕:
mod 启动时和之后每 10 分钟列一次历史目录,文件对应的终端不在列表里,就去问 Herdr,规则同上。
公共历史 `_all.hist` 不对应终端,不在这套清理里。

**装法**(汉坊的 shell 钩子都在 `shell/hanfang.zsh` 这一个文件里:命令历史 + 命令开始/结束状态,
在 `~/.zshrc` 加一行,两个都生效):

```sh
shell/install.sh          # 在 ~/.zshrc 加一行,直接 source 仓库里的钩子文件
shell/install.sh --remove # 回滚
```

以前分两个钩子(`shell-history/`、`shell-status/`)各加一行的装法,跑一次 `shell/install.sh` 会换成这一行。

目录不用另外记:shell 重建后 Herdr 自己会回到原来的目录。

只对 zsh、只对装了钩子的那台机器上由 Herdr 开的终端生效(远程机器要另外装)。钩子每次装进一个新 shell 时
会往终端上报一条 `end`(不算运行中、也没有结果),用来清掉 shell 在命令中途被杀时留下的「运行中」。

运行依赖(缺失只影响对应面板):GitHub CLI(branch-pr)、`LINEARAPIKEY` 环境变量(branch-issue)。
可选:Neovim(herdr-nvim,见上文);Poppler 或 MuPDF、LibreOffice、python-calamine(编辑器里预览 PDF、Office 文档、工作簿),没有时对应文件只能用别的应用打开。

不需要改 Herdr.app 本体。

以上完成后,窗口框架(侧栏、标签栏、右键菜单、通知)即为中文。继续两步得到完整中文:

**第二步(社区面板中文化)已并入 install.sh**——新机器上安装器自动拷入 zh-mods-patch(引擎和字典
每次从仓库同步到现场,原版快照 pristine/ 不动)
并对社区 mod 跑字典汉化(幂等,pristine/ 快照自动生成,`--restore` 可还原)。
需要手工重跑时:`~/.config/herdr-app/zh-mods-patch/apply.sh`。

**第三步(可选):原生界面中文化**——设置页、命令面板、欢迎页等,
见下节 zh-patch。

**第四步(可选,本机跑 Hermes 则推荐):Hermes agent 集成**

让 Herdr 把 hermes 终端识别为一等 agent:专属图标、真实状态(干活/
完成/需要你)、上下文 token 用量与进度条。mod 侧已随第一步装好;
hermes 侧的状态桥是**独立三件套——不随汉坊包安装、不随 ~/.hermes
数据迁移,换新机必查**(2026-11-23 换机漏装实录):

```sh
cd hermes-bridge && ./install.sh   # ①hook 脚本 + ②六事件注册 + 一次性授权
```

③ launcher 自报段:install.sh 之后按 `hermes-bridge/README.md`
「可选:启动自报」给 `~/.local/bin/hermes` 补上;hermes 升级会重新
生成 launcher,届时需重加。

> 给安装代理:本步**先检测、必询问**。检测三项:
> `ls ~/.hermes/agent-hooks/herdr-status.py`、
> `hermes hooks list | grep herdr`、`grep 7501 ~/.local/bin/hermes`。
> 有缺项时向用户说明「未装则 hermes 终端只显示普通图标;安装会写
> ~/.hermes/config.yaml 的 hooks 注册并跑一次授权」,由用户选择装或
> 不装;三项齐全则跳过。不得当作普通可选依赖默默略过。

> 给安装代理:zh-mods-patch 按字典就地修改已安装社区 mod 的文案
> (幂等,pristine/ 快照自动生成,`--restore` 可还原);zh-patch 会原地替换
> 并锁定应用自带的 9 个界面文件,执行前先 `herdr-app --version` 确认目标机
> 是 0.1.21(译文按此版本逐行对齐),并向用户说明操作与回滚方式。

## 可选:原生界面中文化(zh-patch)

`zh-patch/` 把设置页、命令面板、欢迎页、更新内容、反馈,以及
confirm(关闭确认)、prompt(重命名)、peek(偷看)、help(快捷键)
九个「应用每次启动会重写」的文件原地中文化并加文件锁:

```sh
cp -R zh-patch ~/.config/herdr-app/
~/.config/herdr-app/zh-patch/apply.sh          # 应用中文并锁定
osascript -e 'quit app "Herdr"'; sleep 3; open -a Herdr
```

执行时机:装包后跑一次并重启即可;文件锁跨 Herdr 重启、跨系统重启一直有效,
日常使用无需再跑。唯一需要重跑的时机是 Herdr 升级后——不跑的后果是设置页
等界面保持中文但停留在当前版本,新版新增的选项不会出现(不会崩溃)。
`apply.sh --status` 随时查看九个文件的锁定状态,`--restore` 一键回滚英文。
译文与 0.1.21 源码逐行对齐,升级后需重新移植再 apply。

## Windows 支持范围

汉坊主要在 macOS 上开发和验证,Windows 没有官方支持。下面是按代码核对的现状("Windows 上的实测"
来自 issue #1,一台 Windows 11、Herdr 0.1.21 的机器):

| 部分 | Windows 上的情况 |
|---|---|
| `hanfang` 布局、汉坊自己的 mod、`-zh` 文案、`zh-mods-patch` 字典汉化 | 可用(Windows 上实测:29 个 mod 逐个 `herdr-app check` 全部通过,切换到 `hanfang` 布局后状态里没有报错) |
| `install.sh` | 跑不了:需要 bash、`rsync`、符号链接和 `python3`。目前的做法是照着它的步骤用 PowerShell 手动复制安装(见下) |
| 界面汉化 `zh-patch` | 仅 macOS:它靠 macOS 专有的文件锁定命令防止 Herdr 启动时覆盖,Windows 上文件锁不住。设置页、命令面板、欢迎页、反馈页、更新说明和确认/输入/帮助弹窗保持英文 |
| PR 面板(`branch-pr`)、议题面板(`branch-issue`) | 不可用:它们带的辅助程序是 macOS(arm64)版,Windows 上无法运行 |
| `herdr-nvim` | 只在它当初安装的那台机器上可用:启动脚本里写的是那台机器的路径。要换机器需要重跑它自己的安装 |
| 依赖 `sh` 的功能 | 一部分不可用:Git for Windows 自带 `sh`,但默认不在 PATH 里。变更面板(`git-panel`)会自己去找它;其他直接调用 `sh` 的地方(机器列表、移动标签、恢复会话、子代理窗格、旧文件面板,以及社区来的编辑器预览、文件面板的外部程序、nvim 文件树)在 Windows 上会报找不到程序 |
| 快捷键 | 未验证:键位表里写的是 `cmd-*`,Herdr 在 Windows 上是否把它当作 Ctrl 还没有确认 |

手动安装的步骤和 `install.sh` 相同:把 `install.sh` 里列出的汉坊自己的 mod、`layouts/hanfang.json`、`programs.json`、
`my-icons` 和主题链接到 `%USERPROFILE%\.config\herdr-app` 下对应的位置(Windows 上建符号链接需要开发者模式或管理员权限,
做不到就复制);社区的 mod 原样复制到 `mods` 下,再运行 `python3 zh-mods-patch/apply.py` 打汉化补丁;最后运行
`herdr-app do layout.switch --name hanfang`。

**已知但不打算在 Windows 上处理的地方**:旧文件面板 `hanfang-files` 在没有 `trash` 命令的系统上会把文件直接删除,
而确认框写的是「移到废纸篓」。汉坊布局已经不用这个面板(文件树用的是 `file-explorer`),请不要手动打开它。

## 升级

Herdr 升级后,把每个 `mods/<name>-zh` 与新版 `mods/<name>` 逐对 diff,
把功能差异移植进 -zh 版本(保留中文文案);`mod.json` 的
`cloned_from.version` 记录当前同步基线。zh-patch 同理
(`--restore` → 升级 → 移植 → `apply.sh`)。

## 语言说明

窗口框架、终端右键菜单、通知、状态栏、工作树对话框、设置页(zh-patch)为中文;
better-* 与 branch-* 社区面板为英文原版。品牌「Herdr」、术语 agent、
键名 Esc、主题名有意保留英文。macOS 菜单栏菜单项与应用自身 toast
在二进制里,无法翻译。

## 致谢与许可

- Apache-2.0,见 [LICENSE](LICENSE)、[NOTICE](NOTICE)
- better-tabs / better-changes / better-icons / branch-pr / branch-issue 来自 [munza/herdr-mods](https://github.com/munza/herdr-mods)(Apache-2.0);
  hanfang-files、hanfang-sidebar、hanfang-tabs 分别由其 better-files、better-sidebar、better-tabs 衍生
- herdr-nvim / herdr-nvim-header 来自 [ChmaraX/herdr-nvim](https://github.com/ChmaraX/herdr-nvim)(MIT,header 有本地修改)
- file-explorer / file-editor / editor-links 复制自 [stefanoginella/herdr-powertools](https://github.com/stefanoginella/herdr-powertools)
  (2026-12-15 的主干 `0c7c7c7`,packages 下的 file-explorer、file-editor 两个包),界面文字改成了中文;
  file-explorer/icons 里是 Material Design 图标(MIT,许可见该目录的 LICENSE)。上游仓库是 Apache-2.0(它的 LICENSE、NOTICE 里也写明了包含源自 Herdr 的文件)
- git-panel / git-diff 原样复制自同一个仓库同一次主干的 packages/git-panel、packages/git-diff(界面没有改成中文)
- `mods/*-zh` 与 `zh-patch/` 基于 Herdr 自带 mod 与 frame 源码翻译;
  zh-patch 部分译文借自 [yzj160212/herdr-zh](https://github.com/yzj160212/herdr-zh)(Apache-2.0)
- 图标来自 [Lucide](https://lucide.dev)(ISC);主题配色 Catppuccin Mocha
