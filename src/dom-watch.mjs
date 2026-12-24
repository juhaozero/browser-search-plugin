import { isOwnDomElement } from "./layout-dom.mjs";
import { DOM_MUTE_FLAG, NATIVE_SITE_ICON, RELAYOUT_FLAG, SMALL_SITE_ICON } from "./layout-constants.mjs";
import { findLayoutShell } from "./layout-dom.mjs";
import { GOOGLE_OVERVIEW } from "./ai-overview.mjs";
import { ENGINE_SELECTORS } from "./engine-selectors.mjs";

const RESULTS_WATCH_IDS = [
  ...ENGINE_SELECTORS.google.resultsRoots,
  "center_col",
  ...ENGINE_SELECTORS.bing.resultsRoots,
  ...ENGINE_SELECTORS.duckduckgo.resultsRoots,
];
const GOOGLE_OVERVIEW_COLUMNS = '#m-x-content, [data-container-id="main-col"], [data-container-id="right-col"], [data-rl]';
const SITE_ICON_ATTRIBUTES = ["src", "data-src"];
const GOOGLE_OVERVIEW_ATTRIBUTES = ["class", "style", "hidden", "id", "jscontroller", "data-attrid",
  "data-ai-overview", "data-container-id", "data-rl"];

/** 顶栏/导航晚到时也要触发 realign（结果区 observer 看不到） */
const NAV_WATCH_IDS = ["searchform", "sfcnt", "sf", "appbar", "slim_appbar", "hdtb", "b_header", "botstuff", "bres",
  "header_wrapper", "search_form", "react-duckbar", "react-filters", "metabar", "head", "s_tab"];

/**
 * @param {Document} document
 * @param {{ check: () => Promise<unknown> }} pager
 */
function attachScroll(document, pager) {
  const view = document.defaultView;
  if (!view || typeof view.addEventListener !== "function") return () => {};
  let queued = false;
  let stopped = false;
  const onScroll = () => {
    if (stopped || queued) return;
    queued = true;
    queueMicrotask(() => {
      queued = false;
      if (stopped) return;
      void pager.check();
    });
  };
  view.addEventListener("scroll", onScroll, { passive: true });
  void pager.check();
  return () => {
    stopped = true;
    view.removeEventListener("scroll", onScroll);
  };
}

/**
 * 结果区观察根：只盯搜索引擎结果容器，绝不退化为整页 documentElement。
 * @param {Document} document
 * @returns {Element | null}
 */
function resolveResultsWatchRoot(document) {
  for (const id of RESULTS_WATCH_IDS) {
    const el = document.getElementById(id);
    if (el) return el;
  }
  const baiduResults = ENGINE_SELECTORS.baidu.resultsRoots
    .map(id => document.getElementById(id))
    .find(Boolean) ?? null;
  for (const id of ENGINE_SELECTORS.baidu.watchWrappers) {
    const wrapper = baiduResults?.closest(`#${id}`);
    if (wrapper) return wrapper;
  }
  return baiduResults?.parentElement ?? null;
}

/**
 * @param {Document} document
 * @param {() => void} onChange
 * @param {() => boolean} [watchIcons]
 * @returns {{ dispose: () => void, runMuted: <T>(fn: () => T) => T }}
 */
function watchResults(document, onChange, watchIcons = () => false) {
  const noop = {
    dispose() {},
    runMuted(fn) {
      return fn();
    },
  };
  if (typeof MutationObserver !== "function") return noop;

  let timer = 0;
  let muteDepth = 0;
  /** @type {ReturnType<typeof setInterval> | number | null} */
  let findTimer = null;
  let findAttempts = 0;

  const clearTimer = () => {
    if (!timer) return;
    (globalThis.clearTimeout ?? clearTimeout)(timer);
    timer = 0;
  };

  const clearFindTimer = () => {
    if (findTimer == null) return;
    (globalThis.clearInterval ?? clearInterval)(findTimer);
    findTimer = null;
  };

  const onMutations = (records) => {
    if (muteDepth > 0) return;
    if (document.documentElement.dataset[RELAYOUT_FLAG]) return;
    if (document.documentElement.dataset[DOM_MUTE_FLAG]) return;
    const { bspEngine, bspColumnMode } = document.documentElement.dataset;
    if (bspEngine === "google" && (bspColumnMode === "double" || bspColumnMode === "single-center")
      && records.some(isGoogleOverviewMutation)) {
      // 对齐晚到的概览后再绘制，避免先显示在较宽的结果容器左侧。
      clearTimer();
      onChange();
      return;
    }
    const iconChanged = watchIcons() && records.some(isSiteIconMutation);
    if (!iconChanged && records.every(record => record.type === "attributes" || isOwnDomMutation(record))) return;
    if (timer) return;
    timer = (globalThis.setTimeout ?? setTimeout)(() => {
      timer = 0;
      onChange();
    }, 120);
  };

  /** @type {MutationObserver[]} */
  const observers = [];
  const observedScopes = new Set();

  const attach = (root, attributeFilter = SITE_ICON_ATTRIBUTES) => {
    if ([...observedScopes].some(scope => scope.contains(root))) return;
    const obs = new MutationObserver(onMutations);
    obs.observe(root, { childList: true, subtree: true, attributes: true, attributeFilter });
    observers.push(obs);
    observedScopes.add(root);
  };

  const attachNavWatches = (except) => {
    for (const id of NAV_WATCH_IDS) {
      const el = document.getElementById(id);
      if (!el || el === except || except?.contains(el)) continue;
      attach(el);
    }
  };

  const attachResultsWatches = (root) => {
    const google = document.documentElement.dataset.bspEngine === "google";
    // Google 的概览可以出现在 #rcnt 外，也可能通过属性变化就地显示。
    const main = google ? document.getElementById("main") : null;
    const shell = findLayoutShell(document);
    const scope = main?.contains(root) ? main : shell?.contains(root) ? shell : root;
    attach(scope, google ? [...SITE_ICON_ATTRIBUTES, ...GOOGLE_OVERVIEW_ATTRIBUTES] : SITE_ICON_ATTRIBUTES);
    attachNavWatches(scope);
  };

  const root = resolveResultsWatchRoot(document);
  if (root) {
    attachResultsWatches(root);
  } else {
    // 结果容器晚到时用有界轮询挂载，避免对 body 开 subtree 观察（易 OOM）
    findTimer = (globalThis.setInterval ?? setInterval)(() => {
      findAttempts += 1;
      const found = resolveResultsWatchRoot(document);
      if (found) {
        clearFindTimer();
        attachResultsWatches(found);
        onChange();
        return;
      }
      if (findAttempts >= 40) clearFindTimer();
    }, 250);
  }

  return {
    /**
     * 自身 DOM 改写期间屏蔽观察，并用 takeRecords 丢掉已堆积记录，避免清 mute 后二次触发。
     * @template T
     * @param {() => T} fn
     * @returns {T}
     */
    runMuted(fn) {
      muteDepth += 1;
      document.documentElement.dataset[DOM_MUTE_FLAG] = "1";
      try {
        return fn();
      } finally {
        for (const obs of observers) obs.takeRecords?.();
        clearTimer();
        muteDepth -= 1;
        if (muteDepth === 0) delete document.documentElement.dataset[DOM_MUTE_FLAG];
      }
    },
    dispose() {
      clearFindTimer();
      for (const obs of observers) {
        try {
          obs.disconnect();
        } catch {
          // ignore
        }
      }
      observers.length = 0;
      observedScopes.clear();
      clearTimer();
      muteDepth = 0;
      delete document.documentElement.dataset[DOM_MUTE_FLAG];
    },
  };
}

/**
 * 扩展自身写入（bsp-* 节点、origin 注释、结果盒内外搬移的 bsp 子树）视为自有变更。
 * @param {MutationRecord} record
 */
function isOwnDomMutation(record) {
  if (isOwnDomNode(record.target)) return true;
  const touched = [];
  if (record.addedNodes?.length) touched.push(...record.addedNodes);
  if (record.removedNodes?.length) touched.push(...record.removedNodes);
  if (touched.length === 0) return false;
  return touched.every(isOwnDomNode);
}

/** @param {MutationRecord} record */
function isGoogleOverviewMutation(record) {
  const { type, addedNodes, removedNodes } = record;
  const target = /** @type {Element} */ (record.target);
  if (isOwnDomMutation(record)) return false;
  if (type === "attributes") {
    if (!record.attributeName || !GOOGLE_OVERVIEW_ATTRIBUTES.includes(record.attributeName)) return false;
    const overview = `${GOOGLE_OVERVIEW}, [data-bsp-overview]`;
    return target.matches?.(overview) || target.querySelector?.(overview)
      || (target.closest?.(overview)
        && (target.matches?.(GOOGLE_OVERVIEW_COLUMNS) || target.querySelector?.(GOOGLE_OVERVIEW_COLUMNS)));
  }
  const selector = target.closest?.(GOOGLE_OVERVIEW)
    ? `${GOOGLE_OVERVIEW}, ${GOOGLE_OVERVIEW_COLUMNS}`
    : GOOGLE_OVERVIEW;
  return [...addedNodes, ...removedNodes].some(node => {
    const element = /** @type {Element} */ (node);
    return element.matches?.(selector) || element.querySelector?.(selector);
  });
}

const SITE_ICONS = `${NATIVE_SITE_ICON}, ${SMALL_SITE_ICON}`;

function isSiteIconMutation({ target, type, attributeName, addedNodes, removedNodes }) {
  const element = /** @type {Element} */ (target);
  if (!element.closest?.("[data-bsp-result]") || element.closest(".bsp-site-badge")) return false;
  if (type === "attributes") return Boolean(attributeName) && SITE_ICON_ATTRIBUTES.includes(attributeName) && element.matches(SITE_ICONS);
  return [...addedNodes, ...removedNodes].some(node => {
    const child = /** @type {Element} */ (node);
    return !child.matches?.(".bsp-site-badge")
      && (child.matches?.(SITE_ICONS) || child.querySelector?.(SITE_ICONS));
  });
}

/**
 * @param {Node | null | undefined} node
 */
function isOwnDomNode(node) {
  if (!node) return false;
  if (node.nodeType === 8) {
    const comment = /** @type {Comment} */ (node);
    return String(comment.data ?? comment.nodeValue ?? "").includes("bsp-origin");
  }
  if (node.nodeType === 3) {
    return isOwnDomElement(/** @type {Element | null} */ (node.parentElement));
  }
  if (node.nodeType !== 1) return false;
  return isOwnDomElement(/** @type {Element} */ (node));
}



export { attachScroll, isOwnDomMutation, resolveResultsWatchRoot, watchResults };
