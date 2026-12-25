import { parseDomains } from "./domain-filter.mjs";

export const DEFAULT_PREFS = {
  columnMode: "auto",
  autoPage: true,
  cardDensity: "comfortable",
  maxColumnWidth: 0,
  googleSidebar: true,
  bingSidebar: false,
  showAI: true,
  adsMode: "original",
  pagesPerBatch: 10,
  nearBottomPx: 800,
  autoContinue: false,
  resultOpenMode: "original",
  pinRelated: false,
  emphasizeSite: false,
  dimVisited: false,
  collapsePaa: false,
  collapseVideos: false,
  collapseSnippets: false,
  blockedDomains: [],
};

/**
 * 域名列表上限。整个 prefs 是 storage.sync 的一个 item（8KB 上限），
 * 所以这里只限制条数；真正写不下时由 saveWithStatus 退回本机并告知用户。
 */
export const MAX_BLOCKED_DOMAINS = 200;

/**
 * 屏蔽域名跟着偏好走（storage.sync），读取时必须重新校验：
 * 旧版本、手改 storage 或未来字段变化都可能塞进无效值。
 * 逐个过滤而不是整串解析——一条坏数据不该把整份列表清空。
 */
function normalizeBlockedDomains(value) {
  if (!Array.isArray(value)) return [];
  const hosts = [];
  for (const item of value) {
    if (typeof item !== "string") continue;
    const parsed = parseDomains(item);
    if (parsed) hosts.push(...parsed);
  }
  return [...new Set(hosts)].slice(0, MAX_BLOCKED_DOMAINS);
}

// Presets control the appearance and visibility of search results.
export const PREF_PRESETS = {
  simple: { cardDensity: "comfortable", maxColumnWidth: 0,
    googleSidebar: false, bingSidebar: false, showAI: true, adsMode: "dim",
    collapsePaa: false, collapseVideos: false, collapseSnippets: false },
  reading: { cardDensity: "relaxed", maxColumnWidth: 720,
    googleSidebar: false, bingSidebar: false, showAI: false, adsMode: "collapse",
    collapsePaa: true, collapseVideos: true, collapseSnippets: false },
  minimal: { cardDensity: "compact", maxColumnWidth: 680,
    googleSidebar: false, bingSidebar: false, showAI: false, adsMode: "collapse",
    collapsePaa: true, collapseVideos: true, collapseSnippets: true },
};

export function applyPreset(prefs, name) {
  return normalizePrefs({ ...normalizePrefs(prefs), ...PREF_PRESETS[name] });
}

const COLUMN_MODES = new Set(["auto", "original", "single", "single-center", "double"]);

/**
 * auto 模式的阈值：视口达到该宽度才用双列。
 * 1100 与单列外壳的最大宽度一致——比这更窄时两列会比单列还挤。
 */
export const AUTO_DOUBLE_MIN_WIDTH = 1100;

/**
 * 把存储里的列模式（可能是 auto）解析成本次渲染真正使用的模式。
 * @param {unknown} columnMode
 * @param {unknown} viewportWidth
 * @returns {string}
 */
export function resolveColumnMode(columnMode, viewportWidth) {
  if (columnMode === "auto") {
    const width = Number(viewportWidth);
    // 宽度拿不到时按窄屏处理：单列居中在任何宽度下都不会挤，双列在窄屏会废掉
    return Number.isFinite(width) && width >= AUTO_DOUBLE_MIN_WIDTH ? "double" : "single-center";
  }
  // 未知值回落成显式模式，避免把 auto 继续传进只管具体列数的渲染层
  return typeof columnMode === "string" && COLUMN_MODES.has(columnMode) ? columnMode : "single-center";
}

function numberPref(value, fallback, min, max) {
  return typeof value === "number" && Number.isFinite(value) && value >= min && value <= max
    ? Math.round(value) : fallback;
}

/**
 * @param {unknown} raw
 */
export function normalizePrefs(raw) {
  const source = /** @type {Record<string, any>} */ (raw && typeof raw === "object" ? raw : {});
  const columnMode = COLUMN_MODES.has(source.columnMode) ? source.columnMode : DEFAULT_PREFS.columnMode;
  return {
    columnMode,
    autoPage: typeof source.autoPage === "boolean" ? source.autoPage : DEFAULT_PREFS.autoPage,
    cardDensity: ["compact", "comfortable", "relaxed"].includes(source.cardDensity) ? source.cardDensity : DEFAULT_PREFS.cardDensity,
    maxColumnWidth: source.maxColumnWidth === 0 ? 0 : numberPref(source.maxColumnWidth, 0, 320, 1600),
    googleSidebar: typeof source.googleSidebar === "boolean" ? source.googleSidebar : DEFAULT_PREFS.googleSidebar,
    bingSidebar: typeof source.bingSidebar === "boolean" ? source.bingSidebar : DEFAULT_PREFS.bingSidebar,
    showAI: typeof source.showAI === "boolean" ? source.showAI : DEFAULT_PREFS.showAI,
    adsMode: ["original", "collapse", "dim"].includes(source.adsMode) ? source.adsMode : DEFAULT_PREFS.adsMode,
    pagesPerBatch: numberPref(source.pagesPerBatch, DEFAULT_PREFS.pagesPerBatch, 1, 50),
    nearBottomPx: numberPref(source.nearBottomPx, DEFAULT_PREFS.nearBottomPx, 0, 3000),
    autoContinue: typeof source.autoContinue === "boolean" ? source.autoContinue : DEFAULT_PREFS.autoContinue,
    resultOpenMode: ["original", "current", "new-tab", "background"].includes(source.resultOpenMode) ? source.resultOpenMode : DEFAULT_PREFS.resultOpenMode,
    pinRelated: typeof source.pinRelated === "boolean" ? source.pinRelated : DEFAULT_PREFS.pinRelated,
    emphasizeSite: typeof source.emphasizeSite === "boolean" ? source.emphasizeSite : DEFAULT_PREFS.emphasizeSite,
    dimVisited: typeof source.dimVisited === "boolean" ? source.dimVisited : DEFAULT_PREFS.dimVisited,
    collapsePaa: typeof source.collapsePaa === "boolean" ? source.collapsePaa : false,
    collapseVideos: typeof source.collapseVideos === "boolean" ? source.collapseVideos : false,
    collapseSnippets: typeof source.collapseSnippets === "boolean" ? source.collapseSnippets : false,
    blockedDomains: normalizeBlockedDomains(source.blockedDomains),
  };
}

/**
 * @param {{ prefs?: object }} [initial]
 */
export function createMemoryPrefsStore(initial = {}) {
  let value = normalizePrefs(initial.prefs ?? initial);
  const listeners = new Set();
  return {
    async load() {
      return { ...value };
    },
    async save(next) {
      value = normalizePrefs(next);
      for (const listener of listeners) listener({ ...value });
      return { ...value };
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}

/**
 * @param {typeof chrome.storage} storage
 */
export function createChromePrefsStore(storage) {
  /**
   * 同步失败时只写本机并记录标记；下一次 load 必须先读回这份更新的本机副本，
   * 否则会读到 sync 里的旧值，用户会看到设置“自己回滚了”。
   */
  async function loadLocal() {
    try {
      return await storage.local.get(["prefs", "prefsLocalOnly"]) ?? {};
    } catch {
      return {};
    }
  }

  async function saveWithStatus(next) {
    const prefs = normalizePrefs(next);
    try {
      await storage.sync.set({ prefs });
      // 清掉旧标记，让后续 load 继续优先使用 sync。
      try {
        await storage.local.remove?.("prefsLocalOnly");
      } catch {
        // 旧浏览器或测试桩可能没有 remove；标记残留只影响回退顺序。
      }
      return { prefs, synced: true };
    } catch {
      await storage.local.set({ prefs, prefsLocalOnly: true });
      return { prefs, synced: false };
    }
  }

  return {
    async load() {
      const local = await loadLocal();
      if (local.prefsLocalOnly && local.prefs) return normalizePrefs(local.prefs);
      try {
        const sync = await storage.sync.get("prefs");
        if (sync?.prefs) return normalizePrefs(sync.prefs);
      } catch {
        // sync unavailable
      }
      if (local.prefs) return normalizePrefs(local.prefs);
      return { ...DEFAULT_PREFS };
    },
    saveWithStatus,
    async save(next) {
      return (await saveWithStatus(next)).prefs;
    },
    subscribe(listener) {
      const onChanged = (changes, area) => {
        if (area !== "sync" && area !== "local") return;
        if (!changes.prefs) return;
        listener(normalizePrefs(changes.prefs.newValue ?? DEFAULT_PREFS));
      };
      storage.onChanged.addListener(onChanged);
      return () => {
        try {
          storage.onChanged.removeListener(onChanged);
        } catch {
          // 扩展上下文失效时 removeListener 可能抛错
        }
      };
    },
  };
}
