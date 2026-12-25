import { GOOGLE_HOSTS, BING_HOSTS, isBaiduSearchPath } from "./search-hosts.mjs";
import { isSpecialResult, resultBlocks } from "./result-blocks.mjs";
import { BAIDU_OVERVIEW, BING_OVERVIEW, GOOGLE_OVERVIEW } from "./ai-overview.mjs";
import { createDuckDuckGoSession, duckDuckGoTitleLink, isDuckDuckGoWeb } from "./duckduckgo.mjs";
import { DEFAULT_PREFS, resolveColumnMode } from "./preferences.mjs";
import { ENGINE_SELECTORS } from "./engine-selectors.mjs";
import { MAX_RENDERED_RESULTS } from "./result-limits.mjs";

const PAGE_SIZE = 10;

/**
 * @param {string} url
 */
export function isDesktopWebSearch(url) {
  const parsed = readUrl(url);
  if (!parsed) return false;
  return isGoogleWeb(parsed) || isBingWeb(parsed) || isDuckDuckGoWeb(parsed) || isBaiduWeb(parsed);
}

/**
 * @param {string} url
 * @param {Document} [document] 当前已加载的一页，优先使用引擎实际的「下一页」链接
 * @returns {string | null}
 */
export function nextPageUrl(url, document) {
  const parsed = readUrl(url);
  if (!parsed) return null;
  if (isBaiduWeb(parsed)) {
    const offset = Number(parsed.searchParams.get("pn") ?? "0");
    if (!Number.isSafeInteger(offset) || offset < 0) return null;
    for (const link of document?.querySelectorAll(':is(#page, [tpl="app/page"]) a:is(.n, [rel="next"])[href]') ?? []) {
      try {
        const next = new URL(link.getAttribute("href"), parsed);
        const nextOffset = Number(next.searchParams.get("pn"));
        if (next.origin === parsed.origin && isBaiduWeb(next) && baiduQuery(next) === baiduQuery(parsed)
          && Number.isSafeInteger(nextOffset) && nextOffset > offset) return next.href;
      } catch {
        // Ignore invalid native pagination links.
      }
    }
    return null;
  }
  if (!(isGoogleWeb(parsed) || isBingWeb(parsed))) return null;
  const bing = isBingWeb(parsed);
  const offsetKey = bing ? "first" : "start";
  const defaultOffset = bing ? 1 : 0;
  const offset = Number(parsed.searchParams.get(offsetKey) || defaultOffset);
  if (!Number.isSafeInteger(offset) || offset < defaultOffset) return null;
  const configuredStep = Number(parsed.searchParams.get(bing ? "count" : "num") || PAGE_SIZE);
  const pageSize = Number.isSafeInteger(configuredStep) && configuredStep > 0 ? configuredStep : PAGE_SIZE;
  // Bing's regional redirect markers can send a valid pagination request back to page one.
  if (bing) {
    parsed.searchParams.delete("rdr");
    parsed.searchParams.delete("rdrig");
  }
  const href = document?.querySelector(bing
    ? ENGINE_SELECTORS.bing.paginationNextHref
    : ENGINE_SELECTORS.google.paginationNextHref)?.getAttribute("href");
  if (!href && document?.querySelector(bing
    ? ENGINE_SELECTORS.bing.paginationPreviousHref
    : ENGINE_SELECTORS.google.paginationPreviousHref)) return null;
  if (href) {
    try {
      const next = new URL(href, parsed);
      const nextOffset = Number(next.searchParams.get(offsetKey) || defaultOffset);
      if (next.origin === parsed.origin && isDesktopWebSearch(next.toString())
        && next.searchParams.get("q") === parsed.searchParams.get("q")
        && Number.isSafeInteger(nextOffset) && nextOffset > offset) {
        if (bing) {
          next.searchParams.delete("rdr");
          next.searchParams.delete("rdrig");
        }
        return next.toString();
      }
    } catch {
      // 无效分页链接退回按偏移量推算。
    }
  }
  if (isBingWeb(parsed)) {
    parsed.searchParams.set("first", String(offset + pageSize));
    return parsed.toString();
  }
  if (isGoogleWeb(parsed)) {
    parsed.searchParams.set("start", String(offset + pageSize));
    return parsed.toString();
  }
  return null;
}

/**
 * @param {Document} document
 * @param {string} url
 * @param {{ columnMode?: string, autoPage?: boolean }} prefs
 */
export function createSearchSession(document, url, prefs) {
  const parsed = readUrl(url);
  if (parsed && isDuckDuckGoWeb(parsed)) return createDuckDuckGoSession(document, prefs);
  const engine = detectEngine(url);
  if (!engine) throw new Error("不是桌面版网页搜索");
  const state = {
    columnMode: resolveColumnMode(prefs.columnMode ?? DEFAULT_PREFS.columnMode, document?.defaultView?.innerWidth),
    autoPage: prefs.autoPage ?? DEFAULT_PREFS.autoPage,
  };
  /** @type {WeakMap<Element, Comment>} */
  const origins = new WeakMap();
  let appendedPages = 0;

  layout();

  return {
    get items() { return listOrganic(document); },
    get appendedPages() {
      return appendedPages;
    },
    get autoPage() {
      return state.autoPage;
    },
    get engine() {
      return engine.name;
    },
    get layoutMode() {
      return state.columnMode !== "original" ? state.columnMode : null;
    },
    ingest(nextDocument) {
      // 页数暂停由 pager 管理，用户可明确选择继续加载下一批。
      if (!state.autoPage) return { added: 0, stopped: true };
      const currentCount = listOrganic(document).length;
      if (currentCount >= MAX_RENDERED_RESULTS) {
        return { added: 0, stopped: true, resultLimit: true };
      }
      const known = new Set(listOrganic(document).map((item) => engine.itemHref(item)));
      const fresh = listOrganic(nextDocument).filter((item) => {
        const href = engine.itemHref(item);
        if (href === "" || known.has(href)) return false;
        known.add(href);
        return true;
      }).slice(0, MAX_RENDERED_RESULTS - currentCount);
      if (fresh.length === 0) return { added: 0, stopped: true };
      const dest = document.getElementById("bsp-results") ?? engine.resultsRoot(document);
      if (!dest) return { added: 0, stopped: true };
      const pagination = engine.nativeLayout
        ? dest.querySelector(ENGINE_SELECTORS.baidu.pagination)
        : null;
      let added = 0;
      for (const item of fresh) {
        const card = document.importNode(item, true);
        stripActiveContent(card, url);
        if (!titleLink(card)) continue;
        dest.insertBefore(card, pagination);
        added += 1;
      }
      if (!added) return { added: 0, stopped: true };
      appendedPages += 1;
      const resultLimit = listOrganic(document).length >= MAX_RENDERED_RESULTS;
      return resultLimit
        ? { added, stopped: true, resultLimit: true }
        : { added, stopped: false };
    },
    apply(next) {
      if (next.columnMode) state.columnMode = resolveColumnMode(next.columnMode, document?.defaultView?.innerWidth);
      if (typeof next.autoPage === "boolean") state.autoPage = next.autoPage;
      layout();
    },
    /** 引擎 DOM 有新结果时重新收纳，不改偏好 */
    refresh() {
      layout();
    },
    /** 还原原生结果 DOM，避免 SPA 反复 boot 时 #bsp-results 与 origin 注释堆积 */
    dispose() {
      if (!engine.nativeLayout) restoreOriginal();
      appendedPages = 0;
    },
  };

  function layout() {
    if (engine.nativeLayout) return;
    switch (state.columnMode) {
      case "original":
        restoreOriginal();
        break;
      case "single":
      case "single-center":
      case "double":
        moveResults(state.columnMode);
        break;
      default: {
        const unknown = state.columnMode;
        throw new Error(`未知列模式: ${unknown}`);
      }
    }
  }

  function moveResults(mode) {
    const root = engine.resultsRoot(document);
    if (!root) return;
    const pending = listOrganic(document).filter((item) => !document.getElementById("bsp-results")?.contains(item));
    for (const item of pending) rememberOrigin(item);
    const box = ensureBox(root, pending[0]);
    box.dataset.mode = mode;
    for (const item of pending) box.appendChild(item);
    // 只标记结果盒的祖先路径，AI 模块内部、导航和右栏不参与重排。
    if (engine.name === "google") {
      const column = document.getElementById("center_col");
      const stop = column?.contains(box) ? column : root.parentElement;
      for (let el = box.parentElement; el && el !== stop; el = el.parentElement) {
        el.setAttribute("data-bsp-results-path", "");
      }
    }
  }

  function restoreOriginal() {
    for (const el of document.querySelectorAll("[data-bsp-results-path]")) {
      el.removeAttribute("data-bsp-results-path");
    }
    const box = document.getElementById("bsp-results");
    const root = engine.resultsRoot(document);
    if (box) {
      const kids = [...box.children];
      for (const item of kids) {
        const placeholder = origins.get(item);
        if (placeholder?.parentNode) {
          placeholder.parentNode.insertBefore(item, placeholder);
          placeholder.remove();
          origins.delete(item);
          continue;
        }
        if (root) root.appendChild(item);
        else item.remove();
        origins.delete(item);
      }
      const host = box.parentElement?.hasAttribute("data-bsp-results-host")
        ? box.parentElement
        : null;
      box.remove();
      host?.remove();
    }
    if (root) scrubOriginComments(root);
    else {
      const fallbackIds = [
        ...ENGINE_SELECTORS.google.resultsRoots,
        ...ENGINE_SELECTORS.bing.resultsRoots,
        ...ENGINE_SELECTORS.baidu.resultsRoots,
        ...ENGINE_SELECTORS.duckduckgo.resultsRoots,
        "center_col",
      ];
      for (const id of new Set(fallbackIds)) {
        const el = document.getElementById(id);
        if (el) scrubOriginComments(el);
      }
    }
  }

  /**
   * @param {ParentNode | null} scope
   */
  function scrubOriginComments(scope) {
    if (!scope) return;
    const doc = scope.nodeType === 9
      ? /** @type {Document} */ (scope)
      : /** @type {Element} */ (scope).ownerDocument;
    if (!doc || typeof doc.createTreeWalker !== "function") {
      scrubOriginCommentsFallback(scope);
      return;
    }
    const walker = doc.createTreeWalker(scope, 128 /* NodeFilter.SHOW_COMMENT */);
    /** @type {Comment[]} */
    const doomed = [];
    let node = walker.nextNode();
    while (node) {
      const comment = /** @type {Comment} */ (node);
      if (String(comment.data ?? "").includes("bsp-origin")) doomed.push(comment);
      node = walker.nextNode();
    }
    for (const comment of doomed) comment.remove();
  }

  /**
   * @param {ParentNode | null} scope
   */
  function scrubOriginCommentsFallback(scope) {
    if (!scope?.childNodes) return;
    for (const child of [...scope.childNodes]) {
      if (child.nodeType === 8 && String(/** @type {Comment} */ (child).data ?? "").includes("bsp-origin")) {
        child.remove();
        continue;
      }
      if (child.nodeType === 1) scrubOriginCommentsFallback(/** @type {Element} */ (child));
    }
  }

  function ensureBox(root, firstResult) {
    const existing = document.getElementById("bsp-results");
    if (existing) return existing;
    const box = document.createElement("div");
    box.id = "bsp-results";
    // 保留顶部 AI/广告的位置，不再无条件插到 firstChild 前。
    let anchor = firstResult;
    while (anchor?.parentElement && anchor.parentElement !== root) anchor = anchor.parentElement;
    if (anchor?.parentElement !== root) anchor = null;
    // 必应结果根是 ol：不能直接塞 div，用 li 宿主包一层，避免浏览器「修正」DOM
    if (root.tagName === "OL" || root.tagName === "UL") {
      const host = document.createElement("li");
      host.setAttribute("data-bsp-results-host", "1");
      host.style.setProperty("list-style", "none", "important");
      host.style.setProperty("margin", "0", "important");
      host.style.setProperty("padding", "0", "important");
      host.style.setProperty("display", "block", "important");
      host.style.setProperty("width", "100%", "important");
      host.style.setProperty("max-width", "100%", "important");
      host.appendChild(box);
      root.insertBefore(host, anchor);
    } else {
      root.insertBefore(box, anchor);
    }
    return box;
  }

  function rememberOrigin(item) {
    if (origins.has(item) || !item.parentNode) return;
    const placeholder = item.ownerDocument.createComment("bsp-origin");
    item.parentNode.insertBefore(placeholder, item);
    origins.set(item, placeholder);
  }

  function listOrganic(root) {
    return engine.organicItems(root);
  }
}

/**
 * @param {string} url
 */
function detectEngine(url) {
  const parsed = readUrl(url);
  if (!parsed) return null;
  if (isGoogleWeb(parsed)) return googleEngine;
  if (isBingWeb(parsed)) return bingEngine;
  if (isBaiduWeb(parsed)) return baiduEngine;
  return null;
}

const googleEngine = {
  name: "google",
  resultsRoot(document) {
    return ENGINE_SELECTORS.google.resultsRoots.map(id => document.getElementById(id)).find(Boolean) ?? null;
  },
  organicItems(root) {
    const blocks = resultBlocks(root);
    return [...root.querySelectorAll(ENGINE_SELECTORS.google.organicItems)].filter((element) => {
      if (!isGoogleOrganic(element) || isSpecialResult(element, blocks)) return false;
      if (element.parentElement?.closest(".g, .tF2Cxc")) return false;
      return true;
    });
  },
  itemHref(item) {
    const link = titleLink(item) ?? item.querySelector("a[href]");
    return googleTargetUrl(link?.getAttribute("href") ?? "");
  },
};

const bingEngine = {
  name: "bing",
  resultsRoot(document) {
    return ENGINE_SELECTORS.bing.resultsRoots.map(id => document.getElementById(id)).find(Boolean) ?? null;
  },
  organicItems(root) {
    const blocks = resultBlocks(root);
    return [...root.querySelectorAll(ENGINE_SELECTORS.bing.organicItems)]
      .filter(element => isBingOrganic(element) && !element.matches(BING_OVERVIEW) && !element.querySelector(BING_OVERVIEW)
        && !isSpecialResult(element, blocks));
  },
  itemHref(item) {
    return bingTargetUrl(titleLink(item)?.getAttribute("href") ?? "");
  },
};

const baiduEngine = {
  name: "baidu",
  nativeLayout: ENGINE_SELECTORS.baidu.nativeLayout,
  resultsRoot(document) {
    return ENGINE_SELECTORS.baidu.resultsRoots.map(id => document.getElementById(id)).find(Boolean) ?? null;
  },
  organicItems(root) {
    return [...root.querySelectorAll(ENGINE_SELECTORS.baidu.organicItems)]
      .filter(element => !element.matches(BAIDU_OVERVIEW) && titleLink(element));
  },
  itemHref(item) {
    return item.getAttribute("mu")?.trim() || titleLink(item)?.getAttribute("href") || "";
  },
};

const NAVIGATION_ATTRIBUTES = new Set(["href", "src", "action", "formaction", "poster", "background"]);
const RESOURCE_LIST_ATTRIBUTES = new Set(["srcset", "imagesrcset"]);

function stripActiveContent(card, base) {
  for (const element of card.querySelectorAll("script, style, iframe, frame, object, embed, base, meta, link, animate, set, animateMotion, animateTransform")) {
    element.remove();
  }
  for (const element of [card, ...card.querySelectorAll("*")]) {
    for (const attribute of [...element.attributes]) {
      const name = attribute.localName.toLowerCase();
      // Duplicate ids and forged extension state can interfere with engine scripts and our own selectors.
      if (name.startsWith("on") || name.startsWith("data-bsp-") || name === "id" || name === "srcdoc" || name === "ping") {
        element.removeAttribute(attribute.name);
        continue;
      }
      // srcset 无法逐项校验，直接丢弃；图片仍可用已校验的 src。
      if (RESOURCE_LIST_ATTRIBUTES.has(name)) {
        element.removeAttribute(attribute.name);
        continue;
      }
      // 内联样式里的 url() 会在无用户操作时发起请求，替换成 none 保留其余声明。
      if (name === "style") {
        if (/url\s*\(/i.test(attribute.value)) {
          element.setAttribute(attribute.name, attribute.value.replace(/url\s*\([^)]*\)/gi, "none"));
        }
        continue;
      }
      if (!NAVIGATION_ATTRIBUTES.has(name)) continue;
      const value = attribute.value.trim();
      if (name === "src" && element.localName === "img" && /^data:image\//i.test(value)) continue;
      try {
        const url = new URL(value, base);
        if (value && (url.protocol === "https:" || url.protocol === "http:") && !url.username && !url.password) continue;
      } catch {
        // Invalid navigation URLs are stripped below.
      }
      element.removeAttribute(attribute.name);
    }
  }
}

export function titleLink(item) {
  const duckDuckGoLink = duckDuckGoTitleLink(item);
  if (duckDuckGoLink) return duckDuckGoLink;
  const heading = item.querySelector(item.matches("li.b_algo") ? "h2" : "h3");
  return heading?.querySelector("a[href]") ?? heading?.closest("a[href]") ?? null;
}

/** Google /url?q= 包装链接的追踪参数每页都变，用目标地址去重和打开。 */
export function googleTargetUrl(href, base = "https://www.google.com") {
  if (!href) return "";
  try {
    const parsed = new URL(href, base);
    if (!GOOGLE_HOSTS.includes(parsed.hostname) || parsed.pathname !== "/url") return href;
    const target = parsed.searchParams.get("q") ?? parsed.searchParams.get("url");
    if (!target) return href;
    const resolved = new URL(target, base);
    if (!["http:", "https:"].includes(resolved.protocol) || resolved.username || resolved.password) return "";
    return resolved.href;
  } catch {
    return href;
  }
}

/** 必应追踪参数每页都变；u=a1<base64url> 才是真实地址，用它去重。 */
export function bingTargetUrl(href) {
  if (!href) return "";
  try {
    const parsed = new URL(href, "https://www.bing.com");
    const encoded = parsed.pathname === "/ck/a" ? parsed.searchParams.get("u") : null;
    if (!encoded?.startsWith("a1")) return href;
    const base64 = encoded.slice(2).replace(/-/g, "+").replace(/_/g, "/");
    return atob(base64.padEnd(Math.ceil(base64.length / 4) * 4, "="));
  } catch {
    return href;
  }
}

/**
 * @param {Element} element
 */
function isGoogleOrganic(element) {
  const isLegacy = element.classList.contains("g");
  const isModern = element.classList.contains("tF2Cxc");
  if (!isLegacy && !isModern) return false;
  if (element.closest(`#tads, #bottomads, #tadsb, #rhs, .uEierd, [data-text-ad], .kp-wholepage, ${GOOGLE_OVERVIEW}`)) return false;
  if (element.querySelector(".related-question-pair")) return false;
  if (!element.querySelector("h3") || !element.querySelector("a[href]")) return false;
  return true;
}

/**
 * @param {Element} element
 */
function isBingOrganic(element) {
  if (element.closest(".b_ad, .b_adTop, .b_adBottom")) return false;
  if (element.querySelector(".b_adSlug, .b_adProvider")) return false;
  return element.querySelector("h2 a[href]") !== null;
}

/**
 * @param {URL} url
 */
function isGoogleWeb(url) {
  if (!GOOGLE_HOSTS.includes(url.hostname)) return false;
  if (url.protocol !== "https:") return false;
  if (url.pathname !== "/search") return false;
  if (!url.searchParams.get("q")) return false;
  if (url.searchParams.has("tbm")) return false;
  const udm = url.searchParams.get("udm");
  if (udm && udm !== "14") return false;
  return true;
}

/**
 * @param {URL} url
 */
function isBingWeb(url) {
  if (!BING_HOSTS.includes(url.hostname)) return false;
  if (url.protocol !== "https:") return false;
  if (url.pathname !== "/search") return false;
  return Boolean(url.searchParams.get("q"));
}

function isBaiduWeb(url) {
  return isBaiduSearchPath(url) && Boolean(baiduQuery(url)?.trim());
}

function baiduQuery(url) {
  return url.searchParams.get("wd") ?? url.searchParams.get("word");
}

/**
 * @param {string} url
 * @returns {URL | null}
 */
function readUrl(url) {
  try {
    return new URL(url);
  } catch {
    return null;
  }
}
