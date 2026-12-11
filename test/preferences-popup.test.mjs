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
import { DEFAULT_LOCALE, createLocaleStore } from "../src/i18n.mjs";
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
  helpToggle.click();
  assert.equal(document.getElementById("bsp-help").hidden, true);
  assert.equal(helpToggle.getAttribute("aria-expanded"), "false");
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

test("状态条使用用户 locale，并在语言切换时即时更新，保留搜索页 lang", async () => {
  const localeStore = createLocaleStore();
  await localeStore.save("zh");
  const { document } = parseHTML(googlePage("test"));
  document.documentElement.lang = "en";
  const boot = await bootSearchPage(document, "https://www.google.com/search?q=test", {}, {
    localeStore, attachScroll: false, watchDom: false,
    fetchDocument: async () => { throw new Error("offline"); },
  });
  await boot.pager.check({ scrollY: 0, viewportHeight: 800, listBottom: 900 });
  assert.equal(document.querySelector("#bsp-status button").textContent, "重试");
  await localeStore.save("en");
  assert.equal(document.querySelector("#bsp-status button").textContent, "Retry");
  assert.equal(document.documentElement.lang, "en");
  boot.dispose();
  await localeStore.save("zh");
  assert.equal(document.getElementById("bsp-status"), null);
});

test("locale storage 变更监听过滤无关事件并可解除", () => {
  const listeners = new Set();
  const storage = { onChanged: {
    addListener: listener => listeners.add(listener),
    removeListener: listener => listeners.delete(listener),
  } };
  const store = createLocaleStore(storage);
  const values = [];
  const unsubscribe = store.subscribe(value => values.push(value));
  const notify = (changes, area) => { for (const listener of listeners) listener(changes, area); };
  notify({ uiLocale: { newValue: "zh" } }, "sync");
  notify({ prefs: { newValue: {} } }, "sync");
  notify({ uiLocale: { newValue: "en" } }, "session");
  notify({ uiLocale: { newValue: "en" } }, "local");
  unsubscribe();
  assert.equal(listeners.size, 0);
  assert.deepEqual(values, ["zh", "en"]);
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

test("弹窗默认英文并可切换中文", async () => {
  const store = createMemoryPrefsStore();
  const localeStore = createLocaleStore();
  const { document } = parseHTML(popupHtml());
  const popup = await mountPopup(document, { prefsStore: store, localeStore });
  assert.equal(DEFAULT_LOCALE, "en");
  assert.equal(await popup.getLocale(), "en");
  assert.equal(document.documentElement.lang, "en");
  assert.equal(document.querySelector("[data-i18n='tagline']").textContent, "Cleaner, more readable search layouts");
  assert.equal(document.querySelector("[data-i18n='autoPage']").textContent, "Auto page");
  assert.equal(document.querySelector("[data-locale='en']").getAttribute("aria-pressed"), "true");

  await popup.setLocale("zh");
  assert.equal(await localeStore.load(), "zh");
  assert.equal(document.documentElement.lang, "zh-CN");
  assert.equal(document.querySelector("[data-i18n='tagline']").textContent, "把搜索结果排成更易读的版式");
  assert.equal(document.querySelector("[data-i18n='autoPage']").textContent, "自动翻页");
  assert.equal(document.querySelector("[data-locale='zh']").getAttribute("aria-pressed"), "true");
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

