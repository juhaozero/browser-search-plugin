/**
 * Shared selectors for result recognition, DOM watching, pagination and live
 * verification. Layout-only structure remains in its owning layout modules.
 */
const DUCKDUCKGO_END_CLASS = "uj_CxKzm9Q64HapimO_s";

export const ENGINE_SELECTORS = Object.freeze({
  shared: Object.freeze({
    statusAnchorIds: ["navcnt", "page", "botstuff", "nav"],
    paginationItem: "li.b_pag",
    rightColumnId: "rhs",
  }),
  google: Object.freeze({
    resultsRoots: ["rso", "search"],
    organicItems: "#bsp-results > .g, #bsp-results > .tF2Cxc, #rso .g, #rso .tF2Cxc, #search .g, #search .tF2Cxc",
    liveWait: "#rso h3",
    paginationNext: "pnnext",
    paginationNextHref: "a#pnnext[href]",
    paginationPreviousHref: "a#pnprev[href]",
    resultColumnId: "center_col",
  }),
  bing: Object.freeze({
    resultsRoots: ["b_results", "b_content"],
    organicItems: "#bsp-results > li.b_algo, #b_results > li.b_algo, #b_content li.b_algo",
    liveWait: "#b_results > li.b_algo h2",
    paginationPage: "#b_results > .b_pag",
    paginationContainer: "#b_results .b_pag",
    paginationCurrent: ".sb_pagS, [aria-current='page']",
    paginationPrevious: "a.sb_pagP",
    paginationPreviousHref: "a.sb_pagP[href]",
    paginationNextLink: "a.sb_pagN",
    paginationNextHref: "a.sb_pagN[href]",
    main: "#b_content > main",
    shellId: "b_content",
    columnMain: ":scope > main",
    layoutMarkers: ["b_results", "b_header"],
  }),
  baidu: Object.freeze({
    resultsRoots: ["content_left"],
    organicItems: "#content_left > .result.c-container",
    liveWait: "#content_left > .result.c-container h3 a",
    nativeLayout: true,
    pagination: ":scope > #page, :scope > [tpl=\"app/page\"]",
    pageTemplate: "[tpl=\"app/page\"]",
    watchWrappers: ["wrapper_wrapper", "wrapper"],
    tabs: ["#s_tab_inner, #s_tab .s_tab_inner", "#s_tab"],
    filters: ["[tpl=\"app/search-tool\"]"],
  }),
  duckduckgo: Object.freeze({
    resultsRoots: ["web_content_wrapper"],
    resultsList: "ol.react-results--main",
    organicItem: "li[data-layout=\"organic\"]",
    titleLink: "a[data-testid=\"result-title-a\"][href]",
    liveWait: "[data-testid=\"result-title-a\"], article[data-testid=\"result\"] h2 a",
    moreResults: "button#more-results",
    // DuckDuckGo's end marker has no stable test id; this class is a volatile shortcut guarded by text fallback.
    endMessage: `.${DUCKDUCKGO_END_CLASS}`,
    endMessageClass: DUCKDUCKGO_END_CLASS,
    endText: /no more results|end of results|没有更多|沒有更多|末页/i,
    ignoreEndText: "[data-testid=\"sidebar\"], [data-testid*=\"related\" i], aside, [role=\"complementary\"], nav, header, footer, form, a, button, [role=\"navigation\"], [role=\"banner\"], [role=\"contentinfo\"]",
    nativeLayout: true,
    tabs: ["#react-duckbar nav", "#react-duckbar, .zcm-wrap"],
    filters: [
      "nav:has([data-testid=\"date-filter-trigger\"], [data-testid=\"privacy-reminder\"])",
      ".metabar__in, #react-filters",
    ],
  }),
});
