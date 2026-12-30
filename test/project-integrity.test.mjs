import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { LAYOUT_CSS_VARIABLES } from "../src/layout-constants.mjs";
import { MESSAGES } from "../src/i18n.mjs";
import { BAIDU_HOSTS, BING_HOSTS, GOOGLE_HOSTS, SEARCH_MATCHES } from "../src/search-hosts.mjs";
import { isDesktopWebSearch } from "../src/search-session.mjs";

const read = path => readFileSync(new URL(path, import.meta.url), "utf8");

test("manifest、package 和 lockfile 使用同一版本", () => {
  const manifest = JSON.parse(read("../extension/manifest.json"));
  const pkg = JSON.parse(read("../package.json"));
  const lock = JSON.parse(read("../package-lock.json"));
  assert.equal(pkg.version, manifest.version);
  assert.equal(lock.version, manifest.version);
  assert.equal(lock.packages[""].version, manifest.version);
});

test("Chrome Web Store locales use official _locales messages", () => {
  const manifest = JSON.parse(read("../extension/manifest.json"));
  assert.equal(manifest.default_locale, "en");
  assert.equal(manifest.name, "__MSG_extName__");
  assert.equal(manifest.description, "__MSG_extDescription__");
  assert.equal(manifest.action.default_title, "__MSG_actionTitle__");
  for (const locale of ["en", "zh_CN", "zh_TW", "ja", "es", "de", "fr", "ko"]) {
    const messages = JSON.parse(read(`../extension/_locales/${locale}/messages.json`));
    for (const key of ["extName", "extDescription", "actionTitle"]) {
      assert.equal(typeof messages[key]?.message, "string");
      assert.ok(messages[key].message.trim().length > 0, `${locale}.${key}`);
    }
    assert.ok(messages.extDescription.message.length <= 132, `${locale}.extDescription is over the 132-character store limit`);
  }
});

test("内容脚本权限与运行时主机策略一致，不接受未授权的 Google/Bing 域名", () => {
  const manifest = JSON.parse(read("../extension/manifest.json"));
  assert.deepEqual(manifest.content_scripts[0].matches, SEARCH_MATCHES);
  for (const host of [...GOOGLE_HOSTS, ...BING_HOSTS]) {
    assert.equal(isDesktopWebSearch(`https://${host}/search?q=test`), true, host);
  }
  // Representative regional Google domains that were previously missing.
  for (const host of ["google.ie", "www.google.ie", "google.dk", "www.google.com.eg",
    "google.com.sa", "www.google.com.bd", "google.co.ke", "www.google.co.ma"]) {
    assert.equal(GOOGLE_HOSTS.includes(host), true, host);
    assert.equal(isDesktopWebSearch(`https://${host}/search?q=test`), true, host);
  }
  for (const host of ["google.invalid", "www.google.zz", "maps.google.com", "www.google.com.example.com", "www.bing.com.example.com"]) {
    assert.equal(isDesktopWebSearch(`https://${host}/search?q=test`), false, host);
  }
  assert.equal(isDesktopWebSearch("http://www.google.com/search?q=test"), false);
  for (const host of BAIDU_HOSTS) {
    assert.equal(isDesktopWebSearch(`https://${host}/s?wd=test`), true);
    assert.equal(isDesktopWebSearch(`https://${host}/s?word=test`), true);
    assert.equal(isDesktopWebSearch(`https://${host}/s`), false);
  }
  assert.equal(isDesktopWebSearch("https://badidu.com/s?wd=test"), false);
  assert.equal(isDesktopWebSearch("https://m.baidu.com/s?wd=test"), false);
});

test("生成的 CSS 布局尺寸与 JS 权威值保持一致", () => {
  const css = read("../extension/content.css");
  for (const [name, value] of Object.entries(LAYOUT_CSS_VARIABLES)) {
    assert.ok(css.includes(`${name}: ${value};`), `${name} is stale; run npm run sync`);
  }
});

test("弹窗引用的 i18n 键在英文、简体和繁体里都有文案", () => {
  const html = read("../extension/popup.html");
  const keys = new Set([...html.matchAll(/data-i18n="([^"]+)"/g)].map(match => match[1]));
  assert.ok(keys.size > 20);
  const locales = ["en", "zh", "zh-Hant"];
  const allKeys = Object.keys(MESSAGES.en).sort();
  for (const locale of locales) {
    assert.deepEqual(Object.keys(MESSAGES[locale]).sort(), allKeys, `${locale} keys`);
  }
  for (const key of keys) {
    for (const locale of locales) {
      assert.equal(typeof MESSAGES[locale][key], "string", `${locale}.${key}`);
      assert.ok(MESSAGES[locale][key].trim().length > 0, `${locale}.${key}`);
    }
  }
});

test("弹窗使用 400px 宽度并跟随系统深浅色", () => {
  const css = read("../extension/popup.css");
  assert.match(css, /width:\s*400px/);
  assert.match(css, /@media\s*\(prefers-color-scheme:\s*dark\)/);
});

test("website changelog records the current version in both languages", () => {
  const manifest = JSON.parse(read("../extension/manifest.json"));
  const zh = read("../docs/changelog.html");
  const en = read("../docs/en/changelog.html");
  for (const [name, html] of [["zh", zh], ["en", en]]) {
    assert.ok(html.includes(`<span class="release-version">v${manifest.version}</span>`), `${name} changelog has no release entry for v${manifest.version}`);
  }
  const versions = html => [...html.matchAll(/class="release-version">(v[^<]+)</g)].map(match => match[1]);
  assert.deepEqual(versions(zh), versions(en));
  assert.match(read("../docs/sitemap.xml"), /changelog\.html/);
});
