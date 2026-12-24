import assert from "node:assert/strict";
import { test } from "node:test";
import { parseHTML } from "linkedom";
import { bootSearchPage } from "../src/content-boot.mjs";
import { createContentLifecycle, searchPageKey } from "../src/content-lifecycle.mjs";
import { isDesktopWebSearch } from "../src/search-session.mjs";

function googleDoc() {
  return parseHTML(`<!doctype html><html><body>
    <div id="rso">
      <div class="g"><h3><a href="https://example.com/a">chrome</a></h3></div>
    </div>
  </body></html>`).document;
}

test("同查询切换页码、搜索类型或筛选条件时重建会话，垂类会释放会话", async () => {
  for (const [base, variants, defaultPage] of [
    ["https://www.google.com/search?q=chrome", ["start=10", "udm=14", "tbs=qdr:d", "num=20"], "start=0"],
    ["https://www.bing.com/search?q=chrome", ["first=11", "filters=ex1", "count=20"], "first=1"],
  ]) {
    const boots = [], disposed = [];
    const lifecycle = createContentLifecycle({ isDesktopWebSearch, bootSearchPage: async (_doc, url) => {
      boots.push(url);
      return { dispose: () => disposed.push(url) };
    } });
    const document = googleDoc();
    await lifecycle.start(document, base);
    await lifecycle.start(document, `${base}&${defaultPage}&ei=tracking`, "navigate");
    assert.equal(boots.length, 1);
    for (const variant of variants) {
      await lifecycle.start(document, `${base}&${variant}`, "navigate");
    }
    assert.equal(boots.length, variants.length + 1);
    assert.equal(disposed.length, variants.length);
    if (base.includes("google")) {
      await lifecycle.start(document, `${base}&udm=2`, "navigate");
      assert.equal(lifecycle.getActive(), null);
      assert.equal(disposed.length, variants.length + 1);
    }
    lifecycle.disposeAll();
  }
});

test("boot 后应有 bsp-results 且为单列居中", async () => {
  const document = googleDoc();
  const boot = await bootSearchPage(
    document,
    "https://www.google.com/search?q=chrome",
    { viewportWidth: 1200 },
    { attachScroll: false, watchDom: false },
  );
  assert.ok(boot?.session);
  assert.equal(document.getElementById("bsp-results")?.dataset.mode, "single-center");
  boot.dispose();
});

test("同查询不同追踪参数应视为同一搜索页", () => {
  assert.equal(
    searchPageKey("https://www.google.com/search?q=chrome"),
    searchPageKey("https://www.google.com/search?q=chrome&ei=ABC&start=0"),
  );
  assert.notEqual(
    searchPageKey("https://www.google.com/search?q=chrome"),
    searchPageKey("https://www.google.com/search?q=edge"),
  );
});

test("replaceState 加追踪参数不应 dispose 掉已激活的 boot", async () => {
  const document = googleDoc();
  const lifecycle = createContentLifecycle({
    bootSearchPage,
    isDesktopWebSearch: (url) => url.includes("google.com/search"),
  });
  const url1 = "https://www.google.com/search?q=chrome";
  const url2 = "https://www.google.com/search?q=chrome&ei=xyz";
  const first = await lifecycle.start(document, url1, "boot");
  assert.ok(first);
  const second = await lifecycle.start(document, url2, "navigate");
  assert.equal(second, first);
  assert.ok(document.getElementById("bsp-results"));
  lifecycle.disposeAll();
});

test("并发同查询 boot 风暴后最终仍应保留结果盒", async () => {
  const document = googleDoc();
  const lifecycle = createContentLifecycle({ bootSearchPage, isDesktopWebSearch });
  const base = "https://www.google.com/search?q=test";
  await Promise.all([
    lifecycle.start(document, base, "boot"),
    lifecycle.start(document, `${base}&ei=1`, "navigate"),
    lifecycle.start(document, `${base}&ei=2`, "navigate"),
  ]);
  assert.ok(document.getElementById("bsp-results"));
  lifecycle.disposeAll();
});

test("boot 失败时通知诊断回调，但不阻断后续导航", async () => {
  const errors = [];
  let shouldFail = true;
  const lifecycle = createContentLifecycle({
    isDesktopWebSearch,
    onBootError: error => errors.push(error),
    bootSearchPage: async () => {
      if (shouldFail) throw new Error("fixture boot failure");
      return { dispose() {} };
    },
  });
  const document = googleDoc();
  const url = "https://www.google.com/search?q=chrome";

  assert.equal(await lifecycle.start(document, url), null);
  assert.equal(errors.length, 1);
  assert.equal(errors[0].message, "fixture boot failure");

  shouldFail = false;
  const active = await lifecycle.start(document, `${url}&start=10`, "navigate");
  assert.ok(active);
  lifecycle.disposeAll();
});

test("过期 boot 失败不会报告诊断或覆盖当前会话", async () => {
  const errors = [];
  let releaseOld;
  const oldBoot = new Promise((_, reject) => { releaseOld = reject; });
  const lifecycle = createContentLifecycle({
    isDesktopWebSearch,
    onBootError: error => errors.push(error),
    bootSearchPage: async (_document, url) => url.includes("old")
      ? oldBoot
      : { dispose() {} },
  });
  const document = googleDoc();
  const oldStart = lifecycle.start(document, "https://www.google.com/search?q=old");
  const active = await lifecycle.start(document, "https://www.google.com/search?q=new", "navigate");
  releaseOld(new Error("stale boot failure"));

  assert.ok(active);
  assert.equal(await oldStart, null);
  assert.deepEqual(errors, []);
  assert.equal(lifecycle.getActive(), active);
  lifecycle.disposeAll();
});

test("百度较早的查询晚读到偏好时不会改动已经就绪的布局", async () => {
  const { document } = parseHTML('<html><body><div id="content_left"></div></body></html>');
  const older = "https://www.baidu.com/s?wd=old";
  let finishOld;
  const oldPrefs = new Promise(resolve => { finishOld = resolve; });
  const prefs = { columnMode: "double", autoPage: false };
  const lifecycle = createContentLifecycle({ isDesktopWebSearch,
    bootSearchPage: (doc, url, isCurrent) => bootSearchPage(doc, url, {}, {
      prefsStore: { load: () => url === older ? oldPrefs : Promise.resolve(prefs) },
      isCurrent, attachScroll: false, watchDom: false,
    }),
  });
  try {
    const oldBoot = lifecycle.start(document, older);
    const latest = await lifecycle.start(document, "https://www.baidu.com/s?wd=new", "navigate");
    finishOld({ ...prefs, columnMode: "single" });
    assert.equal(await oldBoot, null);
    assert.equal(lifecycle.getActive(), latest);
    assert.equal(document.documentElement.dataset.bspColumnMode, "double");
  } finally {
    lifecycle.disposeAll();
  }
});
