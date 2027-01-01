# AGENTS.md — 汉坊仓库工作须知

给在本仓库干活的 agent(任何品牌)。人读 README.md,功能的细节在 FEATURES.md,各部分的构成和升级移植的步骤看 RECIPE.md;这里是**协作规则与坑**。README 只写每个功能做什么,边界情况和限制写进 FEATURES.md。

## 这是什么

Herdr 桌面版的中文工作台发布包:布局 `hanfang.json` + mod 全家桶 + 三层汉化。
运行现场在 `~/.config/herdr-app/`。仓库的约定位置是 **`~/.config/herdr-app/hanfang`**
(2026-12-10 定:Herdr 主目录下的子文件夹,和 mods/、layouts/ 平级;Herdr 只读自己的 mods/、
layouts/ 等固定位置,不会把它当成模块或布局,里面的文件变了也没反应——实测过 CPU 无变化)。
本机 2026-12-10 已从 `~/projects/ziyht/herdr-hanfang` 搬到这里;仓库再搬家后重跑 install.sh 即可(它会重建断掉的链接)。
**符号链接架构(2026-11-24 起):仓库即现场**——
自有件(布局、hf-* mod、programs.json、my-icons、主题)由 install.sh 符号
链接进现场,改现场=改仓库,git status 即时可见,无回写问题;例外件(社区 mod、
zh-patch/zh-mods-patch 工具目录、keys.json、hermes-bridge)仍为拷贝/合并(zh-mods-patch 的引擎和字典
由 install.sh 每次从仓库同步到现场,只有 pristine/ 快照是现场自己的),
**只有这些才有"两边同步"**,改完现场记得拷回仓库。keys.json 由 install.sh 第 3 步
只合并一条 `cmd-p → mod.open:hf-picker`(Herdr 默认值或缺失时才写,自定义绑定不覆盖)。
install.sh 第 5 步只读检查 zh-patch(装过才检查):记录的译文版本 ≠ Herdr 版本、或本机的界面文件
和仓库 `zh-patch/zh/` 不一致时提醒并给出更新命令,**不代为应用或还原**(那要改应用自带的文件,由用户决定);
2026-12-29 加,起因是 0.1.21 的译文移植好后一直没装到本机。目标文件清单从 `zh-patch/apply.sh` 的
TARGETS 里解析,不要在 install.sh 里另抄一份。

## 四层架构(改动前先定位你要动的层)

1. **布局层** `layouts/hanfang.json` — 窗口结构,树形 JSON,热重载
2. **`hf-*` 翻译族** — shipped mod 的中克隆(hf-menu 等),按 0.1.21 源码逐行对齐
3. **zh-mods-patch 字典** — 社区 mod 英文底版 + dicts/*.json 就地替换;
   **不变量:`pristine/<mod>` + dict == 现场 mod**,任何改动后必须复核
4. **hf- 自制/分叉族** — 我们自己的东西,一律 `hf-` 前缀:
   - `hf-settings` 配置页(2027-01-01):入口是侧栏页脚「设置」旁边的「汉坊」(按钮画在 `hf-workspace-chrome/main.js` 的页脚里,
     只有这个 mod 有页脚;点它 `run("mod.open", { name: "hf-settings" })`),窗口是 mod.json 里
     `overlay.kind = "dialog"` 的弹层(mod.json 里写的是 780 × 620),Esc / 点窗口外由 Herdr 负责。
     界面是「左栏 + 右栏」:左栏四个分类(侧栏、标签栏、会话恢复、mods),右栏顶上一个搜索框,
     按 `/` 聚焦,Esc 先清空搜索、再按一次才关窗口;底下是底栏(和默认值不同的项数、「全部恢复默认」)。
     每一项的含义见 FEATURES.md 的「配置页」。文件分工:
     - `main.js` 只管画面;`layout.js`(不 import herdr)管分组、每张卡片标题旁的摘要、变暗的原因文案、
       搜索过滤和「和默认值不同」的计数,**分组信息只写在这里,不写进 `prefs.js`**;
       控制这一类的逻辑要改,先改 `layout.js` 并补 `test/layout.test.js`。
     设置的读写规则:
     - 所有设置放在共享状态的**一个键** `hanfang.settings`;纯逻辑在 `mods/hf-settings/prefs.js`(不 import herdr):
       `loadPrefs` 读并用默认值补缺,`effective(obj)` 算出联动后的结果,`savePrefs(io, patch)` 合并保存,`restoreDefaults`
       全部恢复,`ITEMS` 是配置页的条目表,**加开关先在这里加一项,再到各 mod 里读**。
     - **用设置的 mod 在每次 `render()` 开头现读**(`const hf = effective(loadPrefs({ shared, setShared }))`,之后只用 `hf`),
       不要在图标、行这类每个元素都会调的函数里再读——`setShared` 之后 Herdr 会让所有 mod 重新渲染,所以改动立即生效;
       读写在侧栏、标签栏的悬停清单、Agents 列表之间共用同一份设置。
     - mod 之间不能互相 import,所以 `prefs.js` 在 `hf-settings`、`hf-sidebar`、`hf-tabs`、`hf-resume`
       各有一份**逐字节相同**的副本,`hf-settings/test/copies.test.js` 会比对。改 `prefs.js` 时四份一起改
       (改完各拷一份),再跑 `node --test mods/hf-settings/test/`。
     - 联动集中写在 `prefs.js`:`effective`(`tipSections` 要悬停清单和按目录分组都开着,`groupBranch` / `showBranch`、
       `rereadSec` 跟着分支开关),`itemDim` 决定配置页上哪几行变暗,`tagBarShown`(筛选中工具条临时出现)。
       各 mod 只认 `effective` 的结果,不要在自己的代码里重复写这些条件。
     - Agents 列表的折叠状态不在设置键里,单独存 `hanfang.agents.folded`(`loadAgentsFold` / `saveAgentsFold`),
       「恢复默认」不动它。
     - 在 Herdr 里踩过的坑:弹层里关自己要用 `closeOverlay(props().overlay)`,不带 id 的 `closeOverlay()` 什么都不做;
     弹层 View 的 `init` 等弹层第一次画出来才跑;mod.json 的 palette 只在启动时读,往里加命令后要
     `app.restart`;`herdr-app do <mod>.<命令>` 不把参数交给 mod 的 `nextCommand()`。颜色只用 `theme()`
     的主题色,不写死色值。「mods」页的名单在 `mods.js`(`MODS`),按目录名分组(`hf-` 开头是「汉坊 mod」,其余是「社区 mod」);
     依赖表在同一文件的 `DEPENDS`,加一个 mod 或者让它引用另一个 mod 时都要跟着改。
     行上的「功能」在 `FEATURES`(每个 2–5 个名词短语,用顿号分开,写之前先对照 mod 的代码);哪些 mod 行上有「配置」
     在 `SETTINGS_PAGE`,「汉坊改动」(类别加具体内容,只收社区 mod)在 `HANFANG_EDITS`。社区 mod 按来源的仓库分组,用的是
     `upstreams.js` 里各 mod 的 `repo`;上次选的组(「汉坊 mod」或「社区 mod」)记在共享状态 `hanfang.mods.group`(不在设置键里,「恢复默认」不动它)。
     依赖按代码里的引用算
     (import、按名字打开弹层、调它的命令),只在图标文件里出现的名字不算;被依赖的 mod 在这一页不能停用。行上的英文名就是目录名。
   - 版本号:每改动一个汉坊 mod 的实质内容(逻辑、界面、文案),就把它 `mod.json` 里的 `version` 加 1
     (修订号;功能有增减时加次版本),格式是「主版本.次版本.修订号」。`node --test mods/hf-settings/test/` 会检查每个 `hf-` mod 都有
     这样格式的版本号,因为「mods」页和它的搜索都要显示这个号。
   - `hf-sidebar` 的轨道视图 views/rail.js(空间行+终端图标横排);侧栏只有一个 mod
   - `hf-sidebar` better-sidebar 的分叉(agents 视图增强)
     机器备注:机器头上的便签图标 → 弹层 `views/machine-notes.js`(每台机器一组「名称:值」),
     存 shared("hanfang.machine.notes"),key 与机器标签一致(机器名 / 本机 "__local__"),纯逻辑在
     `notes.js`(不 import herdr,单测 `node --test mods/hf-sidebar/test/`)。机器删掉后备注不跟着删。
     机器卡片:机器头右键 → 弹层 `views/machine-card.js`(连接状态 + 标签 + 备注,底部是折叠/重连/新建空间;
     「编辑」按钮关掉卡片再打开标签或备注的弹层)。折叠状态(机器卡片里也能改,轨道每次渲染现读 localStorage
     "rail.machines.folded")和重连状态 RECONN 两边共用,连同卡片的高度估算都放在 `machinecard.js`
     (不 import herdr,有单测)。
   - `hf-sidebar` 轨道的三层色块(`views/rail.js` 的 `spaceRow` 标题行、`chips` 终端区、`machineHeader` 机器行,
     尺寸常量 `CARD`):轨道里不画边框和分隔线,机器行、标题行、终端图标区各用一种底色,一个空间的标题行和终端区上下相接。
     配色规则在不 import herdr 的 `railcolors.js`(`over` 把半透明主题色叠在底色上,`railPalette` 给出全部色块),
     每次 `render()` 用 `cardStyle()` 算一次;单测 `test/railcolors.test.js` 检查深色、浅色主题下相邻色块都分得开,
     改配色要让它继续通过。没选中的空间三块底色都很淡,选中(强调色)和悬停(更淡的强调色)都只换标题行的底色;`test/railcolors.test.js` 里写死了 ink、paper 下的实际色值,改配色要一起改。拖动排序时的落点线是唯一还会出现的线条。
     终端图标靠 `flex_wrap` 自然换行,没有自己估算一行放几个,别再加。
   - `hf-sidebar` 空间里的终端图标按目录分组:规则在不 import herdr 的 `termgroups.js`(`groupPanes` 建目录树并
     合并单链、折叠状态 `loadDirFold` / `dirOpen` / `toggleDirFold` / `pruneDirFold`,存共享状态 `rail.term.dirs.folded`),
     单测 `test/termgroups.test.js`。`views/rail.js` 的 `termGroups` 每个空间存一份分组快照,只在「安静」时按新目录重排
     (鼠标不在该空间色块上、没在拖动、没有终端在运行),成员增减时立刻重排;窗格目录每帧只取一次(`paneList`,
     `render()` 开头清空),别在分组或图标里再调 `panes()`。`paneBusy` 是图标状态和换组时机共用的「是否在运行」判断。
     分组标题行(`groupHead`)没有底色和线条,不要再加色块。
   - `hf-sidebar` 分组标题上的 git 分支:解析在不 import herdr 的 `githead.js`(`parseHead` 读 `.git/HEAD`,
     `gitdirPath` 解析 worktree 的 `.git` 文件,`branchOf` 从目录往上找到仓库根,`branchLabel` 决定显示的字,游离 HEAD 显示
     提交号前 7 位;单测 `test/githead.test.js`)。只用 Herdr 的 `readTextFile` 读文件,不启动 git。结果记在
     `views/rail.js` 的 `this.git`(「机器|目录 → 分支」,null 是查过了、不是仓库),由 `refreshBranches` 填:画的时候不读文件,
     图标区里出现没有记录的目录时(`gitDirty`)下一秒补查,窗口看得见时每 5 秒重读一遍,看不见时不定时重读。两个在 Herdr 里
     踩过的坑:读它的常驻循环必须在 `init` 里用 `cx.spawn` 启动,在 `cx.timer` 回调里起的读完之前就被收走;超时定时器用
     `cx.timer.after`(`githead.js` 的 `sleepOf` / `readIn`),mod 运行时里调用 `clearTimeout` 会抛错,抛错后别让「正在读」的标记
     一直留着。`init` 里直接读没有用(那时 `spaces()`、`panes()` 还是空的)。
     分支图标和分支名(`branchTag`)只是标注:点击不冒泡,免得触发行上的折叠或拖动;
     只有一个目录的空间(`root.single`)没有标题,分支画在图标行末尾(`chips`)。悬停清单的目录名一行同样带分支(`hf-tip`
     的 `header`,取 `l.branch`、悬停看 `l.full`)。
   - `hf-sidebar` 机器头和空间行的用户标签:按行里剩余的宽度决定画几个,放不下的折成「+N」。
     宽度取轨道主体 `rail-body` 的 `on_size_change`,估算在 `tagfit.js`(不 import herdr,单测在同一目录);
     空间标题行的左右外边距 `TAG_FIXED.space` 里按 `CARD.margin`、`CARD.pad` 同样的数算(改一处要改另一处);
     点行里的一个标签就切换筛选里有没有它(筛选是 AND;筛选中也照常画行里的标签,可点的标签悬停变色);
   - `hf-tip` 悬停信息弹层
   - `file-explorer`(顶栏「文件」面板)/ `file-editor`(编辑器,面板里点文件后在同一个标签页里打开)/
     `editor-links`(⌘ 点击终端里的路径):三个一起取自 stefanoginella/herdr-powertools 主干(各自的提交号见本段末尾),界面文字直接写成了中文,做法同 hf-tabs;mod.json 里指令面板的标题和分组名也改了,
     `words` 搜索词保留英文。内部名字没改:mod 名、指令 id(`file-editor.*`、`file-explorer.*`)、共享状态的键在三个 mod
     之间互相引用,要改名得三个一起改,并同步 layouts/hanfang.json。布局 root 的 `link_handlers` 里只有 `editor-links`
     (原来排在它后面的 `hf-links` 已删,见下文)。上游的 `*.test.mjs` 引用上游仓库的 `docs/tests/mod-view.mjs`,拷到这里跑不起来
     (原样,不是汉化弄坏的);其中的文案断言已跟着界面改成中文。改文案时按整条字串替换,不要用正则去碰
     shell 脚本、正则和按键名里的英文。这三个 mod 装在 COMMUNITY_MODS 里(拷贝到现场),不走字典汉化。
     (2027-01-01 更新到上游主干:file-explorer 是 `7e4186c`(2026-12-25),file-editor 是 `ac48316`(2026-12-30),editor-links 是 `2b4ec19`(2026-12-20)。
     更新前 file-explorer / file-editor 的底版分别是 `f7c6b2f`、`53e0ae9`(都是 2026-12-14);原先记的 `0c7c7c7` 在上游仓库里找不到这个提交,已作废;
     依据见下文「社区 mod 的上游版本」。)
   - `git-panel`(顶栏「变更」面板,取代了布局里的 better-changes)/ `git-diff`(差异查看器,「文件」右键的「打开差异」
     「打开历史」打开的就是它):原样复制自 stefanoginella/herdr-powertools 主干的 packages/git-panel、
     packages/git-diff(2026-12-15 加进仓库时是 `304c7c7`,2027-01-01 更新到 git-panel `ac48316`、git-diff `25d54f0`,都是 2026-12-30 的),界面还是英文,不走字典汉化。file-explorer 的 `menu.js` 按名字探测 `mods/git-diff/mod.json` 在不在,
     不在就不列这两项。git-diff 只显示指定的一个文件或提交,不能当面板入口单独打开。
   - 早期的四个 mod 已于 2027-01-01 从仓库删掉:`hanfang-files`(早期「浏览」面板)、原版 `better-tabs`、`better-changes`
     (早期「变更」面板)和 `files-zh`(Herdr 自带文件浏览器的汉化版)。**不要再把它们加回 OWN_MODS / COMMUNITY_MODS**,
     也不要恢复 `zh-mods-patch/dicts/better-changes.json`。`branch-pr` 不再探测 better-changes:点 PR 里改动的文件,始终在浏览器里
     打开这个 PR 的文件列表。还被引用、所以留下来的一个:`hf-new-menu`(标签栏「新建标签页」按钮 `openOverlay({ mod: "hf-new-menu" })`
     打开它)。`better-icons` 的图标原来由 better-changes 读;仓库里的代码已经不读它,但配置目录里装着的社区 mod `better-files`
     仍按路径读 `mods/better-icons`,所以还留着。
     配置目录里旧的 `main-zh` 布局(汉坊最早那个版本的 `layouts/main-zh.json`)引用的 mod 都已经删掉或改名,Herdr 的布局列表里
     也没有它;这个文件和它在 `layouts/.state/` 里的状态文件已于 2027-01-01 删除,不要加回来。
     `herdr-nvim` 和 `herdr-nvim-header` 也已于 2027-01-01 删掉(owner 不再用 Neovim,本机也没装):窗格标题栏改回由 `hf-pane` 直接画
     (写法同 Herdr 自带布局的 `pane.header.content`),不要把这两个加回 COMMUNITY_MODS 或 `zh-mods-patch/dicts/`。
     `hf-links`(「终端路径点击」,⌘ 点击路径时先交给 herdr-nvim 打开)也已于 2027-01-01 删除,它的作用已经没有了:
     ⌘ 点击终端里的路径现在只由 `editor-links` 接,不要把它加回 OWN_MODS 或布局的 `link_handlers`。删 mod 之前要搜过整个仓库、`layouts/`、
     `keys.json`、`shared.json` 和其它 mod 的 `openOverlay` / `run("tab.new")`。
   - `hf-tabs` 标签栏:复制自社区 better-tabs(munza/herdr-mods 3.0.0),文案直接写成中文,
     之后按汉坊的需要改,和原版不再同步(mod.json 的 `cloned_from` 只是来源说明)。汉坊自己的改动在 views/pane-icons.js:标签里每个窗格一个图标
     (画法同侧栏轨道,最多 4 个,超出并成 +N,点图标选中标签并聚焦该窗格)。图标记忆与侧栏一致:
     终端回落 shell 后保留上次程序的图标(灰调);标签栏自己记在 localStorage `tabs.lastProg`,
     拿不到时读共享状态 `hanfang.lastProg`——那是 hf-sidebar 的 rail.js 存/公布自己的记忆
     (`rail.lastProg`)时顺手发布的,两边模块启动先后不定,所以要现取、不要在 init 里拷贝。
     标签的名字在 title.js(`tabLabel(tab, panes())`,单测 test/title.test.js):起过名的标签
     (`tab.named`)照旧;没起名的优先显示里面主窗格的终端标题——agent 会把会话标题写在那里,
     先挑跑着 agent 的窗格——路径、user@host、agent 自己的默认名字(pi 的「π - 用户名」、
     「Claude Code」)不算;拿不到可用的就还是 Herdr 给的序号。只改显示,不调 tab.rename。
     侧栏 Agents 列表(`hf-sidebar/views/agents.js`)用同一套规则,纯逻辑拷贝在
     `hf-sidebar/title.js`(mod 之间不互相 import),改一边要改另一边。一行不能先用
     `AgentInfo.tab_name`:没起名的标签它就是序号。悬停空间行里的终端图标弹出的清单
     (`views/rail.js` 的 openTip,hf-tip 弹层)也按这条链:起过的标签名 > 会话标题 > 序号。
     清单按目录分段和图标区共用同一棵树(`termgroups.js` 的 `tipSections`;`chips` 把根一路传到 `chip` 的 `tipHover`),
     目录名那一行是 `lines` 里 `head: true` 的项,由 `mods/hf-tip/main.js` 画成一行灰字,长路径用 `middleTrim` 省略。
     普通终端的命令开始/结束状态:shell 钩子 `shell/hanfang.zsh` 用 `hc label`
     往终端上打 `hanfang.cmd=<run|ok|fail|end>:<毫秒时间戳>`,两处读 `terminals()[i].labels`:
     标签栏(`hf-tabs/views/pane-icons.js` 的 `commandState`)按 ok/fail 给图标上成功/失败色——成功用
     `t.done`、失败用 `t.blocked`(与 agent 一致;catppuccin 主题里 done 是蓝色不是绿),只认时间戳更新的;
   - 面板(mod 窗格)的图标:标签栏(`hf-tabs/views/pane-icons.js` 的 `paneIcon`)读共享状态 `mod-icons`
     (mod 名 → svg 路径),一般由各 mod 自己发布。社区复制的 file-editor、file-explorer、git-panel、
     git-diff 不发布,由标签栏替它们发布(`hf-tabs/mod-icons.js` 的 `MOD_ICONS`,图标在 `hf-tabs/icons/`,
     要用 `stroke="currentColor"` 的线条 svg 才着得上状态色)。新增面板没登记就会显示成「?」。
     侧栏(`hf-sidebar/cmd.js` 的 `commandRunning`,`views/rail.js` 的 chip)最新一条是 run 就让普通
     shell 终端的图标慢闪烁。为什么需要:带特权的程序(`/usr/bin/top`)Herdr 读不到命令行,
     `program` 回落成 shell,`running(p)` 判成没在跑。agent 终端不看这个标签(agent 整段会话都是一条
     命令,标签会一直是 run)。`end` 是钩子装进每个新 shell 时后台报的,用来清掉 shell 被杀后留下的 run。
     「开始」前台写(保证顺序,约 20ms)、「结束」后台写。
     汉坊的 shell 钩子都在这一个文件里(命令历史 + 命令开始/结束状态),别再拆成第二个文件、第二行
     ~/.zshrc(owner 要求放在一起);加新的 shell 钩子就加进这个文件,段落之间不能 `return`(文件还有下文)。
     钩子是可选项,装它要改 ~/.zshrc——`shell/install.sh`,**先问用户**;只支持 zsh、只管本机。
   - 侧栏滚动条(`hf-sidebar` 的 `views/rail.js`、`views/agents.js`):`mode("scrolling")`,只在滚动时出现、
     停下后自动淡出。Herdr 自带滚动条的 `.mode()` 只有「何时显示」一个选项,形状(圆角、粗细)和颜色没有接口,
     要圆角只能关掉自带滚动条自己画(owner 决定先不做)。别改回 `"always"`。
     ~/.zshrc 那一行直接 source 仓库里的文件(约定位置下每台机器路径相同),不经 ~/.local/share 中转
   - `hf-move` 把整个标签页移到同机器的其它空间:直接改那台机器 core 的布局文档
     (`hc connect` 的 doc.get / doc.set,带版本号,被拒就重读再试),不用 park + hc label
     ——那条路 Herdr 认领时会把窗格压成等宽一行,分屏结构就没了。纯逻辑在 move.js,
     有单测 `node --test mods/hf-move/test/`;真实操作在 io.js
   - 按终端保存命令历史(可选):在同一个钩子文件 `shell/hanfang.zsh` 的第一段,由 ~/.zshrc source,只在有
     `HC_TERMINAL_ID` 的终端里生效,把 `HISTFILE` 指到 `~/.local/state/herdr/hanfang-history/<终端编号>.hist`
     (`incappendhistory`,关掉 `sharehistory`,每个终端自己的文件最多 `SAVEHIST`=2000 条,内存里的
     `HISTSIZE`=13000 要装得下公共历史 + 自己的)。装它要改 ~/.zshrc——
     `shell/install.sh`,**先问用户**;只支持 zsh、只管本机(和命令开始/结束状态是同一次安装)。
     删历史文件在 `hf-resume` 常驻副本的 `dropHistory`(main.js):见过的本机终端从 `terminals()`
     里不见满 `GONE_MS`(30 秒)才去问 `hc get`,只有 `core.js` 的 `notFound` 认可(kind 是 `not_found`
     且 message 报的就是这个终端)才 `rm <目录>/<编号>.hist`,其它回答都不删。注意 mod 里拿到的 hc 报错是
     `code 3` + `stderr` 里的 JSON(命令行里是打在 stdout),`notFound` 两边都读。关掉标签后终端还留在
     Herdr 的已结束列表里(`hc ls --all`),`hc get` 查得到,所以关标签不删,`hc rm` 之后才删。要管的编号有
     两个来源:本机终端列表里出现过的,和目录里有文件的(启动时和之后每 `SWEEP_MS` 用 io.js 的 `historyFiles`
     列一次,这样 Herdr 或 mod 没运行时留下来的文件也会被发现)。目录里还有公共历史
     `<目录>/<HISTORY_POOL>.hist`(`_all.hist`),`fileIds` 把它滤掉,它永远不删。什么时候问由 `dueSince` 定:头一次等满
     `GONE_MS`,问过但终端还在的隔 `SWEEP_MS` 再问(不然已结束的终端每 5 秒问一次)。目录不存在或
     `XDG_STATE_HOME` 下的路径没建出来时什么都不做。
     公共历史(钩子第 3 段,`HANFANG_HISTORY_POOL` = `<目录>/_all.hist`,上限 `HANFANG_POOL_KEEP` 行):
     `_hanfang_pool_preexec` 把每条命令原样追加进去(多行的写成反斜杠换行;和上一条相同的不重复写;
     不带时间戳——带时间戳的行在没开 `extendedhistory` 的 shell 里会被当成命令原文,不带的两种 shell 都读得对),
     每 200 条数一次行数,超了上限 + 1000 就在后台 `tail -n` 截到上限。shell 启动时 `fc -R` 公共文件、
     再 `fc -R` 自己的文件,所以内存里自己的在最后 = 上方向键先翻到(zsh 自己那套读文件的在这之后,重复的
     行不会再进一遍)。读内存只做一次(`HANFANG_POOL_LOADED`),手动 source ~/.zshrc 不会读出第二份。
     文件不存在时才导入一次 `~/.zsh_history` 最近的命令(去掉时间戳前缀)。
   - `hf-resume` 会话恢复:core 重启丢了 holder / holder 崩溃 / 机器重启后,终端会被重建成
     空 shell,agent 的会话就断了。三层:① agent 把会话 id 打到终端标签 `hanfang.session=<agent>:<id>`
     (`resume-hooks/`:Claude 和 Codex 的 SessionStart hook;Hermes、pi 自己上报 OSC 7577,由 core 原生恢复,
     不用 hook;dsh-tui 没法上报,mod 按「同目录最新的会话」猜并打标签;omp 只能手动,见 resume-hooks/README.md);② 布局里高度 0 的常驻副本每秒对一遍终端,
     「有标签 + 回到 shell + shell 的 pid 变了」就把 `<agent> resume <id>` 敲进去(判断在 core.js 的
     `reconcile`,纯逻辑,有单测 `node --test mods/hf-resume/test/`);③ 右键标签栏/侧栏的窗格图标
     →「恢复会话…」,列出这个窗格的上次会话和同目录最近的会话(store.js 读六家会话库,轮着排)。窗格上次用过的会话(靠标签认)排在第一行并高亮;标签是 hook 装好之前开的会话就没有,这时不高亮。
     main.js 的 `AGENT_COLOR` 要覆盖 core.js `AGENTS` 的每一个键(缺一个,列表里一出现那种会话整个弹层就渲染失败)。
     mod 里 `terminals()` 的形状和 `hc get --json` 不一样:上报是 `report: { app, state }`、`status` 是
     字符串;写判断逻辑时两种都要认(单测里两种形状各放一份)。
     改这个 mod 的代码后**常驻副本不会热重载**(弹层副本是新的),要 `app.restart` 才生效。
     几个踩过的坑:cx.timer 回调里起的任务在回调返回后就被收走,所以常驻循环用 init 里的
     `cx.spawn`;终端重建途中 `pid` 是空的;`hc send` 失败时退出码也可能是 0,要看 stdout
     (`core.js` 的 `sent`);mod 里的 `fs` 没有 stat/open,读会话文件走 `exec`。

## 安装时的注意(给代装的 agent)

- Hermes 状态桥**先检测、必询问**。检测三项:`ls ~/.hermes/agent-hooks/herdr-status.py`、
  `hermes hooks list | grep herdr`、`grep 7501 ~/.local/bin/hermes`。有缺项时向用户说明「未装则 hermes 终端
  只显示普通图标;安装会写 `~/.hermes/config.yaml` 的 hooks 注册并跑一次授权」,由用户选择装或不装;
  三项齐全则跳过。不得当作普通可选依赖默默略过。
- `zh-mods-patch` 按字典就地修改已安装社区 mod 的文案(幂等,pristine/ 快照自动生成,`--restore` 可还原)。
- `zh-patch` 会原地替换并锁定应用自带的 9 个界面文件。执行前先 `herdr-app --version` 确认目标机是 0.1.21
  (译文按此版本逐行对齐),并向用户说明操作与回滚方式。

## 硬规则

- **不要主动 git commit/push**——用户明说才动
- **不要直接编辑 `~/.hermes/config.yaml`**(工具会拦)——用 `hermes config set <key> '<json>'`
- hermes 的 launcher(`~/.local/bin/hermes`)是安装器生成的,升级会覆盖;里面的
  OSC 自报段丢了按 `hermes-bridge/README.md` 恢复
- 改 hook 脚本后 mtime 漂移:`hermes hooks revoke <cmd>` 再
  `hermes --accept-hooks -z "回复:ok"` 重授权
- mod 改动用 `herdr-app check <路径>` 验证;按名字 check 在有机器失联时会全体
  失效(已知 bug),用绝对路径
- 布局块的显示/隐藏状态存 `layouts/.state/`,不在布局文件里——查 hidden 去
  `.state`;`herdr-app do layout.show --id <块id>` 恢复
- `zh-mods-patch/dicts` 里只能放界面文案:它是对源码的整词替换,程序逻辑里比较的值(如 GitHub 审阅状态
  `"REQUESTED"`)不能翻译,否则判断永远不成立。`apply.py` 的 `--restore` 只接受合法的 mod 名
- 拼给 shell 的命令,路径、文件名、正则一律用参数传(`sh -c '… "$1" "$2"' sh <参数>`),不要拼进命令字符串;
  例子见 `hf-sidebar/views/subagents.js`
- Windows:汉坊只在 macOS 上验证,支持范围写在 `README.md` 的「Windows 支持范围」一节;新写的东西不要依赖
  macOS 专有命令(`chflags`、`osascript`、`rm -rf` 之类),实在避不开就在那一节里写明

## Hermes↔Herdr 集成要点(hermes-bridge/)

- 识别链:OSC 7501(`\x1b]7501;state=<s>:app=hermes\x1b\\`,s∈working/idle/
  done/blocked/error;blocked 带 kind=question/permission/auth)
- **回合级状态**(易踩坑):
  - `on_session_end` 是会话结束,不是回合结束——交互式会话永不触发
  - 回合结束信号 = `post_api_request` 的 `extra.assistant_tool_call_count`(0=done)
  - 等人 = `on_human_input_request`(审批/sudo/clarify 统一),**不要**用
    pre_tool_call 特判(会漏审批)
  - 被"总是允许"自动放行的命令不阻塞,状态保持 working 是对的
- 共享 gateway 架构:CLI 只是面板前端,会话与 hooks 跑在 gateway(无 tty、无
  HC_TERMINAL_ID)——无终端会话**不落盘**(物理隔离,不再参与窗格匹配)
- 状态落盘(2026-11-28 v2):hook 按 `HC_TERMINAL_ID` 写
  `~/.hermes/herdr-status/term/<终端 id>.json`({state, session_id, ts,
  context_tokens?, model?});mod 按 `pane.terminal` **直接查文件**,不猜 cwd、
  不做时效、不扫汇总表。on_session_end 删文件,7 天 mtime 兜底清扫。
  旧的根目录会话 json / `_latest.json` 已废弃(运行时自动清理)
- 上下文占比:优先读终端里 Hermes 自己渲染的页脚(`hc read --lines 12`),
  与终端显示的数字一致;JSON 的 context_tokens 只是兜底
- hook 脚本改动后必须 `hermes hooks revoke <cmd>` + 重新授权
  (`HERMES_ACCEPT_HOOKS=1 hermes -z ...` 跑一次),否则 doctor 报未授权
- GLM-5.3 窗口 1M(查 `~/.hermes/models_dev_cache.json`,勿猜)

## 验收清单(动过东西后)

- 三个 hanfang mod:`herdr-app check` 通过、无 `*.error` 文件;改过 `hf-settings` 或它的 `prefs.js` 时,
  四份 `prefs.js` 的比对在 `node --test mods/hf-settings/test/` 里;动过「mods」页或 `mods.js` 时,
  完工后确认 `~/.config/herdr-app/mods/`、`mods-disabled/` 和开始前一样(没有留下停用的 mod、没有多出 `mods-disabled/`)
- 改完 mod 要 `herdr-app do app.restart`:偶尔返回 ok 但 app 没有自己起来(等 3 分钟仍连不上),
  这时用 `open -g -a /Applications/Herdr.app` 重新打开,不要用带 `--restore-window` 的方式(会把窗口拉到前台)
- 动过 `hf-settings`:在 `mods/hf-settings` 里跑 `node --test 'test/*.test.js'`;在 `mods/` 目录里跑 `herdr-app check hf-settings`
  (在别的目录里跑,或者紧跟在别的命令后面跑,有时会报「`hf-settings` does not exist」,回到 `mods/` 里单独跑一次)。

## 社区 mod 的上游版本

「mods」页的社区 mod 一行写着来源、本地版本、上游版本,「可更新」是拿后两个比出来的。三个数都不从 `mod.json` 来:
`cloned_from.version` 是 Herdr 的版本号,不是上游 mod 自己的版本。记录在 `mods/hf-settings/upstreams.js` 的 `UPSTREAMS`,
每个社区 mod 一条:

- `repo` 是上游仓库,`kind` 是上游怎么记版本(`version` 读上游 `path` 指的 mod.json,`release` 读最新的发布标签,
  `commit` 读 `path` 目录最近一次提交),`local` 是本地这一份是上游的哪一版,`basis` 是依据。
- `local` 要写得出处。对得上的写 `version`(mod.json 里有版本号,或上游有发布标签)或 `commit` + `date`;两个都写不出来的
  只写 `imported`(本地第一次加进仓库的日期);当时记下了提交号的再加 `base`(只用来显示)。这时页面写「<提交号>(<日期> 加进仓库)」,
  没有提交号的写「未记录(<日期> 加进仓库)」,都不标「可更新」:本地是上游的哪一版不知道,
  就不拿这个日期去和上游的提交日期比(确定不了的不猜)。
  **不要猜**:定不下来就只写 `imported`,并在 `basis` 里写明试过什么。
- 核对办法:把本地文件和上游各次提交里的文件逐个比 git 的 blob 哈希
  (`gh api repos/<仓库>/git/trees/<提交号>?recursive=1`,和本地 `git hash-object` 的结果对照),从第一次加进仓库的那次提交
  (`git log --diff-filter=A -- mods/<名字>`)开始比。上游的文件被本地改过(汉化)时,以没被改过的文件为准,并在 `basis` 里写明哪些改过。
- 复制或升级一个社区 mod 之后要改 `local`。查更新只读上游、不改任何文件:结果写在
  `~/.config/herdr-app/data/hf-settings/mod-updates.json`(运行时文件,不进仓库),打开「mods」页时上一次查成功超过 24 小时就在后台再查一次,
  用 `gh`,没有时用 `curl`;查不到就沿用旧结果,页面不报错。
这五个 herdr-powertools 的 mod 现在都记提交:file-explorer 和 file-editor 是 2027-01-01 按 f7c6b2f、53e0ae9 定出底版后更新的,
底版怎么定的写在各自的 `basis` 里(汉化过的文件和上游逐个比增、删的行数是否相等,再加没改过的文件的哈希)。
- zh-mods-patch 不变量:pristine+dict == 现场(社区 mod 是例外件)
- 符号链接健康:自有件(13 mod + 布局 + programs/my-icons/主题)链接在位、无断链
  (`ls -l ~/.config/herdr-app/mods/ | grep '\->'`);例外件现场改过需拷回仓库
- resume-hooks:Claude 的 SessionStart hook 在位(`~/.claude/settings.json` 的 `hooks.SessionStart` 里有
  `hanfang/resume-hooks/claude-session.sh`;缺了跑 `resume-hooks/install.sh`)
- 新环境安装/换机后:hermes-bridge 三件套在位检查(agent-hooks/herdr-status.py、
  hooks 六事件注册、launcher OSC 段)——不随汉坊包安装、不随 ~/.hermes 迁移;
  有缺项必须向用户报备供选择,不得默默略过(2026-11-23 换机漏装实录)
