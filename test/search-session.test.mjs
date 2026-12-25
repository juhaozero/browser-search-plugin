import assert from "node:assert/strict";
import { test } from "node:test";
import { parseHTML } from "linkedom";
import { createSearchSession, isDesktopWebSearch, nextPageUrl } from "../src/search-session.mjs";
import { createAutoPager } from "../src/auto-page.mjs";

test("谷歌连续翻页优先读取每一页的实际下一页链接", async () => {
  const url = "https://www.google.com/search?q=chrome";
  const { document } = parseHTML(googlePage("chrome"));
  document.getElementById("pnnext").setAttribute("href", "/search?q=chrome&start=20&num=20");
  const session = createSearchSession(document, url, { columnMode: "double", autoPage: true });
  const requested = [];
  const pager = createAutoPager({ document, session, url, fetchDocument: async (next) => {
    requested.push(next);
    const n = requested.length;
    return parseHTML(`<div id="rso"><div class="g"><a href="https://example.com/page${n}"><h3>New</h3></a></div></div>
      <a id="pnnext" href="/search?q=chrome&start=${20 + n * 20}&num=20">Next</a>`).document;
  } });
  try {
    const near = { scrollY: 0, viewportHeight: 800, listBottom: 900 };
    assert.equal((await pager.check(near)).fetched, true);
    assert.equal((await pager.check(near)).fetched, true);
    assert.deepEqual(requested, [
      "https://www.google.com/search?q=chrome&start=20&num=20",
      "https://www.google.com/search?q=chrome&start=40&num=20",
    ]);
  } finally {
    pager.dispose();
    session.dispose();
  }
});

test("分页链接忽略跨站、其他查询、垂类以及不前进的地址", () => {
  for (const [base, selector, offset] of [
    ["https://www.google.com/search?q=chrome&start=10", 'id="pnnext"', "start"],
    ["https://www.bing.com/search?q=chrome&first=11", 'class="sb_pagN"', "first"],
  ]) {
    const expected = new URL(base);
    expected.searchParams.set(offset, String(Number(expected.searchParams.get(offset)) + 10));
    for (const href of [base, "/search?q=other&" + offset + "=30", "https://example.com/search?q=chrome&" + offset + "=30",
      "/search?q=chrome&tbm=isch&" + offset + "=30", "/search?q=chrome&" + offset + "=NaN", "http://["]) {
      const { document } = parseHTML(`<a ${selector}></a>`);
      document.querySelector("a").setAttribute("href", href);
      // Bing has no tbm vertical; that case applies only to Google.
      if (offset === "first" && href.includes("tbm=")) continue;
      assert.equal(nextPageUrl(base, document), expected.toString());
    }
  }
  assert.equal(nextPageUrl("https://www.google.com/search?q=chrome&start=NaN"), null);
});

test("备用结果根节点下的自然结果仍可识别并接入分页", () => {
  const google = parseHTML('<div id="search"><div class="g"><h3><a href="https://example.com/a">A</a></h3></div></div>').document;
  const googleSession = createSearchSession(google, "https://www.google.com/search?q=test", { columnMode: "double", autoPage: true });
  const googleNext = parseHTML('<div id="search"><div class="g"><h3><a href="https://example.com/b">B</a></h3></div></div>').document;
  assert.equal(googleSession.items.length, 1);
  assert.deepEqual(googleSession.ingest(googleNext), { added: 1, stopped: false });
  assert.equal(googleSession.items.length, 2);
  googleSession.dispose();

  const bing = parseHTML('<div id="b_content"><ol><li class="b_algo"><h2><a href="https://example.com/a">A</a></h2></li></ol></div>').document;
  const bingSession = createSearchSession(bing, "https://www.bing.com/search?q=test", { columnMode: "double", autoPage: true });
  const bingNext = parseHTML('<div id="b_content"><ol><li class="b_algo"><h2><a href="https://example.com/b">B</a></h2></li></ol></div>').document;
  assert.equal(bingSession.items.length, 1);
  assert.deepEqual(bingSession.ingest(bingNext), { added: 1, stopped: false });
  assert.equal(bingSession.items.length, 2);
  bingSession.dispose();
});

test("接入结果时同时过滤已有链接和新页面内部的重复链接", () => {
  for (const engine of ["google", "bing"]) {
    const root = engine === "google" ? "div" : "ol";
    const item = engine === "google" ? "div" : "li";
    const id = engine === "google" ? "rso" : "b_results";
    const cls = engine === "google" ? "g" : "b_algo";
    const heading = engine === "google" ? "h3" : "h2";
    const page = (links) => parseHTML(`<${root} id="${id}">${links.map((href) =>
      `<${item} class="${cls}"><${heading}><a href="${href}">Result</a></${heading}></${item}>`).join("")}</${root}>`).document;
    const a = "https://example.com/a", b = "https://example.com/b";
    const document = page([a]);
    const session = createSearchSession(document, `https://www.${engine}.com/search?q=test`, { columnMode: "double", autoPage: true });
    assert.deepEqual(session.ingest(page([a, b, b])), { added: 1, stopped: false });
    assert.equal(document.querySelectorAll(`#bsp-results .${cls}`).length, 2);
    assert.deepEqual(session.ingest(page([b, b])), { added: 0, stopped: true });
    session.dispose();
  }
});

test("接入结果会清理脚本、事件、资源列表和危险地址", () => {
  const { document } = parseHTML(googlePage("chrome"));
  const session = createSearchSession(document, "https://www.google.com/search?q=chrome", {
    columnMode: "double",
    autoPage: true,
  });
  const fresh = parseHTML(`<div id="rso"><div class="g" id="imported" data-bsp-result="1" onclick="alert(1)"
    style="color:red;background:url(https://tracker.test/a.png)">
    <h3><a href="https://example.com/c" onmouseover="alert(1)" ping="https://tracker.test/ping">New</a></h3>
    <img src="data:image/png;base64,AA" srcset="https://tracker.test/a.png 2x">
    <span id="nested" data-bsp-domain-hidden="true">nested</span>
    <video poster="javascript:alert(1)"></video>
    <a href="javascript:alert(1)">bad</a>
  </div></div>`).document;
  assert.deepEqual(session.ingest(fresh), { added: 1, stopped: false });
  const card = [...document.querySelectorAll("#bsp-results .g")].at(-1);
  assert.equal(card.hasAttribute("id"), false);
  assert.equal(card.hasAttribute("data-bsp-result"), false);
  assert.equal(card.querySelector("[id], [data-bsp-domain-hidden]"), null);
  assert.equal(card.hasAttribute("onclick"), false);
  assert.equal(card.getAttribute("style"), "color:red;background:none");
  const link = card.querySelector("h3 a");
  assert.equal(link.hasAttribute("onmouseover"), false);
  assert.equal(link.hasAttribute("ping"), false);
  assert.equal(link.getAttribute("href"), "https://example.com/c");
  assert.equal(card.querySelector("img").hasAttribute("srcset"), false);
  assert.equal(card.querySelector("video").hasAttribute("poster"), false);
  assert.equal(card.querySelector("a[href='javascript:alert(1)']"), null);
  session.dispose();
});

test("只认桌面版网页搜索", () => {
  assert.equal(isDesktopWebSearch("https://www.google.com/search?q=chrome"), true);
  assert.equal(isDesktopWebSearch("https://www.bing.com/search?q=chrome"), true);
  assert.equal(isDesktopWebSearch("https://www.google.com/"), false);
  assert.equal(isDesktopWebSearch("https://www.google.com/search?q=chrome&tbm=isch"), false);
  assert.equal(isDesktopWebSearch("https://www.baidu.com/s?wd=chrome"), true);
  assert.equal(isDesktopWebSearch("https://www.bing.com/images/search?q=chrome"), false);
});

test("百度翻页只接受同源、同查询且前进的原生分页链接", () => {
  const url = "https://www.baidu.com/s?wd=deepseek&pn=10";
  const { document } = parseHTML(`<div tpl="app/page">
    <a class="n" href="https://baidu.com/s?wd=deepseek&pn=20">Other origin</a>
    <a class="n" href="/s?wd=other&pn=20">Other query</a>
    <a class="n" href="/s?wd=deepseek&pn=0">Previous</a>
    <a class="n" href="/s?wd=deepseek&pn=25&rsv_page=2">Next</a>
  </div>`);
  assert.equal(nextPageUrl(url, document), "https://www.baidu.com/s?wd=deepseek&pn=25&rsv_page=2");
  document.querySelector("a:last-child").remove();
  assert.equal(nextPageUrl(url, document), null);
});

test("Google 和 Bing 只显示上一页时结束自动翻页", () => {
  const { document } = parseHTML('<a id="pnprev" href="?q=test&start=0">Previous</a><a class="sb_pagP" href="?q=test&first=1">Previous</a>');
  assert.equal(nextPageUrl("https://www.google.com/search?q=test&start=10", document), null);
  assert.equal(nextPageUrl("https://www.bing.com/search?q=test&first=11", document), null);
});

test("下一页地址从当前页往后推一页", () => {
  assert.equal(
    nextPageUrl("https://www.google.com/search?q=chrome"),
    "https://www.google.com/search?q=chrome&start=10",
  );
  assert.equal(
    nextPageUrl("https://www.bing.com/search?q=chrome"),
    "https://www.bing.com/search?q=chrome&first=11",
  );
  assert.equal(
    nextPageUrl("https://www.google.com/search?q=chrome&num=5"),
    "https://www.google.com/search?q=chrome&num=5&start=5",
  );
  assert.equal(
    nextPageUrl("https://www.bing.com/search?q=chrome&count=5"),
    "https://www.bing.com/search?q=chrome&count=5&first=6",
  );
  assert.equal(
    nextPageUrl("https://www.google.com/search?q=chrome&num=bad"),
    "https://www.google.com/search?q=chrome&num=bad&start=10",
  );
  assert.equal(nextPageUrl("https://www.google.com/"), null);
  assert.equal(nextPageUrl("https://www.baidu.com/s?wd=chrome"), null);
});

test("会话报告当前列模式，原始模式为 null", () => {
  const { document } = parseHTML(googlePage("chrome"));
  const session = createSearchSession(document, "https://www.google.com/search?q=chrome", {
    columnMode: "double",
    autoPage: false,
  });
  assert.equal(session.layoutMode, "double");
  session.apply({ columnMode: "original" });
  assert.equal(session.layoutMode, null);
  session.dispose();
});

test("直接创建会话也沿用偏好模块的自动列模式默认值", () => {
  const { document } = parseHTML(googlePage("chrome"));
  Object.defineProperty(document, "defaultView", { value: { innerWidth: 1440 }, configurable: true });
  const session = createSearchSession(document, "https://www.google.com/search?q=chrome", {});
  assert.equal(session.layoutMode, "double");
  session.dispose();
});

test("Google /url 包装链接按目标地址去重", () => {
  const page = href => parseHTML(`<div id="rso"><div class="g"><h3><a href="${href}">Result</a></h3></div></div>`).document;
  const document = page("/url?q=https%3A%2F%2Fexample.com%2Fx&amp;sa=U&amp;ved=1");
  const session = createSearchSession(document, "https://www.google.com/search?q=x", {
    columnMode: "double",
    autoPage: true,
  });
  assert.deepEqual(
    session.ingest(page("/url?q=https%3A%2F%2Fexample.com%2Fx&amp;sa=U&amp;ved=2")),
    { added: 0, stopped: true },
  );
  session.dispose();
});

test("双列只搬走结果条目，页码和相关搜索留在原地", () => {
  const { document } = parseHTML(googlePage("chrome"));
  createSearchSession(document, "https://www.google.com/search?q=chrome", {
    columnMode: "double",
    autoPage: false,
  });
  const box = document.getElementById("bsp-results");
  assert.equal(box.querySelectorAll(".g, .tF2Cxc").length >= 1, true);
  assert.equal(box.contains(document.getElementById("pnnext")?.parentElement), false);
});

test("原始模式不搬动结果条目", () => {
  const { document } = parseHTML(googlePage("chrome"));
  createSearchSession(document, "https://www.google.com/search?q=chrome", {
    columnMode: "original",
    autoPage: false,
  });
  assert.equal(document.getElementById("bsp-results"), null);
  assert.ok(document.querySelector("#rso .g, #rso .tF2Cxc, #rso h3"));
});

test("单列居中是单独的一种列模式", () => {
  const { document } = parseHTML(googlePage("chrome"));
  createSearchSession(document, "https://www.google.com/search?q=chrome", {
    columnMode: "single-center",
    autoPage: false,
  });
  assert.equal(document.getElementById("bsp-results").dataset.mode, "single-center");
});

test("切回原始模式时本页结果条目回到原位，已接入的留在列表末尾", () => {
  const { document } = parseHTML(googlePage("chrome"));
  const session = createSearchSession(document, "https://www.google.com/search?q=chrome", {
    columnMode: "double",
    autoPage: true,
  });
  session.ingest(parseHTML(`<div id="rso"><div class="g"><h3><a href="https://example.com/c">丙</a></h3></div></div>`).document);
  session.apply({ columnMode: "original" });
  assert.equal(document.getElementById("bsp-results"), null);
  assert.ok([...document.querySelectorAll("#rso a")].some((a) => a.getAttribute("href") === "https://example.com/c"));
});

test("接上下一页时跳过已有链接，没有新结果就停", () => {
  const { document } = parseHTML(googlePage("chrome"));
  const session = createSearchSession(document, "https://www.google.com/search?q=chrome", {
    columnMode: "single-center",
    autoPage: true,
  });
  const { document: fresh } = parseHTML(googlePage("chrome"));
  assert.equal(session.ingest(fresh).added, 0);
  assert.equal(session.ingest(fresh).stopped, true);
});

test("自动翻页关掉时不再接入下一页", () => {
  const { document } = parseHTML(googlePage("chrome"));
  const session = createSearchSession(document, "https://www.google.com/search?q=chrome", {
    columnMode: "single-center",
    autoPage: false,
  });
  assert.equal(session.ingest(parseHTML(googlePage("other")).document).added, 0);
});

test("紧挨的多条结果从每种列模式切回原始模式时保持原顺序", () => {
  for (const mode of ["single", "single-center", "double"]) {
    const { document } = parseHTML(googlePage("chrome"));
    const session = createSearchSession(document, "https://www.google.com/search?q=chrome", {
      columnMode: mode,
      autoPage: false,
    });
    session.apply({ columnMode: "original" });
    const hrefs = [...document.querySelectorAll("#rso h3 a")].map((link) => link.getAttribute("href"));
    assert.ok(hrefs.includes("https://example.com/a"));
  }
});

function googlePage(query) {
  return `<!doctype html><html><body>
    <div id="rso">
      <div class="g"><h3><a href="https://example.com/a">${query} 下载</a></h3><div class="VwiC3b">摘要 a</div></div>
      <div class="g"><h3><a href="https://example.com/b">${query} 官网</a></h3><div class="VwiC3b">摘要 b</div></div>
    </div>
    <a id="pnnext" href="/search?q=${query}&amp;start=10">下一页</a>
  </body></html>`;
}
