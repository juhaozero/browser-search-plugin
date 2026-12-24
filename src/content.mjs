import { bootSearchPage, isDesktopWebSearch } from "./content-entry.mjs";
import { BAIDU_HOSTS, DUCKDUCKGO_HOST } from "./search-hosts.mjs";
import {
  createContentLifecycle,
  isExtensionContextValid,
  searchPageKey,
} from "./content-lifecycle.mjs";
import {
  armLayoutGateSafety,
  beginLayoutGate,
  endLayoutGate,
  waitForDocumentLoad,
  waitForResultsShell,
} from "./layout-gate.mjs";
import { registerLayoutStatus } from "./layout-status.mjs";

const GLOBAL_KEY = "__bspContentController";

/** 同一 JS 世界重复执行时先拆掉旧实例，避免叠加 MutationObserver */
const previous = globalThis[GLOBAL_KEY];
if (previous && typeof previous.disposeAll === "function") {
  try {
    previous.disposeAll();
  } catch {
    // ignore
  }
}

const lifecycle = createContentLifecycle({
  bootSearchPage: (document, url, isCurrent) => bootSearchPage(document, url, {}, { isCurrent }),
  isDesktopWebSearch,
  onBootError: () => reportDiagnostic(document, "boot-failed",
    "布局启动失败，搜索引擎页面结构可能发生变化。"),
});

const stopLayoutStatus = typeof chrome !== "undefined"
  && typeof document !== "undefined" && typeof location !== "undefined"
  ? registerLayoutStatus(chrome, document, () => location.href)
  : () => {};

async function start(reason = "boot") {
  if (!isExtensionContextValid()) {
    lifecycle.disposeAll();
    endLayoutGate(document);
    return;
  }
  // 门控隐藏整页：不排版的页面（图片、资讯等）必须立刻放行，不能等结果容器超时
  if (!isDesktopWebSearch(location.href)) {
    try {
      await lifecycle.start(document, location.href, reason);
    } finally {
      clearDiagnostic(document);
      endLayoutGate(document);
    }
    return;
  }
  // 先关门控再 dispose/boot，避免还原原生 DOM 时闪一下
  beginLayoutGate(document);
  const cancelSafety = armLayoutGateSafety(document);
  try {
    await waitForDocumentLoad(document);
    const shellReady = await waitForResultsShell(document);
    if (!shellReady) {
      // 引擎改版时最常见的就是结果容器选择器失效：门控会放行，但扩展等于没装
      reportDiagnostic(document, "no-results-shell",
        "1.5 秒内没找到结果容器，搜索引擎可能改版，本页布局未生效。");
    }
    if (!isExtensionContextValid()) {
      lifecycle.disposeAll();
      return;
    }
    const active = await lifecycle.start(document, location.href, reason);
    if (active && shellReady) clearDiagnostic(document);
  } finally {
    endLayoutGate(document);
    cancelSafety();
  }
}

/** 同一页面只提示一次，避免 SPA 反复导航刷屏 */
const reportedDiagnostics = new Set();

/**
 * 静默失效的兜底出口：既写进 DOM 属性（方便用户截图反馈），也打一条带前缀的警告。
 * 正常使用不会看到，只有引擎改版这类「什么都不发生」的故障才会出现。
 */
function reportDiagnostic(document, code, message) {
  if (reportedDiagnostics.has(code)) return;
  reportedDiagnostics.add(code);
  try {
    document.documentElement.dataset.bspDiagnostic = code;
  } catch {
    // ignore
  }
  if (typeof console !== "undefined" && typeof console.warn === "function") {
    console.warn(`[SearchLayout] ${message}`);
  }
}

function clearDiagnostic(document) {
  try {
    delete document.documentElement.dataset.bspDiagnostic;
    reportedDiagnostics.clear();
  } catch {
    // ignore
  }
}

function onPopState() {
  globalThis[GLOBAL_KEY]?.onNavigate?.();
}

function onNavigate() {
  void start("navigate");
}

let currentPageKey;
function onSearchEntryChange() {
  const key = searchPageKey(location.href);
  if (key === currentPageKey) return;
  currentPageKey = key;
  onNavigate();
}

/** @type {number | undefined} */
let contextGuardTimer;
/** @type {number | undefined} */
let navigationTimer;
/** @type {{ disconnect: () => void } | null} */
let titleObserver = null;

function installContextGuard(view) {
  if (!view || typeof view.setInterval !== "function") return;
  contextGuardTimer = view.setInterval(() => {
    if (isExtensionContextValid()) return;
    disposeController();
  }, 1500);
}

/**
 * 监听同文档搜索切换（Google/Bing 换筛选、点相关搜索）。
 *
 * 注意：内容脚本跑在隔离 JS 世界里，覆盖 history.pushState/replaceState 只能影响
 * 本世界——页面调用的是它自己那份方法，所以那种写法永远不触发。改成三路触发：
 * popstate（前进后退）、URL 键轮询、<title> 变化（换查询时标题必变）。
 */
function installNavigationWatch(view) {
  currentPageKey = searchPageKey(location.href);
  view.addEventListener("popstate", onPopState);
  if (typeof view.setInterval === "function") {
    navigationTimer = view.setInterval(onSearchEntryChange, NAVIGATION_POLL_MS);
  }
  const head = document.head;
  if (!head || typeof MutationObserver !== "function") return;
  // head 变动很频繁，合并到微任务里再比对，避免每个变异都算一遍 URL
  titleObserver = new MutationObserver(scheduleSearchEntryCheck);
  titleObserver.observe(head, { childList: true, subtree: true, characterData: true });
}

const NAVIGATION_POLL_MS = 1000;
let entryCheckQueued = false;

function scheduleSearchEntryCheck() {
  if (entryCheckQueued) return;
  entryCheckQueued = true;
  const run = () => {
    entryCheckQueued = false;
    onSearchEntryChange();
  };
  if (typeof queueMicrotask === "function") queueMicrotask(run);
  else void Promise.resolve().then(run);
}

function disposeController() {
  try {
    lifecycle.disposeAll();
  } catch {
    // ignore
  }
  clearDiagnostic(document);
  stopLayoutStatus();
  // 永久拆掉时恢复可见，避免结果区卡在 hidden
  try {
    endLayoutGate(document);
  } catch {
    // ignore
  }
  const view = document.defaultView;
  if (view && contextGuardTimer != null) {
    view.clearInterval(contextGuardTimer);
    contextGuardTimer = undefined;
  }
  if (view && navigationTimer != null) {
    view.clearInterval?.(navigationTimer);
    navigationTimer = undefined;
  }
  try {
    titleObserver?.disconnect();
  } catch {
    // ignore
  }
  titleObserver = null;
  try {
    view?.removeEventListener?.("popstate", onPopState);
    view?.navigation?.removeEventListener("currententrychange", onSearchEntryChange);
  } catch {
    // ignore
  }
  if (globalThis[GLOBAL_KEY]?.disposeAll === disposeController) {
    delete globalThis[GLOBAL_KEY];
  }
}

globalThis[GLOBAL_KEY] = {
  disposeAll: disposeController,
  onNavigate,
  lifecycle,
};

if (typeof location !== "undefined" && typeof document !== "undefined" && location.href) {
  void start("boot");
  const view = document.defaultView;
  if (view) {
    installContextGuard(view);
    installNavigationWatch(view);
    // DDG 与百度是站内 SPA，原生 navigation 事件能直接看到页面 JS 世界里的 history 更新
    if (view.navigation && (location.hostname === DUCKDUCKGO_HOST || BAIDU_HOSTS.includes(location.hostname))) {
      view.navigation.addEventListener("currententrychange", onSearchEntryChange);
    }
  }
}
