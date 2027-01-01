// 侧栏轨道的色块配色(机器行、空间标题、终端区、悬停、选中):全部由主题色算出来,这里不写任何色值,
// 也不 import herdr,单测在 test/railcolors.test.js。
//
// 轨道里没有边框和分隔线,机器 / 空间 / 终端三层只靠底色区分。可用的不透明底色不多(raised、canvas、
// popover),所以另用主题里的半透明色(hover、input)和强调色(accent)叠在底色上调出中间的档位:
//   over(底色, 叠加色) = 把叠加色按它自己的透明度合成到底色上后的实色。

// "#rrggbb" 或 "#rrggbbaa" → [r, g, b, a(0–1)];别的写法返回 null。
function parse(color) {
  const m = /^#([0-9a-f]{6})([0-9a-f]{2})?$/i.exec(String(color ?? ""));
  if (!m) return null;
  const hex = (s, i) => parseInt(s.slice(i, i + 2), 16);
  return [hex(m[1], 0), hex(m[1], 2), hex(m[1], 4), m[2] ? hex(m[2], 0) / 255 : 1];
}

const hex2 = (n) => Math.round(n).toString(16).padStart(2, "0");

// 把一种主题色按透明度 k 叠在底色上,得到实色。两个颜色里有一个的写法认不出时,原样返回认得出的
// 那一个(宁可不好看,不报错)。k 省略时用叠加色自己的透明度(不透明色就直接盖住底色)。
export function over(base, top, k = null) {
  const b = parse(base);
  const c = parse(top);
  if (!b || !c) {
    // 有一个认不出:用认得出的那个;都认不出:还是底色(没有底色才用叠加色)。
    if (!b) return c ? top : (base ?? top);
    return base;
  }
  const a = k === null ? c[3] : Math.max(0, Math.min(1, k));
  if (a >= 1) return `#${hex2(c[0])}${hex2(c[1])}${hex2(c[2])}`;
  const mix = (i) => b[i] * (1 - a) + c[i] * a;
  return `#${hex2(mix(0))}${hex2(mix(1))}${hex2(mix(2))}`;
}

// 主题是不是浅色:看侧栏底色(chrome)亮不亮。
export function isLight(t) {
  const c = parse(t?.chrome);
  return !!c && (c[0] + c[1] + c[2]) / 3 > 128;
}

// 轨道的配色表。没选中的空间三块都调得很淡:离侧栏底色只有一两个档位,靠深浅分出机器 / 空间 / 终端;
// 选中的空间标题行用强调色(叠在侧栏底色上)凸出来,悬停的标题行是更淡的强调色,介于平时和选中之间。
//   rail      侧栏底色(轨道自己的背景)。
//   terminal  终端图标区:侧栏底色上叠一层 hover,比侧栏略亮/略暗一点。
//   title     空间标题行:深色主题是侧栏底色上叠 border(比终端区再亮一点);浅色主题用 raised
//             (比侧栏略亮的一档),因为往下(更深)那一侧留给机器行。
//   hover     没选中的空间标题行悬停时:侧栏底色上叠 25% 的强调色。
//   active    选中的空间标题行:侧栏底色上叠 60% 的强调色。
//   machine   机器分组行,以及它悬停时(machineHover):深色主题是侧栏底色上叠 input(三者里最亮);
//             浅色主题叠得薄一些(不透明度 11%,约为 input 本身
//             的四分之三),免得整条太深。
export function railPalette(t) {
  const rail = t.chrome;
  const light = isLight(t);
  const machine = over(rail, t.input, light ? 0.11 : null);
  return {
    rail,
    terminal: over(rail, t.hover),
    title: light ? t.raised : over(rail, t.border),
    hover: over(rail, t.accent, 0.25),
    active: over(rail, t.accent, 0.6),
    machine,
    machineHover: over(machine, t.hover),
  };
}
