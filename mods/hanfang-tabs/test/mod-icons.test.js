import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { MOD_ICONS } from "../mod-icons.js";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

test("图标表覆盖汉坊从社区复制的四个面板", () => {
  assert.deepEqual(Object.keys(MOD_ICONS).sort(), ["file-editor", "file-explorer", "git-diff", "git-panel"]);
});

test("表里每个图标文件都在,而且是随文字颜色变的线条图标", () => {
  for (const [mod, path] of Object.entries(MOD_ICONS)) {
    assert.match(path, /^mods\/hanfang-tabs\/icons\/[a-z-]+\.svg$/, mod);
    const svg = readFileSync(join(root, path.slice("mods/hanfang-tabs/".length)), "utf8");
    assert.match(svg, /stroke="currentColor"/, `${mod} 的图标要用 currentColor,否则着不上状态色`);
    assert.match(svg, /<svg[^>]*viewBox="0 0 24 24"/, `${mod} 的图标画布要是 24×24`);
  }
});
