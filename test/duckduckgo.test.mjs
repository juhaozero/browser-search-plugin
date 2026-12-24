import assert from "node:assert/strict";
import { test } from "node:test";
import { parseHTML } from "linkedom";
import { bootSearchPage } from "../src/boot.mjs";
import { searchPageKey } from "../src/content-lifecycle.mjs";
import { findResultsShell } from "../src/layout-gate.mjs";
import { destinationUrl } from "../src/result-tools.mjs";
import { isDesktopWebSearch, nextPageUrl } from "../src/search-session.mjs";
import { MAX_RENDERED_RESULTS } from "../src/result-limits.mjs";
import { createDuckDuckGoSession } from "../src/duckduckgo.mjs";
import { DUCKDUCKGO_END_MARKER_HTML, DUCKDUCKGO_RESULTS_PAGE_HTML } from "./fixtures/duckduckgo-end.mjs";

const url = "https://duckduckgo.com/?q=example";
const nearBottom = { listBottom: 100, viewportHeight: 100 };
const item = (id, host = "example.com") =>
  `<li id="${id}" data-layout="organic"><article data-testid="result"><h2><a data-testid="result-title-a" href="https://${host}/${id}">${id}</a></h2></article></li>`;

function fixture() {
  return parseHTML(`<!doctype html><html><body>
    <div id="web_content_wrapper"><div id="react-layout"><div><div>
      <section data-testid="mainline">
        <ol class="react-results--main">
          <li id="ad" data-layout="ad"><a data-testid="result-title-a" href="https://example.com/ad">Ad</a></li>
          ${item("first")}
          <li id="module">Native search module</li>
          ${item("second", "other.example")}
        </ol>
        <button id="more-results">More results</button>
      </section>
      <section data-testid="sidebar">Native sidebar</section>
    </div></div></div></div>
  </body></html>`).document;
}

test("DuckDuckGo 只识别根路径的网页查询，筛选变化重建会话", () => {
  assert.equal(isDesktopWebSearch(url), true);
  assert.equal(isDesktopWebSearch(`${url}&ia=web`), true);
  for (const candidate of [
    "https://duckduckgo.com/",
    "https://duckduckgo.com/?q=%20",
    "https://duckduckgo.com/html/?q=example",
    "https://duckduckgo.com/?q=example&ia=images",
    "https://duckduckgo.com/?q=example&iax=videos",
    "https://duckduckgo.com/?q=example&ia=chat",
    "https://duckduckgo.com.example.com/?q=example",
    "http://duckduckgo.com/?q=example",
  ]) assert.equal(isDesktopWebSearch(candidate), false, candidate);
  assert.equal(searchPageKey(`${url}&ia=web&t=browser`), searchPageKey(url));
  assert.notEqual(searchPageKey(`${url}&df=w`), searchPageKey(url));
  assert.notEqual(searchPageKey(`${url}&ia=videos`), searchPageKey(url));
  assert.equal(nextPageUrl(url), null);
  assert.equal(destinationUrl("/l/?uddg=https%3A%2F%2Fexample.org%2F", url, "duckduckgo"), "https://example.org/");
});

test("DuckDuckGo 原地切换布局，保留原生节点并复用本页域名过滤", async () => {
  const document = fixture();
  const list = findResultsShell(document);
  const children = [...list.children];
  const boot = await bootSearchPage(document, url, {}, { prefs: { columnMode: "double", autoPage: false }, attachScroll: false });
  assert.equal(boot.session.engine, "duckduckgo");
  assert.deepEqual(boot.session.items.map(element => element.id), ["first", "second"]);
  assert.equal(document.documentElement.dataset.bspColumnMode, "double");
  for (const mode of ["single", "single-center", "original"]) {
    boot.applyPrefs({ columnMode: mode, autoPage: false });
    assert.equal(document.documentElement.dataset.bspColumnMode, mode === "original" ? undefined : mode);
    assert.deepEqual([...list.children], children);
  }
  boot.applyPrefs({ blockedDomains: ["example.com"] });
  assert.deepEqual(boot.pageDomains.get(), { ok: true, domains: ["example.com"], count: 1 });
  assert.equal(document.getElementById("first").dataset.bspDomainHidden, "true");
  assert.equal(document.getElementById("ad").dataset.bspDomainHidden, undefined);
  boot.dispose();
  assert.equal(document.documentElement.dataset.bspEngine, undefined);
  assert.equal(document.getElementById("first").hasAttribute("data-bsp-domain-hidden"), false);
});

test("DuckDuckGo 原生续载等待新结果，防止重复点击并支持批次暂停", async () => {
  const document = fixture();
  const list = findResultsShell(document);
  const button = document.getElementById("more-results");
  let clicks = 0;
  button.addEventListener("click", () => {
    clicks += 1;
    setTimeout(() => list.insertAdjacentHTML("beforeend", item(`new-${clicks}`)), 10);
  });
  const boot = await bootSearchPage(document, url, {}, {
    prefs: { columnMode: "double", pagesPerBatch: 1 },
    attachScroll: false,
    fetchDocument: () => assert.fail("DuckDuckGo uses its native button"),
  });
  try {
    button.disabled = true;
    assert.equal((await boot.pager.check(nearBottom)).fetched, false);
    button.disabled = false;
    const loading = boot.pager.check(nearBottom);
    assert.equal((await boot.pager.check(nearBottom)).fetched, false);
    assert.equal((await loading).added, 1);
    assert.equal(boot.pager.stopped, true);
    assert.equal(clicks, 1);
    assert.equal(boot.session.appendedPages, 1);
    assert.equal(document.getElementById("new-1").parentElement, list);
    assert.ok(document.getElementById("new-1").hasAttribute("data-bsp-result"));
    await boot.pager.continueLoading();
    assert.equal(clicks, 2);
    assert.equal(boot.session.appendedPages, 2);
    boot.applyPrefs({ columnMode: "double", autoPage: false, pagesPerBatch: 1 });
    assert.equal((await boot.pager.check(nearBottom)).fetched, false);
    assert.equal(clicks, 2);
  } finally {
    boot.dispose();
  }
});

test("DuckDuckGo 离开搜索页时取消等待原生结果", async () => {
  const document = fixture();
  const boot = await bootSearchPage(document, url, {}, { attachScroll: false });
  const loading = boot.pager.check(nearBottom);
  boot.dispose();
  assert.equal((await loading).fetched, false);
  assert.equal(document.getElementById("bsp-status"), null);
  assert.equal(boot.session.appendedPages, 0);
});

test("DuckDuckGo 隐藏追加的重复结果，末页请求期间关闭再打开时保留结束状态", async () => {
  const document = fixture();
  const list = findResultsShell(document);
  const button = document.getElementById("more-results");
  const prefs = { pagesPerBatch: 1, autoPage: true };
  const boot = await bootSearchPage(document, url, {}, { prefs, attachScroll: false });
  try {
    const loading = boot.pager.check(nearBottom);
    boot.applyPrefs({ ...prefs, autoPage: false });
    list.insertAdjacentHTML("beforeend", item("first").replace('id="first"', 'id="duplicate"'));
    await new Promise(resolve => setTimeout(resolve, 150));
    list.insertAdjacentHTML("beforeend", item("last"));
    button.remove();
    assert.equal((await loading).fetched, false);
    const duplicate = document.getElementById("duplicate");
    assert.ok(duplicate.hasAttribute("data-bsp-duplicate-result"));
    assert.deepEqual(boot.session.items.map(element => element.id), ["first", "second", "last"]);
    boot.applyPrefs(prefs);
    assert.equal(boot.pager.stopped, true);
    assert.match(document.getElementById("bsp-status").textContent, /No more|没有更多/);
    assert.equal(document.querySelectorAll("#bsp-status button").length, 1);
    boot.dispose();
    assert.equal(duplicate.hasAttribute("data-bsp-duplicate-result"), false);
  } finally {
    boot.dispose();
  }
});

test("DuckDuckGo 一批全是重复结果时，原生按钮仍可加载下一批", async () => {
  const document = fixture();
  const list = findResultsShell(document);
  const button = document.getElementById("more-results");
  const boot = await bootSearchPage(document, url, {}, { prefs: { pagesPerBatch: 2 }, attachScroll: false });
  button.addEventListener("click", () => { button.disabled = true; }, { once: true });
  try {
    const loading = boot.pager.check(nearBottom);
    list.insertAdjacentHTML("beforeend", item("first").replace('id="first"', 'id="duplicate"'));
    button.disabled = false;
    assert.deepEqual(await loading, { added: 0, fetched: false, stopped: false });
    button.addEventListener("click", () => list.insertAdjacentHTML("beforeend", item("new")), { once: true });
    assert.equal((await boot.pager.check(nearBottom)).added, 1);
    assert.equal(boot.session.appendedPages, 2);
  } finally {
    boot.dispose();
  }
});

test("DuckDuckGo 原生按钮重新挂载后可以从暂时的末页恢复", async () => {
  const document = fixture();
  const list = findResultsShell(document);
  const button = document.getElementById("more-results");
  const boot = await bootSearchPage(document, url, {}, { prefs: { pagesPerBatch: 1 }, attachScroll: false });
  button.addEventListener("click", () => {
    button.remove();
    list.insertAdjacentHTML("beforeend", item("page2"));
  }, { once: true });
  try {
    assert.equal((await boot.pager.check(nearBottom)).stopped, true);
    assert.match(document.getElementById("bsp-status").textContent, /No more|没有更多/);
    list.after(button);
    button.addEventListener("click", () => list.insertAdjacentHTML("beforeend", item("page3")), { once: true });
    await boot.pager.check(nearBottom);
    assert.match(document.getElementById("bsp-status").textContent, /paused|暂停/);
    assert.equal((await boot.pager.continueLoading()).added, 1);
  } finally {
    boot.dispose();
  }
});

test("DuckDuckGo 提交的完整末页夹具能识别易变结束标记", () => {
  const document = parseHTML(DUCKDUCKGO_RESULTS_PAGE_HTML).document;
  const session = createDuckDuckGoSession(document, {});
  try {
    assert.equal(session.isAtEnd(), true);
    assert.equal(session.items.length, 1);
  } finally {
    session.dispose();
  }
});

test("DuckDuckGo 不稳定的末页标记会停止自动翻页", async () => {
  const document = fixture();
  document.getElementById("more-results").remove();
  document.querySelector(".react-results--main").insertAdjacentHTML(
    "afterend",
    DUCKDUCKGO_END_MARKER_HTML,
  );
  const boot = await bootSearchPage(document, url, {}, { attachScroll: false });
  try {
    const result = await boot.pager.check(nearBottom);
    assert.equal(result.stopped, true);
    assert.match(document.querySelector(".bsp-status-message").textContent, /No more|没有更多/);
  } finally {
    boot.dispose();
  }
});

test("DuckDuckGo 末页文本标记变化后仍能识别结束状态", async () => {
  const document = fixture();
  document.getElementById("more-results").remove();
  document.querySelector(".react-results--main").insertAdjacentHTML(
    "afterend",
    '<div class="changed-class">No more results</div>',
  );
  const boot = await bootSearchPage(document, url, {}, { attachScroll: false });
  try {
    const result = await boot.pager.check(nearBottom);
    assert.equal(result.stopped, true);
    assert.match(document.querySelector(".bsp-status-message").textContent, /No more|没有更多/);
  } finally {
    boot.dispose();
  }
});

test("DuckDuckGo 初始超过上限时会立即隐藏溢出结果并报告上限", async () => {
  const document = fixture();
  const list = findResultsShell(document);
  list.insertAdjacentHTML("beforeend",
    Array.from({ length: 1003 }, (_, index) => item(`initial-${index}`)).join(""));
  const boot = await bootSearchPage(document, url, {}, {
    prefs: { columnMode: "double", autoPage: true },
    attachScroll: false,
  });
  try {
    assert.equal(boot.session.items.length, MAX_RENDERED_RESULTS);
    assert.equal(document.querySelectorAll("[data-bsp-duplicate-result]").length, 5);
    const result = await boot.pager.check(nearBottom);
    assert.equal(result.resultLimit, true);
    assert.equal(result.stopped, true);
    assert.match(document.querySelector(".bsp-status-message").textContent, /上限|limit/i);
  } finally {
    boot.dispose();
  }
});

test("DuckDuckGo 嵌套包装层中的末页标记仍能识别", async () => {
  const document = fixture();
  const boot = await bootSearchPage(document, url, {}, { attachScroll: false });
  try {
    const list = findResultsShell(document);
    document.getElementById("more-results").remove();
    const inner = list.parentElement;
    const outer = document.createElement("div");
    inner.replaceWith(outer);
    outer.appendChild(inner);
    const marker = document.createElement("div");
    marker.textContent = "No more results";
    outer.appendChild(marker);
    assert.equal(boot.session.isAtEnd(), true);
  } finally {
    boot.dispose();
  }
});

test("DuckDuckGo 结果正文中的末页短语不会被当成页面结束", async () => {
  const document = fixture();
  document.getElementById("more-results").remove();
  document.querySelector(".react-results--main li[data-layout='organic']").insertAdjacentHTML(
    "beforeend",
    "<p>No more results for this topic</p>",
  );
  const boot = await bootSearchPage(document, url, {}, { attachScroll: false });
  try {
    assert.equal(boot.session.isAtEnd(), false);
  } finally {
    boot.dispose();
  }
});

test("DuckDuckGo 脚本或隐藏兄弟节点中的末页短语不会被当成页面结束", async () => {
  const document = fixture();
  document.getElementById("more-results").remove();
  document.getElementById("web_content_wrapper").insertAdjacentHTML(
    "beforeend",
    '<script type="application/json">{"empty":"No more results"}</script>'
    + '<div hidden>No more results</div>',
  );
  const boot = await bootSearchPage(document, url, {}, { attachScroll: false });
  try {
    assert.equal(boot.session.isAtEnd(), false);
  } finally {
    boot.dispose();
  }
});

test("DuckDuckGo 侧栏中的末页短语或标记不会被当成页面结束", async () => {
  const document = fixture();
  document.getElementById("more-results").remove();
  const sidebar = document.querySelector('[data-testid="sidebar"]');
  sidebar.innerHTML = DUCKDUCKGO_END_MARKER_HTML;
  const boot = await bootSearchPage(document, url, {}, { attachScroll: false });
  try {
    assert.equal(boot.session.isAtEnd(), false);
  } finally {
    boot.dispose();
  }
});

test("DuckDuckGo 相关搜索或导航中的末页短语不会被当成页面结束", async () => {
  const document = fixture();
  document.getElementById("more-results").remove();
  document.getElementById("web_content_wrapper").insertAdjacentHTML(
    "beforeend",
    '<nav><span>No more results</span></nav>'
    + '<section data-testid="related-searches"><div>No more results</div></section>',
  );
  const boot = await bootSearchPage(document, url, {}, { attachScroll: false });
  try {
    assert.equal(boot.session.isAtEnd(), false);
  } finally {
    boot.dispose();
  }
});

test("DuckDuckGo 列表中非自然结果位置的末页标记仍能识别", async () => {
  const document = fixture();
  document.getElementById("more-results").remove();
  document.querySelector(".react-results--main").insertAdjacentHTML(
    "beforeend",
    '<li class="end-marker"><div>No more results</div></li>',
  );
  const boot = await bootSearchPage(document, url, {}, { attachScroll: false });
  try {
    assert.equal(boot.session.isAtEnd(), true);
  } finally {
    boot.dispose();
  }
});

test("DuckDuckGo 关闭自动翻页或切回原始模式时恢复溢出结果", async () => {
  const document = fixture();
  const list = findResultsShell(document);
  list.insertAdjacentHTML("beforeend",
    Array.from({ length: 1003 }, (_, index) => item(`initial-${index}`)).join(""));
  const boot = await bootSearchPage(document, url, {}, {
    prefs: { columnMode: "double", autoPage: true },
    attachScroll: false,
  });
  try {
    assert.equal(document.querySelectorAll("[data-bsp-duplicate-result]").length, 5);
    boot.applyPrefs({ columnMode: "double", autoPage: false });
    assert.equal(document.querySelectorAll("[data-bsp-duplicate-result]").length, 0);
    assert.equal(boot.session.items.length, 1005);
    boot.applyPrefs({ columnMode: "double", autoPage: true });
    assert.equal(document.querySelectorAll("[data-bsp-duplicate-result]").length, 5);
    boot.applyPrefs({ columnMode: "original", autoPage: true });
    assert.equal(document.querySelectorAll("[data-bsp-duplicate-result]").length, 0);
    boot.applyPrefs({ columnMode: "double", autoPage: true });
    assert.equal(document.querySelectorAll("[data-bsp-duplicate-result]").length, 5);
  } finally {
    boot.dispose();
  }
  assert.equal(document.querySelectorAll("[data-bsp-duplicate-result]").length, 0);
});

test("DuckDuckGo 重排后会被移出溢出集合的节点恢复显示", async () => {
  const document = fixture();
  const list = findResultsShell(document);
  list.insertAdjacentHTML("beforeend",
    Array.from({ length: 1003 }, (_, index) => item(`initial-${index}`)).join(""));
  const boot = await bootSearchPage(document, url, {}, {
    prefs: { columnMode: "double", autoPage: true },
    attachScroll: false,
  });
  try {
    const overflow = document.querySelector("[data-bsp-duplicate-result]");
    const first = list.querySelector("li[data-layout='organic']");
    list.insertBefore(overflow, first);
    boot.session.refresh();
    assert.equal(overflow.hasAttribute("data-bsp-duplicate-result"), false);
    assert.equal(document.querySelectorAll("[data-bsp-duplicate-result]").length, 5);
  } finally {
    boot.dispose();
  }
});

test("DuckDuckGo 刷新时仍会恢复溢出节点的隐藏标记", async () => {
  const document = fixture();
  const list = findResultsShell(document);
  list.insertAdjacentHTML("beforeend",
    Array.from({ length: 1003 }, (_, index) => item(`initial-${index}`)).join(""));
  const boot = await bootSearchPage(document, url, {}, {
    prefs: { columnMode: "double", autoPage: true },
    attachScroll: false,
  });
  try {
    const overflow = document.querySelector("[data-bsp-duplicate-result]");
    overflow.removeAttribute("data-bsp-duplicate-result");
    boot.session.refresh();
    assert.equal(overflow.hasAttribute("data-bsp-duplicate-result"), true);
    assert.equal(document.querySelectorAll("[data-bsp-duplicate-result]").length, 5);
  } finally {
    boot.dispose();
  }
});

test("DuckDuckGo 隐藏或禁用的更多结果按钮不会阻断末页判断", async () => {
  const document = fixture();
  const button = document.getElementById("more-results");
  button.disabled = true;
  document.body.insertAdjacentHTML("beforeend", '<div class="end-marker">No more results</div>');
  const list = findResultsShell(document);
  list.insertAdjacentHTML("afterend", DUCKDUCKGO_END_MARKER_HTML);
  const boot = await bootSearchPage(document, url, {}, { attachScroll: false });
  try {
    const result = await boot.pager.check(nearBottom);
    assert.equal(result.stopped, true);
    assert.match(document.querySelector(".bsp-status-message").textContent, /No more|没有更多/);
  } finally {
    boot.dispose();
  }
});

test("DuckDuckGo 原生批量结果不会超过渲染数量上限", async () => {
  const document = fixture();
  const list = findResultsShell(document);
  const button = document.getElementById("more-results");
  const seeds = Array.from({ length: 993 }, (_, index) => item(`seed-${index}`)).join("");
  list.insertAdjacentHTML("beforeend", seeds);
  button.addEventListener("click", () => {
    setTimeout(() => list.insertAdjacentHTML("beforeend",
      Array.from({ length: 10 }, (_, index) => item(`overflow-${index}`)).join("")), 10);
  });
  const boot = await bootSearchPage(document, url, {}, {
    prefs: { columnMode: "double", autoPage: true },
    attachScroll: false,
  });
  try {
    const result = await boot.pager.check(nearBottom);
    assert.equal(result.resultLimit, true);
    assert.equal(result.stopped, true);
    assert.equal(boot.session.items.length, MAX_RENDERED_RESULTS);
    assert.equal(document.querySelectorAll("[data-bsp-duplicate-result]").length, 5);
    assert.match(document.querySelector(".bsp-status-message").textContent, /上限|limit/i);
  } finally {
    boot.dispose();
  }
  assert.equal(document.querySelectorAll("[data-bsp-duplicate-result]").length, 0);
});
