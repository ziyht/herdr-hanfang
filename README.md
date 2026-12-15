# herdr-hanfang(汉坊)

中文的 Herdr 桌面工作台:main 布局的骨架 + 社区最强 mod 组合
(hanfang-tabs / better-changes / herdr-nvim / branch-pr /
branch-issue / hanfang-files)+ 自制紧凑侧栏「空间轨道」(hanfang-sidebar 的轨道视图)+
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

可选键位(herdr-nvim,合并进 keys.json 的 global 段,勿整份覆盖):

```json
"cmd-e": "mod.open:herdr-nvim",
"cmd-o": "herdr-nvim.pick",
"cmd-shift-e": "herdr-nvim.reveal"
```

⌘P 指向中文 picker(`"cmd-p": "mod.open:picker-zh"`)由 install.sh 第 3 步自动合并:
已指向 `picker-zh` 时跳过,是 Herdr 默认的 `mod.open:picker` 就替换,其它自定义绑定不覆盖。
注意 keys.json 一旦被改过就是用户自有文件,升级不再补默认键位。

⌘+点击终端里的文件路径(`mods/hanfang-links`,0.1.17+ 的 link_handlers)交给 herdr-nvim,
在**点击处所在标签页**的 nvim 里打开并跳到行号(`file.rs:42`、`:5-12`、`#L5-L12` 都取首行);
规则只认源码类扩展名,路径为空(远程/未解析)、点击在别的机器上、或 herdr-nvim 拉不起 nvim 时
一律交回 Herdr 原生打开方式。布局 root 的 `"link_handlers": ["hanfang-links"]` 决定顺序。

**浏览**面板(`mods/hanfang-files`,better-files 的分叉)有基础的文件操作,都在右键菜单里,
面板标题右边的 **+** 也能新建:

- 新建文件夹、新建文件:右键文件夹行是建在它里面,右键文件行是建在它所在的文件夹,右键树下面的空白处是建在当前显示的文件夹
- 剪切、复制、粘贴:一次一个。粘贴不会覆盖已有的同名项(要换名或删掉旧的);剪切的内容粘走之前原样留在原地、显示为半透明
- 重命名、移到废纸篓:移到废纸篓前会再问一次。远程机器有 `trash` 命令才进废纸篓,没有的直接删除,对话框里会标出来
- 树最上面的「返回上一级」:面板默认显示焦点所在终端的文件夹,点它可以一层层往上翻,翻到哪层标题上就显示哪层的路径
- 远程机器上的文件,操作在那一台机器上执行。右键菜单和这些提示都是中文

规则和 shell 命令在 `files/fileops.js`(不 import herdr,单测 `node --test mods/hanfang-files/test/`),
真实操作在 `actions/ops.js`。不支持拖拽、多选。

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
终端回到 shell 后保留上一次程序的图标。**没起名的标签显示会话标题**(`mods/hanfang-tabs`):里面跑着
Claude Code、omp、Codex 这类 agent 时,标签上显示它的会话标题(如「青海H200 隧道」)而不是序号;
拿不到可用标题(纯终端、pi、Hermes 等)时仍显示序号。F2 起过的名字始终优先。**普通终端也有结束状态**(可选,需装 shell 钩子):
一条命令跑完,终端不在焦点时图标按结果上色——成功用主题里「已完成」的颜色、失败用红色;
拿到过焦点之后变灰,直到下一条命令结束。钩子在 `shell-status/`,装法:

```sh
shell-status/install.sh          # 在 ~/.zshrc 加一行,直接 source 仓库里的钩子文件
shell-status/install.sh --remove # 回滚
```

只对 zsh、只对装了钩子的那台机器上由 Herdr 开的终端生效(远程机器要另外装)。

运行依赖(缺失只影响对应面板):Neovim(文件面板)、
GitHub CLI(branch-pr)、`LINEARAPIKEY` 环境变量(branch-issue)。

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
- `mods/*-zh` 与 `zh-patch/` 基于 Herdr 自带 mod 与 frame 源码翻译;
  zh-patch 部分译文借自 [yzj160212/herdr-zh](https://github.com/yzj160212/herdr-zh)(Apache-2.0)
- 图标来自 [Lucide](https://lucide.dev)(ISC);主题配色 Catppuccin Mocha
