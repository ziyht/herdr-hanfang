// 轨道色块配色的单测:node --test mods/hanfang-sidebar/test/
import { test } from "node:test";
import assert from "node:assert/strict";
import { over, isLight, railPalette } from "../railcolors.js";

// 两个 "#rrggbb" 之间的直线距离。
const dist = (a, b) => {
  const rgb = (s) => [1, 3, 5].map((i) => parseInt(s.slice(i, i + 2), 16));
  const [x, y] = [rgb(a), rgb(b)];
  return Math.hypot(...x.map((v, i) => v - y[i]));
};

// 主题里和色块有关的几个颜色(从 Herdr 的预设里抄的)。
const DARK = {
  chrome: "#0c1016", canvas: "#0e131b", popover: "#1f252d", raised: "#262c34",
  hover: "#ffffff0e", input: "#ffffff24", accent: "#91b6ee", border: "#ffffff18",
};
const LIGHT = {
  chrome: "#f1f1ee", canvas: "#fafaf9", popover: "#ffffff", raised: "#f6f6f6",
  hover: "#0000000c", input: "#00000026", accent: "#1f62d0", border: "#00000017",
};

test("over:半透明的主题色叠在底色上", () => {
  assert.equal(over("#0c1016", "#ffffff0e"), "#191d23", "hover(白色 5%)叠在深色侧栏上");
  assert.equal(over("#f1f1ee", "#0000000c"), "#e6e6e3", "hover(黑色 5%)叠在浅色侧栏上");
  assert.equal(over("#0c1016", "#91b6ee", 0.6), "#5c7498", "强调色按给定的比例叠上去");
  assert.equal(over("#0c1016", "#ff0000", 0), "#0c1016", "比例 0 就是底色");
  assert.equal(over("#0c1016", "#ff000000"), "#0c1016", "全透明也是底色");
  assert.equal(over("#0c1016", "#f0f0f0"), "#f0f0f0", "不透明的颜色直接盖住底色");
});

test("over:认不出的写法原样返回,不报错", () => {
  assert.equal(over("red", "#ffffff0e"), "#ffffff0e", "底色认不出:原样返回叠加色");
  assert.equal(over("#0c1016", "hover"), "#0c1016", "叠加色认不出:还是底色");
  assert.equal(over(undefined, "#ffffff"), "#ffffff");
  assert.equal(over("#ffffff"), "#ffffff", "没有叠加色:还是底色");
  assert.equal(over("red", "hover"), "red", "都认不出:还是底色");
});

test("isLight:按侧栏底色的深浅判断", () => {
  assert.equal(isLight(DARK), false);
  assert.equal(isLight(LIGHT), true);
  assert.equal(isLight({}), false);
});

test("配色表:输出都是实色", () => {
  for (const t of [DARK, LIGHT]) {
    for (const [name, color] of Object.entries(railPalette(t))) {
      assert.match(color, /^#[0-9a-f]{6}$/, `${name} 应该是 #rrggbb,得到 ${color}`);
    }
  }
});

test("配色表:深色和浅色主题下,挨在一起的色块都分得开", () => {
  // 挨在一起的:侧栏和终端区、终端区和标题行、机器行和标题行(含选中的)、悬停的标题行和上下两块。
  const ADJACENT = [
    ["rail", "terminal"], ["terminal", "title"], ["title", "machine"],
    ["machine", "active"], ["terminal", "active"], ["title", "hover"], ["hover", "machine"], ["hover", "terminal"],
  ];
  for (const t of [DARK, LIGHT]) {
    const p = railPalette(t);
    for (const [a, b] of ADJACENT) {
      assert.ok(dist(p[a], p[b]) >= 15, `${isLight(t) ? "浅色" : "深色"}:${a}(${p[a]}) 和 ${b}(${p[b]}) 太接近`);
    }
    // 没选中的空间三块都很淡:离侧栏底色都比选中的标题行近得多,机器行也没有叠满 input 那么重。
    assert.ok(dist(p.rail, p.machine) < dist(p.rail, p.active) / 2, `${p.machine} 太重`);
    assert.ok(dist(p.rail, p.title) < dist(p.rail, p.active) / 3, `${p.title} 离侧栏底色太远`);
  }
});

test("配色表:深色和浅色主题下的实际色值", () => {
  assert.deepEqual(railPalette(DARK), {
    rail: "#0c1016", terminal: "#191d23", title: "#23262c", hover: "#2d3a4c",
    active: "#5c7498", machine: "#2e3237", machineHover: "#393d42",
  });
  assert.deepEqual(railPalette(LIGHT), {
    rail: "#f1f1ee", terminal: "#e6e6e3", title: "#f6f6f6", hover: "#bdcde7",
    active: "#739bdc", machine: "#d6d6d4", machineHover: "#ccccca",
  });
});
