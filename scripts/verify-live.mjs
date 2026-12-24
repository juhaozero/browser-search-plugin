import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import puppeteer from "puppeteer-core";
import esbuild from "esbuild";
import { resolve } from "node:path";
import { ENGINE_SELECTORS } from "../src/engine-selectors.mjs";

const executablePath = process.env.CHROME_PATH ?? [
  "C:/Program Files/Google/Chrome/Application/chrome.exe",
  "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
  "/usr/bin/google-chrome", "/usr/bin/chromium",
].find(existsSync);
if (!executablePath || !existsSync(executablePath)) {
  throw new Error("Chrome/Chromium executable not found; set CHROME_PATH to a valid browser binary.");
}
const LIVE_PROFILES = {
  google: {
    url: "https://www.google.com/search?q=chromium+documentation",
    wait: ENGINE_SELECTORS.google.liveWait,
    organic: ENGINE_SELECTORS.google.organicItems,
    pagination: "fetch",
  },
  bing: {
    url: "https://www.bing.com/search?q=chromium+documentation&rdr=1",
    wait: ENGINE_SELECTORS.bing.liveWait,
    organic: ENGINE_SELECTORS.bing.organicItems,
    pagination: "fetch",
  },
  duckduckgo: {
    url: "https://duckduckgo.com/?q=chromium+documentation&ia=web",
    wait: ENGINE_SELECTORS.duckduckgo.liveWait,
    organic: `${ENGINE_SELECTORS.duckduckgo.resultsList} > ${ENGINE_SELECTORS.duckduckgo.organicItem}`,
    pagination: "native",
  },
  baidu: {
    url: "https://www.baidu.com/s?wd=chromium+documentation",
    wait: ENGINE_SELECTORS.baidu.liveWait,
    organic: ENGINE_SELECTORS.baidu.organicItems,
    pagination: "fetch",
  },
};
const bundle = await esbuild.build({ stdin: {
  contents: 'export { bootSearchPage } from "./src/content-boot.mjs"; export { fetchHtmlDocument } from "./src/auto-page.mjs"; export { ENGINE_SELECTORS } from "./src/engine-selectors.mjs";',
  resolveDir: process.cwd(),
}, bundle: true, write: false, format: "iife", globalName: "SearchLayoutLive" });
const css = await readFile("extension/content.css", "utf8");
await mkdir(".scratch/live", { recursive: true });
const browser = await puppeteer.launch({ executablePath, headless: true, timeout: 20000, pipe: true, enableExtensions: true,
  args: process.env.BROWSER_NO_SANDBOX === "1" ? ["--no-sandbox", "--disable-gpu"] : [],
});
const report = [];
try {
  for (const engine of (process.env.LIVE_PACKAGED_ONLY ? [] : process.env.LIVE_ENGINE ? [process.env.LIVE_ENGINE] : ["google", "bing", "duckduckgo", "baidu"])) {
    const profile = LIVE_PROFILES[engine];
    if (!profile) throw new Error(`Unknown live engine: ${engine}`);
    const errors = [];
    const entry = { engine, checks: [] };
    entry.navigations = [];
    let context = null;
    let page = null;
    try {
      context = await browser.createBrowserContext();
      page = await context.newPage();
      page.on("pageerror", error => errors.push(error.message));
      page.on("framenavigated", frame => { if (frame === page.mainFrame()) entry.navigations.push(frame.url()); });
      await page.setViewport({ width: 1440, height: 1000 });
      await page.goto(profile.url, { waitUntil: "domcontentloaded", timeout: 30000 });
      // Bing 首次访问可能整页跳转到区域站点；等站点导航稳定后再注入待测代码。
      await page.waitForNetworkIdle({ idleTime: 1000, timeout: 8000 }).catch(() => {});
      entry.url = page.url();
      const verification = await page.$('[data-testid="anomaly-modal"], #anomaly-modal, [id*="captcha" i]');
      if (verification) {
        entry.status = "skipped";
        entry.note = "The search engine presented a verification page; live DOM and pagination checks were skipped.";
        entry.checks.push("verification-page-detected");
        continue;
      }
      try {
        await page.waitForSelector(profile.wait, { timeout: 12000 });
      } catch (error) {
        const lateVerification = await page.$('[data-testid="anomaly-modal"], #anomaly-modal, [id*="captcha" i]');
        if (!lateVerification) throw error;
        entry.status = "skipped";
        entry.note = "The search engine presented a late verification page; live DOM and pagination checks were skipped.";
        entry.checks.push("verification-page-detected");
        continue;
      }
      await page.addStyleTag({ content: css });
      await page.addScriptTag({ content: bundle.outputFiles[0].text });
      const initial = await page.evaluate(async ({ organic, wait }) => {
        window.liveBoot = await SearchLayoutLive.bootSearchPage(document, location.href, {}, {
          prefs: { columnMode: "single-center", autoPage: false }, attachScroll: false,
          fetchDocument: async (url, signal) => {
            (window.liveRequests ??= []).push(url);
            if (window.failNextPage) { window.failNextPage = false; throw new Error("Simulated offline"); }
            const doc = await SearchLayoutLive.fetchHtmlDocument(url, signal);
            window.liveFetchedSummary = { title: doc.title,
              organic: doc.querySelectorAll(organic).length,
              headings: [...doc.querySelectorAll(wait)].slice(0, 3).map(el => el.textContent),
              text: doc.querySelector("#b_results, #rso, #search, #content_left")?.textContent.slice(0, 600),
            };
            return doc;
          },
        });
        return {
          results: liveBoot.session.items.length,
          native: liveBoot.session.layoutMode !== null,
        };
      });
      assert.ok(initial.results > 0, "Live results must be recognized");
      entry.initialResults = initial.results;
      for (const mode of ["double", "single", "original", "single-center"]) {
        const result = await page.evaluate(mode => {
          liveBoot.applyPrefs({ columnMode: mode, autoPage: false });
          const box = document.querySelector("#bsp-results");
          const rootMode = document.documentElement.dataset.bspColumnMode;
          const native = Boolean(SearchLayoutLive.ENGINE_SELECTORS[liveBoot.session.engine]?.nativeLayout);
          return {
            mode: box?.dataset.mode ?? (native ? (rootMode ?? "original") : (liveBoot.session.layoutMode ?? "original")),
            overflow: document.documentElement.scrollWidth > innerWidth + 2,
          };
        }, mode);
        assert.equal(result.mode, mode);
        assert.equal(result.overflow, false, `Horizontal overflow in ${mode}`);
        entry.checks.push(`layout:${mode}`);
      }
      if (profile.pagination === "fetch") await page.evaluate(async () => {
        liveBoot.applyPrefs({ columnMode: "single-center", autoPage: true });
        window.failNextPage = true;
        await liveBoot.pager.check({ scrollY: 0, viewportHeight: 1000, listBottom: 1000 });
      });
      if (profile.pagination === "fetch") {
        assert.equal(await page.locator("#bsp-status button").filter(button => /Retry|重试/.test(button.textContent)).wait().then(() => true), true);
        await page.locator("#bsp-status button").filter(button => /Retry|重试/.test(button.textContent)).click();
        await page.waitForFunction(() => window.liveBoot && (liveBoot.session.appendedPages >= 1
          || liveBoot.pager.stopped || /加载失败|Could not load/.test(document.querySelector(".bsp-status-message")?.textContent ?? "")), { timeout: 20000 });
        const recovered = await page.evaluate(() => ({
          appended: liveBoot.session.appendedPages,
          results: liveBoot.session.items.length,
          status: document.querySelector(".bsp-status-message")?.textContent,
          requests: window.liveRequests, fetched: window.liveFetchedSummary,
        }));
        assert.ok(recovered.fetched, "Live pagination must fetch and parse a real search page");
        assert.equal(/加载失败|Could not load/.test(recovered.status), false);
        assert.equal(recovered.requests.length, 2, "One simulated failure followed by one real request");
        entry.pagination = recovered;
        if (recovered.appended === 0) {
          assert.equal(recovered.results, initial.results, "Repeated results must not be appended");
          entry.note = "The real next-page endpoint returned existing results; duplicate suppression was verified.";
          entry.checks.push("duplicate-suppression", "no-new-results-message");
        } else {
          assert.ok(recovered.results > initial.results);
          entry.checks.push("real-next-page-append");
        }
        entry.checks.push("real-next-page-request", "page-count", "failure-message", "retry-button");
      }
      if (profile.pagination === "native") {
        const nativeBefore = await page.evaluate(() => ({
          count: liveBoot.session.appendedPages,
          results: liveBoot.session.items.length,
          available: Boolean(liveBoot.session.nextControl?.()),
          ended: Boolean(liveBoot.session.isAtEnd?.()),
        }));
        if (nativeBefore.available) await page.evaluate(() => {
          const button = liveBoot.session.nextControl();
          button?.addEventListener("click", () => { window.liveNativeClicked = true; }, { once: true });
          liveBoot.applyPrefs({ columnMode: "single-center", autoPage: true });
          void liveBoot.pager.check({ scrollY: 0, viewportHeight: 1000, listBottom: 1000 });
        });
        if (nativeBefore.available) {
          await page.waitForFunction(count => window.liveNativeClicked
            && (liveBoot.session.appendedPages > count || liveBoot.pager.stopped), { timeout: 20000 }, nativeBefore.count);
          const nativeAfter = await page.evaluate(() => ({
            appended: liveBoot.session.appendedPages,
            results: liveBoot.session.items.length,
            stopped: liveBoot.pager.stopped,
            available: Boolean(liveBoot.session.nextControl?.()),
          }));
          const completed = nativeAfter.appended > nativeBefore.count;
          const addedResults = nativeAfter.results > nativeBefore.results;
          const terminal = nativeAfter.stopped && !nativeAfter.available;
          assert.ok(addedResults || terminal || completed,
            "DuckDuckGo native pagination must append results, complete a duplicate batch, or reach a terminal state");
          entry.pagination = nativeAfter;
          entry.checks.push("native-pagination-clicked", addedResults
            ? "native-results-appended" : terminal ? "native-terminal-state" : "native-duplicate-batch");
          entry.note = "DuckDuckGo native pagination was clicked and its result state was observed.";
        } else {
          assert.equal(nativeBefore.ended, true, "DuckDuckGo must expose an actual terminal state when no More Results control is available");
          entry.checks.push("native-pagination-terminal");
          entry.note = "DuckDuckGo had no native More Results control; its terminal state was verified.";
        }
      }
      if (!profile.pagination) entry.checks.push("layout-only-live-check");
      await page.evaluate(() => document.querySelector("#bsp-status")?.scrollIntoView());
      await page.screenshot({ path: `.scratch/live/${engine}.png` });
      await page.evaluate(() => liveBoot.dispose());
      assert.equal(await page.$("#bsp-status"), null);
      assert.deepEqual(errors, []);
      entry.checks.push("dispose", "no-page-errors");
      entry.status = "passed";
      entry.passed = true;
    } catch (error) {
      entry.status = "failed";
      entry.passed = false;
      entry.error = error.message;
      entry.url = page?.url?.() ?? "";
      entry.title = page ? await page.title().catch(() => "") : "";
      entry.state = page ? await page.evaluate(() => ({ status: document.querySelector("#bsp-status")?.textContent,
        appended: window.liveBoot?.session.appendedPages, requests: window.liveRequests, fetched: window.liveFetchedSummary,
      })).catch(() => null) : null;
      entry.pageErrors = errors;
      if (page) {
        await page.evaluate(() => document.querySelector("#bsp-status")?.scrollIntoView()).catch(() => {});
        await page.screenshot({ path: `.scratch/live/${engine}-failure.png` }).catch(() => {});
      }
    } finally {
      report.push(entry);
      await writeFile(`.scratch/live/${engine}-report.json`, JSON.stringify(entry, null, 2));
      console.log(JSON.stringify(entry));
      if (page) await page.evaluate(() => window.liveBoot?.dispose?.()).catch(() => {});
      if (page) await page.close().catch(() => {});
      if (context) await context.close().catch(() => {});
    }
  }
  // 在独立浏览器中加载实际构建产物，额外检查 isolated content script 与 storage 联动。
  const packaged = { engine: "bing", method: "installed-extension", checks: [] };
  let packagedBrowser = null;
  let installedPage = null;
  let popup = null;
  try {
    packagedBrowser = await puppeteer.launch({
      executablePath, headless: true, timeout: 20000, pipe: true, enableExtensions: true,
      args: process.env.BROWSER_NO_SANDBOX === "1" ? ["--no-sandbox", "--disable-gpu"] : [],
    });
    installedPage = await packagedBrowser.newPage();
    const extensionId = await packagedBrowser.installExtension(resolve("extension"));
    popup = await packagedBrowser.newPage();
    await popup.goto(`chrome-extension://${extensionId}/popup.html`);
    await popup.evaluate(() => chrome.storage.sync.set({ prefs: { columnMode: "single-center", autoPage: false } }));
    await installedPage.setViewport({ width: 1440, height: 1000 });
    await installedPage.goto("https://www.bing.com/search?q=chromium+documentation&rdr=1", { waitUntil: "domcontentloaded", timeout: 30000 });
    await installedPage.waitForSelector('#bsp-results[data-mode="single-center"]', { timeout: 15000 });
    assert.ok(await installedPage.$$eval("#bsp-results > li.b_algo", items => items.length) > 0);
    packaged.checks.push("content-script", "default-layout");
    let failRequest = true;
    await installedPage.setRequestInterception(true);
    installedPage.on("request", request => {
      const target = new URL(request.url());
      if (failRequest && target.hostname.endsWith("bing.com") && target.pathname === "/search" && target.searchParams.has("first")) {
        packaged.blockedRequests = (packaged.blockedRequests ?? 0) + 1;
        void request.abort("failed");
      } else void request.continue();
    });
    await popup.evaluate(() => chrome.storage.sync.set({ prefs: { columnMode: "double", autoPage: true } }));
    await installedPage.bringToFront();
    await installedPage.waitForSelector('#bsp-results[data-mode="double"]');
    packaged.checks.push("storage-live-layout");
    await installedPage.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    await installedPage.waitForFunction(() => /重试|Retry/.test(document.querySelector("#bsp-status")?.textContent ?? ""), { polling: 100, timeout: 20000 });
    packaged.checks.push("scroll-triggered-failure");
    await installedPage.evaluate(() => { document.documentElement.lang = "en"; });
    const uiLanguage = await popup.evaluate(() => chrome.i18n.getUILanguage());
    const expectedRetry = /^zh(?:[-_](?:hant|cht|tw|hk|mo)(?:-|$))/i.test(uiLanguage) ? "重試"
      : /^zh(?:-|$)/i.test(uiLanguage) ? "重试" : "Retry";
    await installedPage.waitForFunction(label => document.querySelector("#bsp-status button")?.textContent === label, { polling: 100 }, expectedRetry);
    assert.equal(await installedPage.evaluate(() => document.documentElement.lang), "en");
    packaged.checks.push("locale-status");
    failRequest = false;
    await installedPage.locator("#bsp-status button").filter(button => /Retry|重试/.test(button.textContent)).click();
    await installedPage.waitForFunction(() => /没有更多新结果|No more new results|已追加 [1-9]|Pages added: [1-9]/.test(document.querySelector("#bsp-status")?.textContent ?? ""), { polling: 100, timeout: 20000 });
    packaged.checks.push("retry-button-real-request");
    packaged.statusText = await installedPage.$eval("#bsp-status", el => el.textContent);
    await installedPage.screenshot({ path: ".scratch/live/bing-installed.png" });
    await popup.close();
    packaged.status = "passed";
    packaged.passed = true;
  } catch (error) {
    packaged.status = "failed";
    packaged.passed = false;
    packaged.error = error.message;
    packaged.state = await installedPage?.evaluate(() => ({ url: location.href,
      status: document.querySelector("#bsp-status")?.textContent,
      scrollY, height: document.documentElement.scrollHeight, viewport: innerHeight,
    })).catch(() => null);
  } finally {
    console.log(JSON.stringify(packaged));
    await writeFile(".scratch/live/extension-report.json", JSON.stringify(packaged, null, 2));
    report.push(packaged);
    if (popup) await popup.close().catch(() => {});
    if (installedPage) await installedPage.close().catch(() => {});
    if (packagedBrowser) await packagedBrowser.close().catch(() => {});
  }
} finally {
  await browser.close();
  await writeFile(".scratch/live/report.json", JSON.stringify(report, null, 2));
}
const summary = {
  total: report.length,
  passed: report.filter(entry => entry.status === "passed").length,
  skipped: report.filter(entry => entry.status === "skipped").length,
  failed: report.filter(entry => entry.status === "failed").length,
  skippedEngines: report.filter(entry => entry.status === "skipped").map(entry => entry.engine),
};
console.log(JSON.stringify({ summary }));
if (report.some(entry => entry.status !== "skipped" && entry.status !== "passed")) process.exitCode = 1;
