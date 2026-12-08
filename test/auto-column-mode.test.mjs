import assert from "node:assert/strict";
import test from "node:test";
import {
  AUTO_DOUBLE_MIN_WIDTH,
  DEFAULT_PREFS,
  normalizePrefs,
  resolveColumnMode,
} from "../src/preferences.mjs";
import {
  COLUMN_MENU_MODES,
  actionTitleFor,
  columnModeFromMenuId,
  menuIdForColumnMode,
} from "../src/action-layout-menu.mjs";

test("新用户默认是自动列模式", () => {
  assert.equal(DEFAULT_PREFS.columnMode, "auto");
  assert.equal(normalizePrefs({}).columnMode, "auto");
  assert.equal(normalizePrefs({ columnMode: "不存在的模式" }).columnMode, "auto");
  assert.equal(normalizePrefs({ columnMode: "auto" }).columnMode, "auto");
});

test("自动模式按视口宽度在双列和单列居中之间切换", () => {
  assert.equal(resolveColumnMode("auto", AUTO_DOUBLE_MIN_WIDTH), "double");
  assert.equal(resolveColumnMode("auto", AUTO_DOUBLE_MIN_WIDTH - 1), "single-center");
  assert.equal(resolveColumnMode("auto", 1920), "double");
  assert.equal(resolveColumnMode("auto", 1024), "single-center");
});

test("宽度拿不到时按窄屏处理，不会出现挤爆的双列", () => {
  for (const width of [undefined, null, 0, -1, Number.NaN, "1600px"]) {
    assert.equal(resolveColumnMode("auto", width), "single-center", `宽度 ${String(width)} 应该按窄屏处理`);
  }
  assert.equal(resolveColumnMode("auto", "1600"), "double");
  assert.equal(resolveColumnMode("auto", "800"), "single-center");
});

test("手动选定的模式不会被视口宽度改写", () => {
  for (const mode of ["original", "single", "single-center", "double"]) {
    assert.equal(resolveColumnMode(mode, 1920), mode);
    assert.equal(resolveColumnMode(mode, 800), mode);
  }
  assert.equal(resolveColumnMode("未知", 1920), "single-center");
});

test("工具栏菜单能选中并回读自动模式", () => {
  assert.ok(COLUMN_MENU_MODES.includes("auto"));
  assert.equal(columnModeFromMenuId(menuIdForColumnMode("auto")), "auto");
  assert.equal(actionTitleFor("zh", "auto"), "SearchLayout · 自动");
  assert.equal(actionTitleFor("en", "auto"), "SearchLayout · Auto");
});
