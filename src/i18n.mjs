export const DEFAULT_LOCALE = "en";

/** @typedef {"en" | "zh"} Locale */

/** @type {Record<Locale, Record<string, string>>} */
export const MESSAGES = {
  en: {
    onboardingLabel: "Getting started",
    onboardingLayout: "Side-by-side results",
    onboardingPaging: "Auto page on scroll",
    onboardingCleanup: "Fold related questions",
    onboardingTry: "Enable dual columns and preview",
    onboardingSkip: "Skip",
    onboardingStarting: "Opening preview…",
    onboardingFailed: "Could not connect to SearchLayout. Reopen the popup and try again.",
    onboardingPreviewFailed: "Dual columns are on. Could not open Bing. Try again.",
    onboardingStorageFailed: "Could not save the change. Try again.",
    presetsLabel: "Reading presets",
    presetSimple: "Simple",
    presetReading: "Focused reading",
    presetMinimal: "Minimal distractions",
    presetCustom: "Custom",
    advanced: "More settings",
    tabContent: "Content",
    tabDomains: "Domains",
    tabAppearance: "Appearance",
    tabPaging: "Paging",
    tabNavigation: "Navigation",
    pagingMovedHint: "The auto-page on/off switch is in the Layout card.",
    cleanResults: "Clean up results",
    collapsePaa: "Collapse People Also Ask",
    collapseVideos: "Collapse video carousels",
    collapseSnippets: "Collapse featured snippets",
    blocksHint: "Each block can still be expanded on the page.",
    domainApplyFailed: "Could not save blocked domains. Try again.",
    prefsSaveFailed: "Could not save settings. Change a setting or choose a preset to retry.",
    prefsSaveLocal: "Saved on this device only; not synced with your Chrome account.",
    helpTitle: "Layout not applied?",
    helpIntro: "Open a supported search results page from Google, Bing, DuckDuckGo or Baidu, then check the current tab.",
    helpStepReload: "Reload the results page once, especially after updating or reloading the extension.",
    helpStepSettings: "Make sure the layout mode is not Original and the extension is enabled in chrome://extensions.",
    helpStepEngine: "Search engines sometimes change their page structure. If the check reports a diagnostic code, please report it.",
    helpCheck: "Check current tab",
    helpChecking: "Checking this tab…",
    helpReport: "Report an issue",
    helpCopy: "Copy diagnostics",
    helpCopied: "Diagnostics copied. Paste them into the issue if useful.",
    helpCopyFailed: "Could not copy. Try again.",
    helpActive: "Layout is active: {engine}, {mode}.",
    helpUnknownEngine: "search engine",
    helpNoResults: "No results container was found. The search engine may have changed its page structure.",
    helpStillLoading: "This page is still loading. Wait a moment, then check again.",
    helpInactive: "The page loaded, but no custom layout is active. If you chose Original, this is expected; otherwise reload and try again.",
    helpNotSearch: "This tab is not a supported search results page, or the extension was just reloaded. Reload the page and try again.",
    helpNoTab: "No active tab found. Open a search results page and try again.",
    helpUnavailable: "Layout check is unavailable here. Open the popup on a search results page.",
    helpCheckFailed: "Could not check this tab. Reload the page and try again.",
    restoreTitle: "Reset",
    restoreDefaults: "Restore defaults",
    restoreConfirm: "Click again to reset",
    restoreConfirmHint: "This also clears blocked domains.",
    restoreDone: "Defaults restored.",
    domainTitle: "Blocked domains",
    domainLabel: "Domains (including subdomains)",
    domainHelp: "Separate with spaces or commas, e.g. pinterest.com, zhihu.com. Applies to every search page and stays after reload. Nothing is uploaded.",
    domainApply: "Apply",
    domainClear: "Restore all",
    domainInvalid: "Enter valid domains, without paths or wildcards.",
    domainTooMany: "Too many domains ({count}). Reduce the list to 200 or fewer.",
    domainCount: "Blocking {count} domains",
    foldedPaa: "People Also Ask — expand to view",
    foldedVideos: "Videos — expand to view",
    foldedSnippets: "Featured snippet — expand to view",
    browsing: "Results & navigation",
    resultOpenMode: "Open result titles",
    openOriginal: "Engine default",
    openCurrent: "Current tab",
    openNew: "New tab",
    openBackground: "Background tab",
    openHint: "New / background tabs keep your results page. Modifier clicks keep browser behavior.",
    pinRelated: "Pin related searches at the bottom",
    emphasizeSite: "Emphasize site icon & domain",
    dimVisited: "Mute visited link colors",
    visitedHint: "No history access. New / background tabs are also marked as opened on this page until reload.",
    relatedSearches: "Related searches",
    openFailed: "Could not open tab. Click the title to retry, or use the browser’s link menu.",
    tagline: "Cleaner, more readable search layouts",
    layout: "Layout",
    layoutHint: "Applies instantly",
    actionTitle: "SearchLayout · {mode}",
    openGitHub: "SearchLayout",
    modeAuto: "Auto",
    modeAutoDesc: "Dual on wide screens",
    modeOriginal: "Original",
    modeOriginalDesc: "Keep the engine layout",
    modeSingle: "Single",
    modeSingleDesc: "Stack results vertically",
    modeSingleCenter: "Centered",
    modeSingleCenterDesc: "Comfortable reading width",
    modeDouble: "Dual",
    modeDoubleDesc: "Side-by-side on wide screens",
    reading: "Reading",
    autoPage: "Auto page",
    autoPageDesc: "Load the next page at the bottom",
    langEn: "EN",
    langZh: "中文",
    langLabel: "Language",
    pagesLoaded: "Pages added: {count}",
    pageLoading: "Loading next page…",
    pageFailed: "Could not load results. Try again.",
    pageLimit: "Auto loading paused",
    pageEnd: "No more new results",
    pageRetry: "Retry",
    pageMore: "Load more",
    pageTop: "Back to top",
    appearance: "Appearance",
    cardDensity: "Card density",
    densityCompact: "Compact",
    densityComfortable: "Comfortable",
    densityRelaxed: "Relaxed",
    maxColumnWidth: "Max column width (px)",
    widthHint: "Blank = automatic; 320–1600 per column",
    visibility: "Sidebars, AI & ads",
    googleSidebar: "Google sidebar and AI sources",
    bingSidebar: "Bing sidebar",
    showAI: "Google AI Overview",
    adsMode: "Top / bottom ads",
    adsOriginal: "Original",
    adsCollapse: "Collapse",
    adsDim: "Dim",
    adsHint: "Local only. Collapsed ads can be expanded.",
    foldedAds: "Ads — expand to view",
    pagingOptions: "Paging options",
    pagesPerBatch: "Pages per batch",
    nearBottomPx: "Distance from bottom (px)",
    autoContinue: "Continue after each batch",
    autoContinueHint: "Off: pause at the batch limit. On: keep loading while near the bottom.",
  },
  zh: {
    onboardingLabel: "快速上手",
    onboardingLayout: "双列看结果",
    onboardingPaging: "滚动自动翻页",
    onboardingCleanup: "折叠相关问题",
    onboardingTry: "一键开启双列并预览",
    onboardingSkip: "跳过",
    onboardingStarting: "正在打开预览…",
    onboardingFailed: "未能连接 SearchLayout，请重新打开弹窗再试。",
    onboardingPreviewFailed: "双列已开启，但未能打开 Bing，请重试。",
    onboardingStorageFailed: "未能保存更改，请重试。",
    presetsLabel: "阅读预设",
    presetSimple: "简洁",
    presetReading: "专注阅读",
    presetMinimal: "极简干扰",
    presetCustom: "自定义",
    advanced: "更多设置",
    tabContent: "内容",
    tabDomains: "域名",
    tabAppearance: "外观",
    tabPaging: "翻页",
    tabNavigation: "导航",
    pagingMovedHint: "自动翻页开关在「布局」卡片。",
    cleanResults: "精简结果页",
    collapsePaa: "折叠「大家还在问」",
    collapseVideos: "折叠视频轮播",
    collapseSnippets: "折叠精选摘要",
    blocksHint: "各类内容独立控制，折叠后仍可在页面展开。",
    domainApplyFailed: "未能保存屏蔽域名，请重试。",
    prefsSaveFailed: "设置保存失败。修改任意设置或选择预设即可重试。",
    prefsSaveLocal: "已保存到本机，未同步。",
    helpTitle: "布局没有生效？",
    helpIntro: "打开 Google、必应、百度或 DuckDuckGo 的搜索结果页，再检查当前标签。",
    helpStepReload: "刷新一次结果页，尤其是在更新或重新加载扩展之后。",
    helpStepSettings: "确认列模式不是「原始」，并已在 chrome://extensions 中启用扩展。",
    helpStepEngine: "搜索引擎有时会改版。如果检查发现诊断代码，请反馈给我们。",
    helpCheck: "检查当前标签",
    helpChecking: "正在检查当前标签…",
    helpReport: "反馈问题",
    helpCopy: "复制诊断信息",
    helpCopied: "诊断信息已复制，可粘贴到问题反馈中。",
    helpCopyFailed: "复制失败，请重试。",
    helpActive: "布局已生效：{engine}，{mode}。",
    helpUnknownEngine: "搜索引擎",
    helpNoResults: "没找到结果容器，搜索引擎可能已经改版。",
    helpStillLoading: "页面仍在加载，请稍后再检查。",
    helpInactive: "页面已加载，但当前没有自定义布局。如果你选的是「原始」，这是正常的；否则请刷新页面再试。",
    helpNotSearch: "当前标签不是支持的搜索结果页，或扩展刚刚重新加载。请刷新页面后再试。",
    helpNoTab: "没有找到当前标签，请打开搜索结果页后再试。",
    helpUnavailable: "这里无法检查布局，请在搜索结果页打开弹窗。",
    helpCheckFailed: "无法检查当前标签，请刷新页面后再试。",
    restoreTitle: "重置",
    restoreDefaults: "恢复默认设置",
    restoreConfirm: "再次点击确认重置",
    restoreConfirmHint: "这也会清空屏蔽域名。",
    restoreDone: "已恢复默认设置。",
    domainTitle: "屏蔽域名",
    domainLabel: "域名（包含子域名）",
    domainHelp: "空格或逗号分隔，如 pinterest.com、zhihu.com。对所有搜索页长期生效，刷新后仍然保留，不上传任何数据。",
    domainApply: "应用",
    domainClear: "恢复全部",
    domainInvalid: "请输入有效域名，不含路径或通配符。",
    domainTooMany: "域名过多（{count} 个），请减少到 200 个以内。",
    domainCount: "已屏蔽 {count} 个域名",
    foldedPaa: "大家还在问 — 展开查看",
    foldedVideos: "视频轮播 — 展开查看",
    foldedSnippets: "精选摘要 — 展开查看",
    browsing: "结果与导航",
    resultOpenMode: "结果标题打开方式",
    openOriginal: "保持引擎默认",
    openCurrent: "当前标签",
    openNew: "新标签",
    openBackground: "后台标签",
    openHint: "新标签／后台标签会保留结果页；组合键点击仍遵循浏览器行为。",
    pinRelated: "底部固定相关搜索",
    emphasizeSite: "强化站点图标与域名",
    dimVisited: "弱化已访问链接颜色",
    visitedHint: "不读取浏览历史；新标签／后台标签成功打开后在当前页标记，刷新后清除。",
    relatedSearches: "相关搜索",
    openFailed: "打开标签失败，请再次点击标题，或使用浏览器的链接菜单。",
    tagline: "把搜索结果排成更易读的版式",
    layout: "布局",
    layoutHint: "立即生效",
    actionTitle: "SearchLayout · {mode}",
    openGitHub: "SearchLayout",
    modeAuto: "自动",
    modeAutoDesc: "宽屏双列，窄屏单列",
    modeOriginal: "原始",
    modeOriginalDesc: "不改引擎排版",
    modeSingle: "单列",
    modeSingleDesc: "卡片纵向堆叠",
    modeSingleCenter: "单列居中",
    modeSingleCenterDesc: "阅读宽度更舒适",
    modeDouble: "双列",
    modeDoubleDesc: "宽屏并排浏览",
    reading: "阅读",
    autoPage: "自动翻页",
    autoPageDesc: "滚到底部时加载下一页结果",
    langEn: "EN",
    langZh: "中文",
    langLabel: "语言",
    pagesLoaded: "已追加 {count} 页",
    pageLoading: "正在加载下一页…",
    pageFailed: "加载失败，请重试",
    pageLimit: "已暂停自动加载",
    pageEnd: "没有更多新结果",
    pageRetry: "重试",
    pageMore: "继续加载",
    pageTop: "返回顶部",
    appearance: "阅读外观",
    cardDensity: "卡片密度",
    densityCompact: "紧凑",
    densityComfortable: "舒适",
    densityRelaxed: "宽松",
    maxColumnWidth: "最大单列宽度（px）",
    widthHint: "留空为自动；每列 320–1600px",
    visibility: "侧栏、AI 与广告",
    googleSidebar: "显示 Google 右栏和 AI 来源卡",
    bingSidebar: "显示 Bing 右栏",
    showAI: "显示 Google AI 概览",
    adsMode: "顶部／底部广告",
    adsOriginal: "保持原样",
    adsCollapse: "折叠",
    adsDim: "弱化",
    adsHint: "仅本地处理，折叠后仍可展开查看。",
    foldedAds: "广告 — 展开查看",
    pagingOptions: "翻页设置",
    pagesPerBatch: "每批页数",
    nearBottomPx: "距底部距离（px）",
    autoContinue: "每批加载后自动继续",
    autoContinueHint: "关闭时到批次上限暂停；开启后接近底部会继续加载。",
  },
};

/**
 * @param {unknown} raw
 * @returns {Locale}
 */
export function normalizeLocale(raw) {
  return raw === "zh" ? "zh" : DEFAULT_LOCALE;
}

/**
 * @param {Locale} locale
 * @param {string} key
 */
export function t(locale, key) {
  const table = MESSAGES[normalizeLocale(locale)] ?? MESSAGES.en;
  return table[key] ?? MESSAGES.en[key] ?? key;
}

/**
 * @param {Document} document
 * @param {Locale} locale
 */
export function applyLocale(document, locale) {
  const normalized = normalizeLocale(locale);
  const root = document.documentElement;
  root.lang = normalized === "zh" ? "zh-CN" : "en";
  root.dataset.locale = normalized;

  for (const node of document.querySelectorAll("[data-i18n]")) {
    const key = node.getAttribute("data-i18n");
    if (!key) continue;
    node.textContent = t(normalized, key);
  }

  for (const btn of document.querySelectorAll("[data-locale]")) {
    const value = btn.getAttribute("data-locale");
    const active = value === normalized;
    btn.setAttribute("aria-pressed", active ? "true" : "false");
    btn.classList.toggle("is-active", active);
  }

  const langGroup = document.querySelector(".bsp-lang");
  if (langGroup) langGroup.setAttribute("aria-label", t(normalized, "langLabel"));
  document.getElementById("bsp-onboarding")?.setAttribute("aria-label", t(normalized, "onboardingLabel"));
}

/**
 * @param {typeof chrome.storage} [storage]
 * @param {Locale} [fallback]
 */
export function createLocaleStore(storage, fallback = DEFAULT_LOCALE) {
  if (!storage) {
    let value = fallback;
    const listeners = new Set();
    return {
      async load() {
        return value;
      },
      /**
       * @param {unknown} next
       */
      async save(next) {
        value = normalizeLocale(next);
        for (const listener of listeners) listener(value);
        return value;
      },
      subscribe(listener) {
        listeners.add(listener);
        return () => listeners.delete(listener);
      },
    };
  }

  return {
    subscribe(listener) {
      const onChanged = (changes, area) => {
        if ((area === "sync" || area === "local") && changes.uiLocale) {
          listener(normalizeLocale(changes.uiLocale.newValue));
        }
      };
      storage.onChanged.addListener(onChanged);
      return () => {
        try { storage.onChanged.removeListener(onChanged); } catch { /* Context may be invalidated. */ }
      };
    },
    async load() {
      try {
        const sync = await storage.sync.get("uiLocale");
        if (sync?.uiLocale) return normalizeLocale(sync.uiLocale);
      } catch {
        // sync unavailable
      }
      try {
        const local = await storage.local.get("uiLocale");
        if (local?.uiLocale) return normalizeLocale(local.uiLocale);
      } catch {
        // local unavailable
      }
      return fallback;
    },
    /**
     * @param {unknown} next
     */
    async save(next) {
      const uiLocale = normalizeLocale(next);
      try {
        await storage.sync.set({ uiLocale });
        return uiLocale;
      } catch {
        await storage.local.set({ uiLocale });
        return uiLocale;
      }
    },
  };
}
