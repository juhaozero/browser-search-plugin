import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { parseHTML } from "linkedom";
import { bootSearchPage } from "../src/content-boot.mjs";
import {
  DEFAULT_PREFS,
  createChromePrefsStore,
  createMemoryPrefsStore,
  normalizePrefs,
} from "../src/preferences.mjs";
import { DEFAULT_LOCALE, createLocaleStore, detectLocale, normalizeLocale } from "../src/i18n.mjs";
import { mountPopup, readForm } from "../src/popup.mjs";
import { assertNoNode } from "./assert-dom.mjs";

test("弹窗按操作顺序保存设置，旧响应不覆盖最新输入", async () => {
  const { document } = parseHTML(readFileSync(new URL("../extension/popup.html", import.meta.url), "utf8"));
  const started = [];
  const releases = [];
  const popup = await mountPopup(document, { prefsStore: {
    load: async () => DEFAULT_PREFS,
    save: prefs => new Promise(resolve => {
      started.push(prefs.pagesPerBatch);
      releases.push(() => resolve(prefs));
    }),
  } });
  const input = document.querySelector('[name="pagesPerBatch"]');
  input.value = "5";
  const older = popup.commit();
  input.value = "8";
  const newer = popup.commit();
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(started, [5]);
  releases[0]();
  await older;
  assert.equal(input.value, "8");
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(started, [5, 8]);
  releases[1]();
  assert.equal((await newer).pagesPerBatch, 8);
});

test("弹窗拒绝越界数值并保留输入与错误提示", async () => {
  const store = createMemoryPrefsStore({ ...DEFAULT_PREFS, pagesPerBatch: 4 });
  const { document } = parseHTML(popupHtml());
  const popup = await mountPopup(document, { prefsStore: store, localeStore: createLocaleStore() });
  const input = document.querySelector('[name="pagesPerBatch"]');
  const error = document.getElementById("bsp-prefs-save-error");
  input.value = "0";
  await assert.rejects(popup.commit(), /invalid preference value/);
  assert.equal(input.value, "0");
  assert.equal(input.getAttribute("aria-invalid"), "true");
  assert.equal(error.hidden, false);
  assert.match(error.textContent, /allowed range/i);
  assert.equal((await store.load()).pagesPerBatch, 4);
  input.value = "5";
  await popup.commit();
  assert.equal(input.hasAttribute("aria-invalid"), false);
  assert.equal(error.hidden, true);
  assert.equal((await store.load()).pagesPerBatch, 5);
});

test("同步失败时弹窗提示已保存到本机未同步，恢复后隐藏提示", async () => {
  const { document } = parseHTML(readFileSync(new URL("../extension/popup.html", import.meta.url), "utf8"));
  let synced = false;
  const store = {
    load: async () => DEFAULT_PREFS,
    saveWithStatus: async prefs => ({ prefs: normalizePrefs(prefs), synced }),
  };
  const popup = await mountPopup(document, { prefsStore: store, localeStore: createLocaleStore() });
  const notice = document.getElementById("bsp-prefs-save-local");
  assert.equal(notice.hidden, true);

  document.querySelector('[name="pagesPerBatch"]').value = "5";
  await popup.commit();
  assert.equal(notice.hidden, false);
  assert.match(notice.textContent, /^Saved on this device only/);

  synced = true;
  await popup.commit();
  assert.equal(notice.hidden, true);
});

test("恢复默认设置会清空屏蔽域名和自定义项，并需要二次确认", async () => {
  const store = createMemoryPrefsStore({
    ...DEFAULT_PREFS,
    columnMode: "double",
    autoPage: false,
    pagesPerBatch: 3,
    blockedDomains: ["zhihu.com"],
  });
  const { document } = parseHTML(popupHtml());
  const popup = await mountPopup(document, { prefsStore: store, localeStore: createLocaleStore() });
  const button = document.getElementById("bsp-restore-defaults");
  assert.equal(button.textContent, "Restore defaults");

  button.click();
  assert.equal(button.textContent, "Click again to reset");
  assert.match(document.getElementById("bsp-restore-status").textContent, /blocked domains/i);
  assert.deepEqual((await store.load()).blockedDomains, ["zhihu.com"]);

  const saved = await popup.restoreDefaults();
  assert.deepEqual(saved, DEFAULT_PREFS);
  assert.deepEqual(await store.load(), DEFAULT_PREFS);
  assert.equal(button.textContent, "Restore defaults");
  assert.equal(document.querySelector('[name="pageDomains"]').value, "");
  assert.equal(document.getElementById("bsp-restore-status").textContent, "Defaults restored.");
});

test("更多设置默认收起，标签页切换面板，底部入口控制自检", async () => {
  const { document } = parseHTML(popupHtml());
  await mountPopup(document, { prefsStore: createMemoryPrefsStore(), localeStore: createLocaleStore() });
  assert.equal(document.getElementById("bsp-more").hasAttribute("open"), false);
  const tabs = [...document.querySelectorAll('#bsp-tabs [role="tab"]')];
  assert.equal(tabs.length, 5);
  assert.equal(tabs[0].getAttribute("aria-selected"), "true");
  assert.equal(document.getElementById("bsp-panel-content").hidden, false);
  assert.equal(document.getElementById("bsp-domain-controls").hidden, true);

  document.getElementById("bsp-tab-domains").click();
  assert.equal(document.getElementById("bsp-tab-domains").getAttribute("aria-selected"), "true");
  assert.equal(tabs[0].getAttribute("aria-selected"), "false");
  assert.equal(document.getElementById("bsp-panel-content").hidden, true);
  assert.equal(document.getElementById("bsp-domain-controls").hidden, false);

  const helpToggle = document.getElementById("bsp-help-toggle");
  assert.equal(document.getElementById("bsp-help").hidden, true);
  helpToggle.click();
  assert.equal(document.getElementById("bsp-help").hidden, false);
  assert.equal(helpToggle.getAttribute("aria-expanded"), "true");
  assert.equal(helpToggle.textContent, "Hide troubleshooting");
  helpToggle.click();
  assert.equal(document.getElementById("bsp-help").hidden, true);
  assert.equal(helpToggle.getAttribute("aria-expanded"), "false");
  assert.equal(helpToggle.textContent, "Layout not applied?");
});

test("boot 与即时设置共用偏好校验，非法列模式安全回退", async () => {
  for (const raw of [null, "invalid", { columnMode: "unknown", autoPage: "yes" }]) {
    const { document } = parseHTML(googlePage("test"));
    const boot = await bootSearchPage(document, "https://www.google.com/search?q=test", {}, {
      prefsStore: { load: async () => raw }, attachScroll: false, watchDom: false,
    });
    // 默认是 auto：测试文档没有视口宽度，按窄屏落单列居中
    assert.equal(document.getElementById("bsp-results").dataset.mode, "single-center");
    assert.equal(boot.session.autoPage, true);
    boot.applyPrefs({ columnMode: "double", autoPage: false });
    boot.applyPrefs({ columnMode: "unknown", autoPage: "no" });
    // 默认是 auto：测试文档没有视口宽度，按窄屏落单列居中
    assert.equal(document.getElementById("bsp-results").dataset.mode, "single-center");
    assert.equal(boot.pager.enabled, true);
    boot.dispose();
  }
});

test("状态条按 locale 显示简繁中文，并保留搜索页 lang", async () => {
  for (const [locale, label] of [["zh", "重试"], ["zh-Hant", "重試"]]) {
    const { document } = parseHTML(googlePage("test"));
    document.documentElement.lang = "en";
    const boot = await bootSearchPage(document, "https://www.google.com/search?q=test", {}, {
      localeStore: createLocaleStore(locale), attachScroll: false, watchDom: false,
      fetchDocument: async () => { throw new Error("offline"); },
    });
    await boot.pager.check({ scrollY: 0, viewportHeight: 800, listBottom: 900 });
    assert.equal(document.querySelector("#bsp-status button").textContent, label);
    assert.equal(document.documentElement.lang, "en");
    boot.dispose();
    assert.equal(document.getElementById("bsp-status"), null);
  }
});

test("locale 规范化覆盖简体、繁体与回退，并从浏览器界面语言自动识别", () => {
  assert.equal(normalizeLocale("zh"), "zh");
  assert.equal(normalizeLocale("zh-CN"), "zh");
  assert.equal(normalizeLocale("zh-Hans-CN"), "zh");
  assert.equal(normalizeLocale("zh-SG"), "zh");
  assert.equal(normalizeLocale("zh-TW"), "zh-Hant");
  assert.equal(normalizeLocale("zh-HK"), "zh-Hant");
  assert.equal(normalizeLocale("zh-MO"), "zh-Hant");
  assert.equal(normalizeLocale("zh-Hant"), "zh-Hant");
  assert.equal(normalizeLocale("zh-Hant-TW"), "zh-Hant");
  assert.equal(normalizeLocale("en-US"), "en");
  assert.equal(normalizeLocale("fr-FR"), "en");
  assert.equal(normalizeLocale(null), "en");
  assert.equal(detectLocale({ i18n: { getUILanguage: () => "zh-TW" } }), "zh-Hant");
  assert.equal(detectLocale({ i18n: { getUILanguage: () => "zh-CN" } }), "zh");
  assert.equal(detectLocale({ i18n: { getUILanguage: () => "en-GB" } }), "en");
});

test("默认偏好是自动列模式、自动翻页开", () => {
  assert.deepEqual(normalizePrefs({}), DEFAULT_PREFS);
  assert.deepEqual(DEFAULT_PREFS, {
    columnMode: "auto",
    autoPage: true,
    cardDensity: "comfortable", maxColumnWidth: 0,
    googleSidebar: true, bingSidebar: false, showAI: true, adsMode: "original",
    pagesPerBatch: 10, nearBottomPx: 800, autoContinue: false,
    resultOpenMode: "original", pinRelated: false, emphasizeSite: false, dimVisited: false,
    collapsePaa: false, collapseVideos: false, collapseSnippets: false,
    blockedDomains: [],
  });
  assert.equal("highlight" in normalizePrefs({ highlight: true }), false);
});

test("同步存储失败时退回本机保存并读回", async () => {
  const local = { prefs: null, localOnly: false };
  const storage = {
    sync: {
      async get() {
        throw new Error("sync down");
      },
      async set() {
        throw new Error("sync down");
      },
    },
    local: {
      async get() {
        return local.prefs ? { prefs: local.prefs, prefsLocalOnly: local.localOnly } : {};
      },
      async set(next) {
        local.prefs = next.prefs;
        local.localOnly = Boolean(next.prefsLocalOnly);
      },
      async remove(key) {
        if (key === "prefsLocalOnly") local.localOnly = false;
      },
    },
    onChanged: {
      addListener() {},
      removeListener() {},
    },
  };
  const store = createChromePrefsStore(storage);
  const result = await store.saveWithStatus({ columnMode: "double", highlight: true, autoPage: true });
  assert.equal(result.synced, false);
  const saved = result.prefs;
  assert.equal(saved.columnMode, "double");
  assert.deepEqual(await store.load(), {
    ...DEFAULT_PREFS,
    columnMode: "double",
    autoPage: true,
  });
  assert.equal("highlight" in saved, false);
});

test("同步恢复后再次保存会清掉本机优先标记", async () => {
  const local = { prefs: null, localOnly: false };
  let sync = null;
  let failSync = true;
  const storage = {
    sync: {
      async get() {
        if (failSync) throw new Error("sync down");
        return sync ? { prefs: sync } : {};
      },
      async set(next) {
        if (failSync) throw new Error("sync down");
        sync = next.prefs;
      },
    },
    local: {
      async get() {
        return local.prefs ? { prefs: local.prefs, prefsLocalOnly: local.localOnly } : {};
      },
      async set(next) {
        local.prefs = next.prefs;
        local.localOnly = Boolean(next.prefsLocalOnly);
      },
      async remove(key) {
        if (key === "prefsLocalOnly") local.localOnly = false;
      },
    },
    onChanged: { addListener() {}, removeListener() {} },
  };
  const store = createChromePrefsStore(storage);
  assert.equal((await store.saveWithStatus({ ...DEFAULT_PREFS, columnMode: "single" })).synced, false);
  failSync = false;
  assert.equal((await store.saveWithStatus({ ...DEFAULT_PREFS, columnMode: "double" })).synced, true);
  assert.equal(local.localOnly, false);
  assert.equal((await store.load()).columnMode, "double");
});

test("弹窗改偏好后已打开结果页马上重排并尊重开关", async () => {
  const store = createMemoryPrefsStore(DEFAULT_PREFS);
  const { document } = parseHTML(googlePage("chrome"));
  const boot = await bootSearchPage(
    document,
    "https://www.google.com/search?q=chrome",
    { viewportWidth: 1200, parentLeft: 80 },
    { prefsStore: store, attachScroll: false, watchDom: false },
  );
  assert.equal(document.getElementById("bsp-results").dataset.mode, "single-center");

  await store.save({ columnMode: "double", autoPage: false });
  assert.equal(document.getElementById("bsp-results").dataset.mode, "double");
  assert.equal(boot.pager.enabled, false);

  await store.save({ columnMode: "original", autoPage: true });
  assertNoNode(document.getElementById("bsp-results"));
  assert.equal(boot.pager.enabled, true);
  boot.dispose();
});

test("自动列模式按视口宽度落列，并在窗口缩放后重新解析", async () => {
  const store = createMemoryPrefsStore({ columnMode: "auto" });
  const { document } = parseHTML(googlePage("chrome"));
  const view = new EventTarget();
  let width = 1440;
  Object.defineProperty(view, "innerWidth", { get: () => width, configurable: true });
  Object.defineProperty(document, "defaultView", { value: view, configurable: true });

  const boot = await bootSearchPage(document, "https://www.google.com/search?q=chrome", {}, {
    prefsStore: store, attachScroll: false, watchDom: false,
  });
  const box = document.getElementById("bsp-results");
  assert.equal(box.dataset.mode, "double");
  assert.equal(document.documentElement.dataset.bspColumnMode, "double");
  assert.equal((await store.load()).columnMode, "auto");

  width = 900;
  view.dispatchEvent(new Event("resize"));
  await new Promise((resolve) => setTimeout(resolve, 200));
  assert.equal(box.dataset.mode, "single-center");
  assert.equal(document.documentElement.dataset.bspColumnMode, "single-center");
  assert.equal((await store.load()).columnMode, "auto");

  width = 1600;
  view.dispatchEvent(new Event("resize"));
  await new Promise((resolve) => setTimeout(resolve, 200));
  assert.equal(box.dataset.mode, "double");
  boot.dispose();
});

test("谷歌和必应共用同一套偏好", async () => {
  const store = createMemoryPrefsStore({ columnMode: "single", autoPage: true });
  const google = parseHTML(googlePage("chrome")).document;
  const bing = parseHTML(bingPage("chrome")).document;
  const googleBoot = await bootSearchPage(google, "https://www.google.com/search?q=chrome", {}, { prefsStore: store, attachScroll: false, watchDom: false });
  const bingBoot = await bootSearchPage(bing, "https://www.bing.com/search?q=chrome", {}, { prefsStore: store, attachScroll: false, watchDom: false });
  await store.save({ columnMode: "double", autoPage: true });
  assert.equal(google.getElementById("bsp-results").dataset.mode, "double");
  assert.equal(bing.getElementById("bsp-results").dataset.mode, "double");
  googleBoot.dispose();
  bingBoot.dispose();
});

test("弹窗可切换列模式和自动翻页，并显示翻页参数", async () => {
  const store = createMemoryPrefsStore();
  const { document } = parseHTML(popupHtml());
  const popup = await mountPopup(document, { prefsStore: store, localeStore: createLocaleStore() });
  assert.equal(document.querySelector("input[name='columnMode'][value='auto']").checked, true);
  assert.equal(document.querySelector("input[name='autoPage']").checked, true);
  assertNoNode(document.querySelector("input[name='highlight']"));
  assert.equal(document.querySelector("input[name='pagesPerBatch']").value, "10");
  assert.equal(document.querySelector("input[name='nearBottomPx']").value, "800");

  for (const input of document.querySelectorAll("input[name='columnMode']")) {
    input.checked = input.value === "double";
  }
  document.querySelector("input[name='autoPage']").checked = false;
  await popup.commit();
  assert.equal(document.getElementById("bsp-mode-help").textContent, "Dual: Two columns side by side");
  assert.deepEqual(await store.load(), {
    ...DEFAULT_PREFS,
    columnMode: "double",
    autoPage: false,
  });
  assert.deepEqual(readForm(document), {
    ...DEFAULT_PREFS,
    columnMode: "double",
    autoPage: false,
  });
});

test("弹窗切换列模式时立即更新当前模式说明", async () => {
  const store = createMemoryPrefsStore();
  const { document } = parseHTML(popupHtml());
  await mountPopup(document, { prefsStore: store, localeStore: createLocaleStore("zh") });
  assert.equal(document.getElementById("bsp-mode-help").textContent, "自动：宽屏双列，窄屏单列居中");
  const double = document.querySelector('input[name="columnMode"][value="double"]');
  const auto = document.querySelector('input[name="columnMode"][value="auto"]');
  auto.checked = false;
  double.checked = true;
  double.dispatchEvent(new document.defaultView.Event("change", { bubbles: true }));
  assert.equal(document.getElementById("bsp-mode-help").textContent, "双列：宽屏左右并排两列");
  await new Promise(resolve => setImmediate(resolve));
  await new Promise(resolve => setImmediate(resolve));
  assert.equal((await store.load()).columnMode, "double");
});

test("弹窗按 locale 自动显示英文、简体和繁体，且没有切换按钮", async () => {
  const cases = [
    ["en", "en", "Cleaner, more readable search layouts", "Auto page",
      "Auto: Dual on wide screens, centered on narrow", "Auto"],
    ["zh", "zh-CN", "把搜索结果排成更易读的版式", "自动翻页",
      "自动：宽屏双列，窄屏单列居中", "自动"],
    ["zh-Hant", "zh-Hant", "把搜尋結果排成更易讀的版面", "自動翻頁",
      "自動：寬螢幕雙欄，窄螢幕單欄置中", "自動"],
  ];
  for (const [locale, lang, tagline, autoPage, modeHelp, widthPlaceholder] of cases) {
    const store = createMemoryPrefsStore();
    const localeStore = createLocaleStore(locale);
    const { document } = parseHTML(popupHtml());
    const popup = await mountPopup(document, { prefsStore: store, localeStore });
    assert.equal(DEFAULT_LOCALE, "en");
    assert.equal(await popup.getLocale(), locale);
    assert.equal(document.documentElement.lang, lang);
    assert.equal(document.documentElement.dataset.locale, locale);
    assert.equal(document.querySelector("[data-i18n='tagline']").textContent, tagline);
    assert.equal(document.querySelector("[data-i18n='autoPage']").textContent, autoPage);
    assert.equal(document.getElementById("bsp-mode-help").textContent, modeHelp);
    assert.equal(document.querySelector("[name='maxColumnWidth']").getAttribute("placeholder"), widthPlaceholder);
    assert.equal(document.querySelector("button[data-locale]"), null);
  }
});

test("清单有弹窗和 storage 权限", () => {
  const manifest = JSON.parse(readFileSync(new URL("../extension/manifest.json", import.meta.url), "utf8"));
  assert.equal(manifest.action.default_popup, "popup.html");
  assert.deepEqual(manifest.permissions, ["storage", "contextMenus"]);
});

function popupHtml() {
  return readFileSync(new URL("../extension/popup.html", import.meta.url), "utf8");
}

function googlePage(query) {
  return `<!doctype html><html><body>
    <div id="rso"><div class="g">
      <a href="https://example.com/a"><h3>${query}</h3></a>
      <div class="VwiC3b">${query}</div>
    </div></div>
    <a id="pnnext" href="/search?q=chrome&amp;start=10">下一页</a>
  </body></html>`;
}

function bingPage(query) {
  return `<!doctype html><html><body>
    <ol id="b_results">
      <li class="b_algo"><h2><a href="https://example.com/a">${query}</a></h2><div class="b_caption"><p>摘要</p></div></li>
    </ol>
  </body></html>`;
}

