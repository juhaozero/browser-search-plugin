import { createSearchSession, isDesktopWebSearch } from "./search-session.mjs";
import { createAutoPager, fetchHtmlDocument } from "./auto-page.mjs";
import { DEFAULT_PREFS, createChromePrefsStore, normalizePrefs, resolveColumnMode } from "./preferences.mjs";
import { createLocaleStore } from "./i18n.mjs";
import { isExtensionContextValid } from "./content-lifecycle.mjs";
import { endLayoutGate } from "./layout-gate.mjs";
import { DOM_MUTE_FLAG, RELAYOUT_FLAG } from "./layout-constants.mjs";
import { clearCenteredLayout, realign } from "./shell-layout.mjs";
import { attachScroll, watchResults } from "./dom-watch.mjs";
import { createPageAppearance } from "./page-appearance.mjs";
import { createResultTools } from "./result-tools.mjs";

/**
 * @param {Document} document
 * @param {string} url
 * @param {{ viewportWidth?: number, parentLeft?: number }} [layout]
 * @param {{
 *   prefs?: Partial<typeof DEFAULT_PREFS>,
 *   prefsStore?: { load: () => Promise<object>, save?: Function, subscribe?: Function },
 *   localeStore?: { load: () => Promise<string>, subscribe?: Function },
 *   fetchDocument?: (url: string, signal?: AbortSignal) => Promise<Document>,
 *   attachScroll?: boolean,
 *   watchDom?: boolean,
 *   isCurrent?: () => boolean,
 * }} [deps]
 */
async function bootSearchPage(document, url, layout = {}, deps = {}) {
  if (!isDesktopWebSearch(url)) return null;
  const store = deps.prefsStore
    ?? (typeof chrome !== "undefined" && chrome?.storage
      ? createChromePrefsStore(chrome.storage)
      : null);
  const localeStore = deps.localeStore ?? createLocaleStore(typeof chrome !== "undefined" ? chrome.storage : undefined);
  const [rawPrefs, savedLocale] = await Promise.all([
    deps.prefs ?? (store ? store.load() : DEFAULT_PREFS), localeStore.load(),
  ]);
  if (deps.isCurrent?.() === false) return null;
  const resolvedPrefs = (source) => ({
    ...source,
    columnMode: resolveColumnMode(source.columnMode, viewportWidth(document)),
  });
  let storedPrefs = normalizePrefs(rawPrefs);
  // 存储值是 auto 时，真正渲染的列数取决于视口宽度；rawColumnMode 保留用户的选择，resize 时重算
  let rawColumnMode = storedPrefs.columnMode;
  let prefs = resolvedPrefs(storedPrefs);
  let locale = savedLocale;
  const appearance = createPageAppearance(document);
  appearance.apply(prefs, locale);
  const session = createSearchSession(document, url, prefs);
  const resultTools = createResultTools(document, url, session);
  resultTools.refresh(prefs, locale);
  markActive(document, session);
  realign(document, layout);
  // 布局已落到自定义列模式（或 original），允许显示结果区
  endLayoutGate(document);

  let watcher = {
    dispose() {},
    runMuted(fn) {
      return fn();
    },
  };

  const pager = createAutoPager({
    document,
    session,
    url,
    enabled: prefs.autoPage,
    locale,
    prefs,
    fetchDocument: deps.fetchDocument ?? fetchHtmlDocument,
    mutate: (fn) => watcher.runMuted(fn),
    onIngest: () => resultTools.refresh(prefs, locale),
  });
  const stopScroll = deps.attachScroll !== false ? attachScroll(document, pager) : () => {};

  if (deps.watchDom !== false) {
    watcher = watchResults(document, () => {
      // 失效时只跳过本轮；由 content 侧 interval guard 负责 teardown，避免误判瞬时拆掉 UI
      if (!isExtensionContextValid()) return;
      if (disposed) return;
      watcher.runMuted(() => {
        appearance.apply(prefs, locale);
        session.refresh();
        resultTools.refresh(prefs, locale);
        markActive(document, session);
        realign(document, layout);
      });
      // check/ingest 在 mute 外发起请求，真正改 DOM 时走 pager.mutate → runMuted
      void pager.check();
    }, () => prefs.emphasizeSite);
  }

  const applyPrefs = (next) => {
    if (disposed) return;
    // 补丁式更新：只给局部字段的调用方（工具栏菜单换列数、单选开关）不该顺手清掉
    // 屏蔽域名这类不相干的偏好
    storedPrefs = normalizePrefs({ ...storedPrefs, ...next });
    const normalized = storedPrefs;
    rawColumnMode = normalized.columnMode;
    const resolved = resolvedPrefs(normalized);
    watcher.runMuted(() => {
      clearCenteredLayout(document);
      prefs = resolved;
      appearance.apply(prefs, locale);
      session.apply(resolved);
      resultTools.refresh(prefs, locale);
      pager.setEnabled(normalized.autoPage);
      pager.setPrefs(normalized);
      markActive(document, session);
      realign(document, layout);
    });
    void pager.check();
  };

  let disposed = false;
  let resizeTimer = 0;
  let unsubscribe = () => {};
  if (store?.subscribe) unsubscribe = store.subscribe(applyPrefs);
  const unsubscribeLocale = localeStore.subscribe?.((next) => {
    locale = next;
    watcher.runMuted(() => { appearance.apply(prefs, locale); resultTools.refresh(prefs, locale); pager.setLocale(locale); });
  }) ?? (() => {});
  const onResize = () => {
    if (disposed) return;
    if (resizeTimer) (globalThis.clearTimeout ?? clearTimeout)(resizeTimer);
    resizeTimer = (globalThis.setTimeout ?? setTimeout)(() => {
      resizeTimer = 0;
      if (disposed) return;
      // auto 模式下窗口宽度跨过阈值时要重新落列，否则回到窄屏仍是双列
      const columnMode = resolveColumnMode(rawColumnMode, viewportWidth(document));
      if (columnMode !== prefs.columnMode) {
        watcher.runMuted(() => {
          clearCenteredLayout(document);
          prefs = { ...prefs, columnMode };
          appearance.apply(prefs, locale);
          session.apply({ columnMode });
          markActive(document, session);
        });
      }
      realign(document, {});
      if (deps.attachScroll !== false) void pager.check();
    }, 120);
  };
  const view = document.defaultView;
  if (view && typeof view.addEventListener === "function") {
    view.addEventListener("resize", onResize, { passive: true });
  }

  /**
   * teardown 必须尽量跑完：扩展 reload 后 chrome.storage.removeListener 可能抛错，
   * 不能因此跳过 MutationObserver.disconnect。
   */
  function disposeBoot() {
    if (disposed) return;
    disposed = true;
    const silent = (fn) => {
      try {
        fn();
      } catch {
        // 上下文失效时 chrome.* 常抛错，忽略并继续拆本地资源
      }
    };
    silent(() => unsubscribe());
    silent(() => unsubscribeLocale());
    silent(() => {
      watcher.runMuted(() => {
        resultTools.dispose();
        session.dispose?.();
      });
    });
    silent(() => watcher.dispose());
    silent(() => stopScroll());
    silent(() => pager.dispose?.());
    silent(() => clearCenteredLayout(document));
    silent(() => appearance.dispose());
    silent(() => {
      delete document.documentElement.dataset[RELAYOUT_FLAG];
      delete document.documentElement.dataset[DOM_MUTE_FLAG];
      delete document.documentElement.dataset.bspShellWidth;
      delete document.documentElement.dataset.bspActive;
      delete document.documentElement.dataset.bspEngine;
      delete document.documentElement.dataset.bspColumnMode;
      // 拆掉布局时重新关门控；下一次 start/boot 会再打开
      delete document.documentElement.dataset.bspReady;
    });
    silent(() => {
      if (resizeTimer) (globalThis.clearTimeout ?? clearTimeout)(resizeTimer);
    });
    silent(() => view?.removeEventListener?.("resize", onResize));
  }

  return {
    session,
    pager,
    pageDomains: resultTools.domainFilter,
    applyPrefs,
    dispose: disposeBoot,
  };
}

/**
 * @param {Document} document
 * @returns {number}
 */
function viewportWidth(document) {
  const width = document?.defaultView?.innerWidth;
  if (Number.isFinite(width) && width > 0) return width;
  const fallback = document?.documentElement?.clientWidth;
  return Number.isFinite(fallback) && fallback > 0 ? fallback : 0;
}

/**
 * @param {Document} document
 * @param {{ engine: string, layoutMode?: string | null }} session
 */
function markActive(document, session) {
  const { dataset } = document.documentElement;
  dataset.bspEngine = session.engine;
  const box = document.getElementById("bsp-results");
  if (box) box.dataset.bspCount = String(box.children.length);
  const mode = box?.dataset.mode ?? session.layoutMode;
  if (mode) {
    dataset.bspActive = "1";
    dataset.bspColumnMode = mode;
  } else {
    delete dataset.bspActive;
    delete dataset.bspColumnMode;
  }
}

export { bootSearchPage };
