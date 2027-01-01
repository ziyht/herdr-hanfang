// prefs.js 在 hanfang-sidebar、hanfang-tabs、hanfang-resume 里各有一份一模一样的拷贝:
// Herdr 不允许 mod import 自己目录以外的文件,所以不能各 mod 共用一份。改了这里的那份,
// 要把拷贝一起更新,否则各处的设置规则会不一致。
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const here = (rel) => fileURLToPath(new URL(rel, import.meta.url));

test("其它 hanfang mod 里的 prefs.js 和这一份逐字相同", () => {
  const mine = readFileSync(here("../prefs.js"), "utf8");
  for (const mod of ["hanfang-sidebar", "hanfang-tabs", "hanfang-resume"]) {
    const copy = readFileSync(here(`../../${mod}/prefs.js`), "utf8");
    assert.equal(copy, mine, `${mod}/prefs.js 和 hanfang-settings/prefs.js 不一样,改一边要改全部`);
  }
});
