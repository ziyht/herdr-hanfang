// 标签行能放下几个标签:按字数估算宽度。本模块不 import herdr,单测在 test/tagfit.test.js。
//
// 画标签之前量不到文字的真实宽度(侧栏里只能量到整块的宽度),所以每个字的宽度按字号估:
// 界面字体是等宽字体,英文和数字约 0.6 个字号,中文等全角字 1 个字号。估算略有出入时,
// 行名(占剩余宽度)多让或少让几个像素,别的列不受影响。
export const TAG_FONT = 10; // 与 tag-ui.js 的 TEXT.chip 一致
const PAD = { machine: 12, space: 12, user: 10 }; // tag-ui.js:机器/空间标签 px(6),用户标签 px(5)

// 一段文字的估算宽度。size 是字号。
export function textWidth(text, size = TAG_FONT) {
  let w = 0;
  for (const ch of String(text ?? "")) w += ch.codePointAt(0) > 0x2e7f ? size : size * 0.6;
  return w;
}

// 一个标签的估算宽度:左右内边距 + 文字。
export function chipWidth(tag, size = TAG_FONT) {
  return (PAD[tag?.kind] ?? PAD.user) + textWidth(tag?.label ?? tag?.value, size);
}

// room 宽度里能放下几个标签(从前往后放)。
// 全放得下就返回个数;放不下时给「+N」留出位置,其余的折进去。gap 是标签之间的间距。
// 没有可用宽度(room 为 0、负数或缺失)时一个也不画。
export function fitTags(tags, room, { gap = 3 } = {}) {
  const n = tags ? tags.length : 0;
  const drawn = (k) => {
    let w = 0;
    for (let i = 0; i < k; i++) w += (i ? gap : 0) + chipWidth(tags[i]);
    return w;
  };
  if (!(room > 0)) return 0;
  if (drawn(n) <= room) return n;
  // 全放会超出:从少一个起逐个退,直到「前 k 个 + 间距 + +N」放得下。
  for (let k = n - 1; k > 0; k--) {
    if (drawn(k) + gap + textWidth(`+${n - k}`) <= room) return k;
  }
  return 0;
}
