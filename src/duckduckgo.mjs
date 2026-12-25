import { DUCKDUCKGO_HOST } from "./search-hosts.mjs";
import { DEFAULT_PREFS, resolveColumnMode } from "./preferences.mjs";
import { ENGINE_SELECTORS } from "./engine-selectors.mjs";
import { MAX_RENDERED_RESULTS } from "./result-limits.mjs";

const { resultsList: RESULTS_LIST, organicItem: ORGANIC_ITEM, titleLink: TITLE_LINK,
  moreResults: MORE_RESULTS, endMessage: END_MESSAGE, endText: END_TEXT,
  ignoreEndText: IGNORE_END_TEXT } = ENGINE_SELECTORS.duckduckgo;
const DUPLICATE = "data-bsp-duplicate-result";

export function isDuckDuckGoWeb(url) {
  return url.protocol === "https:" && url.hostname === DUCKDUCKGO_HOST && url.pathname === "/"
    && Boolean(url.searchParams.get("q")?.trim())
    && ["", "web"].includes(url.searchParams.get("ia") ?? "") && !url.searchParams.get("iax");
}

export function duckDuckGoResultsList(document) {
  return document.querySelector(RESULTS_LIST);
}

export function duckDuckGoTitleLink(item) {
  return item.matches(ORGANIC_ITEM) ? item.querySelector(TITLE_LINK) : null;
}

export function createDuckDuckGoSession(document, prefs) {
  let columnMode = resolveColumnMode(prefs.columnMode ?? DEFAULT_PREFS.columnMode, document?.defaultView?.innerWidth);
  let autoPage = prefs.autoPage ?? DEFAULT_PREFS.autoPage;
  let appendedPages = 0;
  const duplicates = new Map();
  const overflowItems = new Set();

  function rawItems() {
    return [...document.querySelectorAll(`${RESULTS_LIST} > ${ORGANIC_ITEM}`)]
      .filter(item => !duplicates.has(item) && duckDuckGoTitleLink(item));
  }

  function shouldCap() {
    return autoPage && columnMode !== "original";
  }

  function clearOverflow() {
    for (const item of overflowItems) {
      overflowItems.delete(item);
      if (!duplicates.has(item)) item.removeAttribute(DUPLICATE);
    }
  }

  function cappedItems() {
    const all = rawItems();
    if (!shouldCap()) {
      clearOverflow();
      return { current: all, overflow: 0 };
    }
    const kept = all.slice(0, MAX_RENDERED_RESULTS);
    const nextOverflow = new Set(all.slice(MAX_RENDERED_RESULTS));
    for (const item of overflowItems) {
      if (nextOverflow.has(item)) continue;
      overflowItems.delete(item);
      if (!duplicates.has(item)) item.removeAttribute(DUPLICATE);
    }
    for (const item of nextOverflow) {
      overflowItems.add(item);
      item.setAttribute(DUPLICATE, "");
    }
    return { current: kept, overflow: nextOverflow.size };
  }

  function items() {
    const all = rawItems();
    return shouldCap() ? all.slice(0, MAX_RENDERED_RESULTS) : all;
  }

  function nextControl() {
    const button = document.querySelector(MORE_RESULTS);
    if (!button || button.disabled || button.getAttribute("aria-disabled") === "true"
      || button.closest("[hidden]") || button.checkVisibility?.() === false) return null;
    return button;
  }

  function isHiddenEndCandidate(element) {
    return Boolean(element.closest?.("script, style, template, noscript, [hidden], [aria-hidden='true']"));
  }

  function scanEndText(root) {
    const stack = [root];
    while (stack.length) {
      const element = stack.pop();
      if (!element || element.nodeType !== 1) continue;
      if (element.matches?.("script, style, template, noscript")) continue;
      if (element.matches?.(ORGANIC_ITEM) || element.matches?.(IGNORE_END_TEXT)) continue;
      const ownText = [...element.childNodes]
        .filter(node => node.nodeType === 3)
        .map(node => node.nodeValue ?? "")
        .join(" ")
        .trim();
      if (ownText && END_TEXT.test(ownText) && !isHiddenEndCandidate(element)) return true;
      for (const child of [...element.children].reverse()) stack.push(child);
    }
    return false;
  }

  function hasEndMessage() {
    for (const marker of document.querySelectorAll(END_MESSAGE)) {
      if (!marker.closest?.(ORGANIC_ITEM) && !marker.closest?.(IGNORE_END_TEXT) && !isHiddenEndCandidate(marker)) {
        return true;
      }
    }
    const list = duckDuckGoResultsList(document);
    if (!list) return false;
    if (scanEndText(list)) return true;
    const wrapperId = ENGINE_SELECTORS.duckduckgo.resultsRoots[0];
    let branch = list;
    let parent = list.parentElement;
    while (parent) {
      for (const child of parent.children) {
        if (child === branch || child.contains(list)) continue;
        if (scanEndText(child)) return true;
      }
      if (parent === document.body || parent.id === wrapperId) break;
      branch = parent;
      parent = parent.parentElement;
    }
    return false;
  }

  function isAtEnd() {
    return !nextControl() && hasEndMessage();
  }

  async function loadNext(button, signal) {
    const timeout = AbortSignal.timeout(15000);
    const waitSignal = signal ? AbortSignal.any([signal, timeout]) : timeout;
    waitSignal.throwIfAborted();
    const before = new Set(items());
    const seen = new Set([...before].map(item => duckDuckGoTitleLink(item).href));
    // DuckDuckGo owns the cursor and renders each batch into the existing React list.
    button.click();
    waitSignal.throwIfAborted();
    const result = await new Promise((resolve, reject) => {
      let sawDuplicate = false;
      let sawLoading = false;
      const stop = () => {
        clearInterval(timer);
        waitSignal.removeEventListener("abort", abort);
      };
      const abort = () => {
        stop();
        if (sawDuplicate && waitSignal.reason?.name === "TimeoutError" && nextControl()) {
          resolve({ added: 0, stopped: false });
        }
        else reject(waitSignal.reason);
      };
      const check = () => {
        const { current, overflow } = cappedItems();
        const added = new Set(current.map(item => duckDuckGoTitleLink(item).href).filter(href => !seen.has(href))).size;
        const atLimit = overflow > 0 || current.length >= MAX_RENDERED_RESULTS;
        const ended = isAtEnd() || (added > 0 && !nextControl()) || atLimit;
        const more = document.querySelector(MORE_RESULTS);
        const loading = more?.disabled || more?.getAttribute("aria-disabled") === "true";
        sawLoading ||= loading;
        const retained = new Set(current.filter(item => before.has(item)).map(item => duckDuckGoTitleLink(item).href));
        const repeated = current.filter(item => {
          if (before.has(item)) return false;
          const href = duckDuckGoTitleLink(item).href;
          if (retained.has(href)) return true;
          retained.add(href);
          return false;
        });
        // Keep the React nodes in place so its next render can update or remove them.
        for (const item of repeated) {
          duplicates.set(item, duckDuckGoTitleLink(item).href);
          item.setAttribute(DUPLICATE, "");
        }
        sawDuplicate ||= repeated.length > 0;
        if (!added && !ended && !(sawDuplicate && sawLoading && nextControl())) return;
        stop();
        resolve({ added, stopped: ended, resultLimit: atLimit });
      };
      const timer = setInterval(check, 100);
      waitSignal.addEventListener("abort", abort, { once: true });
      check();
    });
    if (result.added || !result.stopped) appendedPages += 1;
    return result.resultLimit ? result : { added: result.added, stopped: result.stopped };
  }

  cappedItems();

  return {
    engine: "duckduckgo",
    get items() { return items(); },
    get autoPage() { return autoPage; },
    get appendedPages() { return appendedPages; },
    get layoutMode() { return columnMode === "original" ? null : columnMode; },
    nextControl,
    isAtEnd,
    loadNext,
    apply(next) {
      if (next.columnMode) columnMode = resolveColumnMode(next.columnMode, document?.defaultView?.innerWidth);
      if (typeof next.autoPage === "boolean") autoPage = next.autoPage;
      cappedItems();
    },
    // The stylesheet lays out native list items in place, including newly rendered batches.
    refresh() {
      for (const [item, href] of duplicates) {
        if (item.isConnected && duckDuckGoTitleLink(item)?.href === href) continue;
        item.removeAttribute(DUPLICATE);
        duplicates.delete(item);
      }
      cappedItems();
    },
    dispose() {
      for (const item of duplicates.keys()) item.removeAttribute(DUPLICATE);
      duplicates.clear();
      for (const item of overflowItems) item.removeAttribute(DUPLICATE);
      overflowItems.clear();
    },
  };
}
