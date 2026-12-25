import assert from "node:assert/strict";
import { test } from "node:test";
import { parseHTML } from "linkedom";
import { createAutoPager, fetchHtmlDocument } from "../src/auto-page.mjs";
import { createSearchSession } from "../src/search-session.mjs";
import { MAX_RENDERED_RESULTS } from "../src/result-limits.mjs";

const near = { scrollY: 0, viewportHeight: 800, listBottom: 900 };
const url = "https://www.google.com/search?q=test";
function page(n = 0) {
  return parseHTML(`<html lang="zh-CN"><body><div id="rso"><div class="g"><a href="https://example.com/${n}"><h3>Result</h3></a></div></div>
    <a id="pnnext" href="/search?q=test&start=${(n + 1) * 10}">Next</a></body></html>`).document;
}
function setup(fetchDocument, prefs) {
  const document = page();
  const session = createSearchSession(document, url, { columnMode: "double", autoPage: true });
  return { document, session, pager: createAutoPager({ document, session, url, fetchDocument, prefs, locale: "zh" }) };
}

test("失败提示保留，点击重试不会要求先滚离底部，忙碌时不重复请求", async () => {
  let requests = 0, finish;
  const { document, session, pager } = setup(async () => {
    if (++requests === 1) throw new Error("offline");
    return new Promise(resolve => { finish = resolve; });
  });
  try {
    assert.equal((await pager.check(near)).failed, true);
    assert.match(document.querySelector(".bsp-status-message").textContent, /加载失败/);
    assert.equal(document.getElementById("bsp-status").hidden, false);
    await pager.check(near);
    assert.equal(requests, 1);
    document.querySelector("#bsp-status button").click();
    await pager.retry();
    assert.equal(requests, 2);
    finish(page(1));
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(session.appendedPages, 1);
    assert.match(document.querySelector(".bsp-status-message").textContent, /已追加 1 页/);
    assert.equal(document.querySelector("#bsp-status button").textContent, "返回顶部");
  } finally { pager.dispose(); session.dispose(); }
});

test("追加十页后暂停，点击继续后可加载下一批并再次暂停", async () => {
  let requests = 0;
  const { document, session, pager } = setup(async () => page(++requests));
  try {
    for (let n = 0; n < 10; n++) await pager.check(near);
    assert.equal(session.appendedPages, 10);
    assert.equal(pager.stopped, true);
    assert.match(document.querySelector(".bsp-status-message").textContent, /已暂停自动加载.*10 页/);
    await pager.check(near);
    assert.equal(requests, 10);
    document.querySelector("#bsp-status button").click();
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(session.appendedPages, 11);
    assert.equal(pager.stopped, false);
    for (let n = 11; n < 20; n++) await pager.check(near);
    assert.equal(session.appendedPages, 20);
    assert.equal(pager.stopped, true);
    assert.match(document.querySelector(".bsp-status-message").textContent, /20 页/);
    pager.setEnabled(false);
    assert.equal(document.getElementById("bsp-status").hidden, true);
    pager.setEnabled(true);
    assert.equal(document.getElementById("bsp-status").hidden, false);
  } finally { pager.dispose(); session.dispose(); }
});

test("可配置每批页数、触底距离与自动继续，并能在暂停后更新配置", async () => {
  let requests = 0;
  const { session, pager } = setup(async () => page(++requests), { pagesPerBatch: 2, nearBottomPx: 0 });
  try {
    assert.equal((await pager.check(near)).fetched, false);
    pager.setPrefs({ pagesPerBatch: 2, nearBottomPx: 100 });
    await pager.check(near);
    assert.equal(session.appendedPages, 1);
    await pager.check(near);
    assert.equal(pager.stopped, true);
    assert.equal((await pager.check(near)).fetched, false);
    pager.setPrefs({ pagesPerBatch: 1, nearBottomPx: 100, autoContinue: true });
    assert.equal(pager.stopped, false);
    await pager.check(near);
    await pager.check(near);
    assert.equal(session.appendedPages, 4);
    assert.equal(pager.stopped, false);
    pager.setPrefs({ pagesPerBatch: 1, nearBottomPx: 100, autoContinue: false });
    await pager.check(near);
    assert.equal(pager.stopped, true);
  } finally { pager.dispose(); session.dispose(); }
});

test("没有新结果时显示停止原因且不提供继续按钮", async () => {
  const { document, session, pager } = setup(async () => page());
  try {
    assert.equal((await pager.check(near)).stopped, true);
    assert.match(document.querySelector(".bsp-status-message").textContent, /没有更多新结果/);
    assert.equal(document.querySelector("#bsp-status button"), null);
    assert.equal((await pager.continueLoading()).fetched, false);
  } finally { pager.dispose(); session.dispose(); }
});

test("结果数量达到上限后停止自动翻页，避免无限增长", async () => {
  const { document, session } = setup(async () => page(1));
  const boundedSession = { ...session, items: Array.from({ length: MAX_RENDERED_RESULTS }) };
  const pager = createAutoPager({
    document, session: boundedSession, url, locale: "zh",
    fetchDocument: async () => page(1),
  });
  try {
    const result = await pager.check(near);
    assert.equal(result.stopped, true);
    assert.equal(result.resultLimit, true);
    assert.match(document.querySelector(".bsp-status-message").textContent, /结果数量上限/);
  } finally {
    pager.dispose();
    session.dispose();
  }
});

test("关闭自动翻页后不接入未完成请求，释放后旧按钮不再触发请求", async () => {
  let finish, requests = 0;
  const { document, session, pager } = setup(async () => {
    requests++;
    return new Promise(resolve => { finish = resolve; });
  });
  const loading = pager.check(near);
  pager.setEnabled(false);
  finish(page(1));
  await loading;
  assert.equal(session.appendedPages, 0);
  assert.equal(document.getElementById("bsp-status").hidden, true);
  pager.dispose();
  assert.equal(document.getElementById("bsp-status"), null);
  await pager.retry();
  assert.equal(requests, 1);
  session.dispose();
});

test("必应状态栏位于结果列表外并随会话释放", async () => {
  const document = parseHTML('<html lang="en"><body><ol id="b_results"><li class="b_algo"><h2><a href="https://example.com">Result</a></h2></li><li class="b_pag"><a class="sb_pagN" href="/search?q=test&first=11">Next</a></li></ol></body></html>').document;
  const bingUrl = "https://www.bing.com/search?q=test";
  const session = createSearchSession(document, bingUrl, { columnMode: "double", autoPage: true });
  const pager = createAutoPager({ document, session, url: bingUrl, fetchDocument: async () => { throw new Error("offline"); } });
  await pager.check(near);
  assert.equal(document.querySelector("#b_results #bsp-status"), null);
  assert.equal(document.querySelector("#bsp-status button").textContent, "Retry");
  pager.dispose();
  session.dispose();
  assert.equal(document.getElementById("bsp-status"), null);
});

test("谷歌分页位于表格时，状态区不挤进页码单元格", async () => {
  const document = page();
  document.getElementById("pnnext").remove();
  document.body.insertAdjacentHTML("beforeend", '<table><tr><td><a id="pnnext" href="/search?q=test&start=10">Next</a></td></tr></table>');
  const session = createSearchSession(document, url, { columnMode: "double", autoPage: true });
  const pager = createAutoPager({ document, session, url, fetchDocument: async () => { throw new Error("offline"); } });
  await pager.check(near);
  assert.equal(document.getElementById("bsp-status").parentElement, document.body);
  pager.dispose();
  session.dispose();
});

test("下一页网络错误和验证页面作为失败处理，并保留请求取消能力", async () => {
  const originalFetch = globalThis.fetch;
  const originalParser = globalThis.DOMParser;
  try {
    globalThis.DOMParser = class { parseFromString(html) { return parseHTML(html).document; } };
    globalThis.fetch = async () => ({ ok: false, status: 429 });
    await assert.rejects(fetchHtmlDocument(url), /429/);
    globalThis.fetch = async () => ({ ok: true, text: async () => '<html><body>Verify you are human</body></html>' });
    await assert.rejects(fetchHtmlDocument(url), /未返回搜索结果/);
    globalThis.fetch = async () => ({ ok: true, text: async () => '<ol id="b_results"><li class="b_pag"><a class="sb_pagS">1</a></li></ol>' });
    await assert.rejects(fetchHtmlDocument("https://cn.bing.com/search?q=test&first=9"), /返回了其他分页/);
    const secondPage = '<ol id="b_results"><li class="b_pag"><a class="sb_pagS" href="#">2</a><a class="sb_pagN" href="?q=test&amp;first=19">Next</a></li></ol>';
    globalThis.fetch = async () => ({ ok: true, url: "https://cn.bing.com/search?q=test&first=9", text: async () => secondPage });
    await assert.rejects(fetchHtmlDocument("https://cn.bing.com/search?q=test&first=19"), /返回了其他分页/);
    assert.ok(await fetchHtmlDocument("https://cn.bing.com/search?q=test&first=9"));
    globalThis.fetch = async () => ({ ok: true, text: async () => '<ol id="b_results"></ol>' });
    await assert.rejects(fetchHtmlDocument("https://cn.bing.com/search?q=test&first=9"), /返回了其他分页/);
    globalThis.fetch = async () => ({ ok: true, url: "https://cn.bing.com/search?q=other&first=9", text: async () => '<ol id="b_results"></ol>' });
    await assert.rejects(fetchHtmlDocument("https://cn.bing.com/search?q=test&first=9"), /返回了其他分页/);
    globalThis.fetch = async () => ({ ok: true, url: "https://www.bing.com/search?q=test&first=9", text: async () => '<ol id="b_results"></ol>' });
    await assert.rejects(fetchHtmlDocument("https://cn.bing.com/search?q=test&first=9"), /返回了其他分页/);
    globalThis.fetch = async () => ({ ok: true, url: "https://www.google.com/search?q=chrome&start=0", text: async () => '<div id="rso"></div>' });
    await assert.rejects(fetchHtmlDocument("https://www.google.com/search?q=chrome&start=10"), /其他分页/);
    globalThis.fetch = async () => ({ ok: true, url: "https://www.google.com/search?q=other&start=10", text: async () => '<div id="rso"></div>' });
    await assert.rejects(fetchHtmlDocument("https://www.google.com/search?q=chrome&start=10"), /其他分页/);
    globalThis.fetch = async () => ({ ok: true, url: "https://www.google.com/search?q=chrome&start=10&tbm=isch", text: async () => '<div id="rso"></div>' });
    await assert.rejects(fetchHtmlDocument("https://www.google.com/search?q=chrome&start=10"), /其他分页/);
    globalThis.fetch = async () => ({ ok: true, url: "https://www.google.com/search?q=chrome&start=10&udm=2", text: async () => '<div id="rso"></div>' });
    await assert.rejects(fetchHtmlDocument("https://www.google.com/search?q=chrome&start=10"), /其他分页/);
    globalThis.fetch = async () => ({ ok: true, text: async () => '<div id="rso"></div>' });
    await assert.rejects(fetchHtmlDocument("https://www.google.com/search?q=chrome&start=10"), /其他分页/);
    globalThis.fetch = async () => ({ ok: true, url: "https://www.google.com/search?q=chrome&start=10", text: async () => '<div id="rso"></div>' });
    assert.ok(await fetchHtmlDocument("https://www.google.com/search?q=chrome&start=10"));
    globalThis.fetch = async () => ({ ok: true, url: "https://www.baidu.com/s?wd=chrome&pn=0", text: async () => '<div id="content_left"></div>' });
    await assert.rejects(fetchHtmlDocument("https://www.baidu.com/s?wd=chrome&pn=10"), /其他分页/);
    globalThis.fetch = async () => ({ ok: true, url: "https://baidu.com/s?wd=chrome&pn=10", text: async () => '<div id="content_left"></div>' });
    await assert.rejects(fetchHtmlDocument("https://www.baidu.com/s?wd=chrome&pn=10"), /其他分页/);
    globalThis.fetch = async () => ({ ok: true, url: "https://www.baidu.com/s?wd=chrome&pn=10", text: async () => '<div id="content_left"></div>' });
    assert.ok(await fetchHtmlDocument("https://www.baidu.com/s?wd=chrome&pn=10"));
    const controller = new AbortController();
    controller.abort();
    globalThis.fetch = async (_url, options) => {
      assert.equal(options.credentials, "include");
      options.signal.throwIfAborted();
    };
    await assert.rejects(fetchHtmlDocument(url, controller.signal), { name: "AbortError" });
  } finally {
    globalThis.fetch = originalFetch;
    if (originalParser === undefined) delete globalThis.DOMParser;
    else globalThis.DOMParser = originalParser;
  }
});

test("百度换词后原生分页迟到仍能恢复自动加载", async () => {
  const url = "https://www.baidu.com/s?wd=new";
  const markup = (id, query) => `<div id="content_left"><div class="result c-container"><h3><a href="https://example.org/${id}">${id}</a></h3></div></div>
    <div tpl="app/page"><a class="n" href="?wd=${query}&amp;pn=10">Next</a></div>`;
  const { document } = parseHTML(`<html><body>${markup("old", "old")}</body></html>`);
  const session = createSearchSession(document, url, { columnMode: "double", autoPage: true });
  const pager = createAutoPager({ document, session, url, fetchDocument: async next => {
    assert.equal(next, `${url}&pn=10`);
    return parseHTML(markup("page2", "new")).document;
  } });
  try {
    assert.equal((await pager.check(near)).fetched, false);
    document.querySelector('[tpl="app/page"] a').setAttribute("href", "?wd=new&pn=10");
    assert.equal((await pager.check(near)).fetched, true);
  } finally {
    pager.dispose();
    session.dispose();
  }
});

test("翻页关闭后重新开启也不会接入取消的响应", async () => {
  let finish, signal;
  const { session, pager } = setup((_url, requestSignal) => {
    signal = requestSignal;
    return new Promise(resolve => { finish = resolve; });
  });
  const loading = pager.check(near);
  pager.setEnabled(false);
  pager.setEnabled(true);
  assert.equal(signal.aborted, true);
  finish(page(1));
  assert.equal((await loading).fetched, false);
  assert.equal(session.appendedPages, 0);
  pager.dispose();
  session.dispose();
});
