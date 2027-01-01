#!/bin/bash
# 汉坊安装器 —— 符号链接架构:仓库即现场。
# 仓库的约定位置:~/.config/herdr-app/hanfang(Herdr 主目录下的一个子文件夹,和 mods/、layouts/ 平级)。
#   git clone https://github.com/ziyht/herdr-hanfang.git ~/.config/herdr-app/hanfang
# Herdr 只读它自己的 mods/、layouts/ 等固定位置,不会把这个子文件夹当成模块或布局,
# 里面的文件变了它也没有反应(实测)。放别处也能装,但符号链接记的是绝对路径,装好后仓库不能再挪。
# 自有件(布局/hanfang-* mod/programs/my-icons/主题)符号链接进 ~/.config/herdr-app,
#   现场热编辑=改仓库文件,git status 即时可见,消灭"两边同步"问题。
# 社区件(better-*/branch-*/herdr-nvim*)拷贝 + zh-mods-patch 字典汉化(就地改,不能链)。
#   zh-mods-patch 工具本身和图标包 better-icons 也在仓库里,新机器上不用另外取。
# 幂等:重复运行只修复缺失/断链;现场若有独立新内容,先回写仓库再链,不丢改动。
# 用法: ./install.sh          环境变量 HERDR_APP_HOME 可覆盖目标根。
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
APP="${HERDR_APP_HOME:-$HOME/.config/herdr-app}"

OWN_MODS=(hanfang-sidebar hanfang-tip hanfang-settings hanfang-links hanfang-machine-add hanfang-menu hanfang-new-menu hanfang-pane hanfang-picker hanfang-toast hanfang-workspace-chrome hanfang-workspace-status hanfang-worktree hanfang-move hanfang-tabs hanfang-resume)
# better-icons 原来是「变更」面板(better-changes)读的文件图标包。better-changes 已于 2027-01-01 删掉,现在没有代码读它,先留在这里。
# file-explorer(file-editor、editor-links 是它打开文件用的编辑器和终端路径点击)复制自 stefanoginella/herdr-powertools,
# 文案已直接改成中文(同 hanfang-tabs 的做法),不走字典汉化。
# git-panel(顶栏「变更」面板)和 git-diff(差异查看器)也复制自 powertools,原样安装,界面还是英文。
COMMUNITY_MODS=(better-icons branch-pr branch-issue herdr-nvim herdr-nvim-header file-explorer file-editor editor-links git-panel git-diff)

mkdir -p "$APP/mods" "$APP/layouts" "$APP/themes"

link() { # $1=仓库源 $2=现场目标 —— 现场有独立新内容先回写仓库,再(重)建链接
  local src="$1" dst="$2"
  # 链接断了(仓库搬过家)或指着别的位置:重建,指回现在的仓库。
  if [ -L "$dst" ] && { [ ! -e "$dst" ] || [ "$(readlink "$dst")" != "$src" ]; }; then
    echo "  🔗 链接已断或指向别处,重建: $dst"
    rm -f "$dst"
  fi
  if [ -e "$dst" ] && [ ! -L "$dst" ]; then
    if [ -d "$dst" ]; then
      if ! diff -r --exclude='gpui-kit.d.ts' --exclude='jsconfig.json' "$dst" "$src" >/dev/null 2>&1; then
        echo "  ⚠️ 现场有新改动,回写仓库: $dst"
        rsync -a --delete --exclude='gpui-kit.d.ts' --exclude='jsconfig.json' "$dst/" "$src/"
      fi
    else
      cmp -s "$dst" "$src" || { echo "  ⚠️ 现场有新改动,回写仓库: $dst"; cp "$dst" "$src"; }
    fi
    rm -rf "$dst"
  fi
  [ -L "$dst" ] || ln -s "$src" "$dst"
}

echo "== 1 自有件 → 符号链接(仓库即现场) =="
for m in "${OWN_MODS[@]}"; do link "$HERE/mods/$m" "$APP/mods/$m"; done
link "$HERE/layouts/hanfang.json" "$APP/layouts/hanfang.json"
link "$HERE/programs.json" "$APP/programs.json"
link "$HERE/my-icons" "$APP/my-icons"
[ -f "$HERE/themes/catppuccin.json" ] && link "$HERE/themes/catppuccin.json" "$APP/themes/catppuccin.json"
echo "  ${#OWN_MODS[@]} mod + 布局 + programs + my-icons + 主题 ✅"

echo "== 2 社区件 → 拷贝 + 字典汉化 =="
for m in "${COMMUNITY_MODS[@]}"; do rsync -a --delete "$HERE/mods/$m/" "$APP/mods/$m/"; done
# zh-mods-patch 工具目录是仓库的拷贝:没有就拷一份;引擎和字典每次从仓库同步
# (pristine/ 是本机第一次应用时生成的原版快照,不动)。社区 mod 刚被仓库的原版覆盖过,
# 字典要是旧的,上游新改的文案就翻不了。
ZH="$APP/zh-mods-patch"
[ -d "$ZH" ] || cp -R "$HERE/zh-mods-patch" "$APP/"
rsync -a "$HERE/zh-mods-patch/apply.py" "$HERE/zh-mods-patch/apply.sh" "$HERE/zh-mods-patch/dicts" "$HERE/zh-mods-patch/tools" "$ZH/"
"$ZH/apply.sh" | grep -vE '^zh-mods-patch:' | tail -12

echo "== 3 键位:⌘P 指向中文 picker =="
KEYS="$APP/keys.json"
if [ -f "$KEYS" ]; then
  python3 - "$KEYS" <<'PY'
import json, sys
p = sys.argv[1]
raw = open(p, encoding="utf-8").read()
d = json.loads(raw)
g = d.setdefault("global", {})
want = "mod.open:hanfang-picker"
cur = g.get("cmd-p")
if cur == want:
    print("  cmd-p 已指向 hanfang-picker ✅")
elif cur in (None, "", "mod.open:picker"):
    g["cmd-p"] = want
    indent = 1 if raw.lstrip().startswith('{\n "') else 2
    open(p, "w", encoding="utf-8").write(json.dumps(d, ensure_ascii=False, indent=indent) + "\n")
    print(f"  cmd-p: {cur or '(未绑定)'} → {want} ✅")
else:
    print(f"  cmd-p 已被自定义为 {cur},不覆盖(要中文 picker 请手工改)")
PY
else
  echo "  (还没有 keys.json:先启动一次 Herdr 生成默认键位,再重跑本步)"
fi

echo "== 4 验收 =="
ok=0; fail=0
for m in "${OWN_MODS[@]}" "${COMMUNITY_MODS[@]}"; do
  if herdr-app check "$APP/mods/$m" >/dev/null 2>&1; then ok=$((ok+1)); else fail=$((fail+1)); echo "  ❌ $m"; fi
done
echo "check: $ok/$((ok+fail)) 通过"
herdr-app do layout.switch --name hanfang >/dev/null 2>&1 || true

echo "== 5 界面汉化(zh-patch)检查 =="
# zh-patch 是可选项,没装过就不检查。这里只提醒:应用和锁定界面文件要改 Herdr 自带的文件,
# 得由用户决定,安装器不代劳(做法见 zh-patch/apply.sh)。
ZP="$APP/zh-patch"
if [ -f "$ZP/apply.sh" ] && [ -e "$ZP/.applied-version" ]; then
  ZUPDATE="cp -R \"$HERE/zh-patch\" \"$APP/\" && bash \"$ZP/apply.sh\" --restore && bash \"$ZP/apply.sh\",然后重启 Herdr"
  ZVER="$(herdr-app --version 2>/dev/null | awk '{print $NF}')"
  ZMARK="$(cat "$ZP/.applied-version" 2>/dev/null || true)"
  if [ -n "$ZVER" ] && [ "$ZVER" != "$ZMARK" ]; then
    echo "  ⚠️ 界面汉化还是 $ZMARK 的译文,Herdr 已是 $ZVER:设置页等可能缺新选项"
    echo "     更新: $ZUPDATE"
  fi
  # 版本对得上,还要看本机的界面文件和仓库里的译文是否一致:译文改过、或被 Herdr 写回英文,都会不一致。
  # 目标文件清单直接取自 zh-patch/apply.sh,这里不另抄一份。
  ZDIFF=0
  while IFS='|' read -r zn zt; do
    [ -n "$zt" ] || continue
    if [ -e "$APP/$zt" ] && ! cmp -s "$APP/$zt" "$HERE/zh-patch/zh/$zn.js"; then ZDIFF=$((ZDIFF+1)); fi
  done <<<"$(sed -n 's/^[[:space:]]*"\([a-z]*\)|\([^"]*\)".*/\1|\2/p' "$HERE/zh-patch/apply.sh")"
  if [ "$ZDIFF" -gt 0 ]; then
    echo "  ⚠️ 有 $ZDIFF 个界面文件和仓库里的译文不一致(仓库的译文更新过,或中文被覆盖回英文)"
    echo "     更新: $ZUPDATE"
  fi
fi

echo "完成。可选后续:第三步 zh-patch(原生界面)、第四步 hermes-bridge(见 README)、herdr-nvim 键位(见 README)。"
