/**
 * Selectors that describe external search-engine markup.
 *
 * Keep engine-specific DOM knowledge here so layout, watching and pagination
 * code can share the same contract and fixtures can point at one source.
 */
export const ENGINE_SELECTORS = Object.freeze({
  google: Object.freeze({
    resultsRoots: ["#rso", "#search"],
    organicItems: "#bsp-results > .g, #bsp-results > .tF2Cxc, #rso .g, #rso .tF2Cxc, #search .g, #search .tF2Cxc",
  }),
  bing: Object.freeze({
    resultsRoots: ["#b_results", "#b_content", "#web_content_wrapper"],
    organicItems: "#bsp-results > li.b_algo, #b_results > li.b_algo, #b_content li.b_algo, #web_content_wrapper li.b_algo",
  }),
  baidu: Object.freeze({
    resultsRoots: ["#content_left"],
    organicItems: "#content_left > .result.c-container",
  }),
  duckduckgo: Object.freeze({
    resultsRoots: ["#web_content_wrapper"],
    resultsList: "ol.react-results--main",
    organicItem: 'li[data-layout="organic"]',
    titleLink: 'a[data-testid="result-title-a"][href]',
    moreResults: "button#more-results",
    endMessage: ".uj_CxKzm9Q64HapimO_s",
    endText: /no more results|end of results|没有更多|沒有更多|末页/i,
    ignoreEndText: '[data-testid="sidebar"], [data-testid*="related" i], aside, [role="complementary"], nav, header, footer, form, a, button, [role="navigation"], [role="banner"], [role="contentinfo"]',
  }),
});
