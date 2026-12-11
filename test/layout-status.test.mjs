import assert from "node:assert/strict";
import { test } from "node:test";
import { parseHTML } from "linkedom";
import { readLayoutStatus, registerLayoutStatus } from "../src/layout-status.mjs";

test("布局自检只返回状态，不包含查询词", () => {
  const { document } = parseHTML("<html><body></body></html>");
  document.documentElement.dataset.bspEngine = "google";
  document.documentElement.dataset.bspColumnMode = "double";
  document.documentElement.dataset.bspReady = "1";
  document.documentElement.dataset.bspActive = "1";
  document.documentElement.dataset.bspDiagnostic = "no-results-shell";
  const status = readLayoutStatus(document, "https://www.google.com/search?q=secret&start=10");
  assert.deepEqual(status, {
    supported: true,
    host: "www.google.com",
    engine: "google",
    mode: "double",
    ready: true,
    active: true,
    diagnostic: "no-results-shell",
  });
  assert.equal(JSON.stringify(status).includes("secret"), false);
  assert.equal(readLayoutStatus(document, "https://example.com/?q=secret").supported, false);
});

test("内容脚本只响应布局自检消息并校验发送方", () => {
  const listeners = new Set();
  const runtime = {
    id: "extension-id",
    onMessage: {
      addListener: listener => listeners.add(listener),
      removeListener: listener => listeners.delete(listener),
    },
  };
  const { document } = parseHTML("<html><body></body></html>");
  document.documentElement.dataset.bspReady = "1";
  const stop = registerLayoutStatus({ runtime }, document, "https://www.google.com/search?q=secret");
  const listener = [...listeners][0];
  let response;

  assert.equal(listener({ type: "other" }, { id: "extension-id" }, value => { response = value; }), false);
  assert.equal(response, undefined);
  assert.equal(listener({ type: "bsp-layout-status" }, { id: "other-extension" }, value => { response = value; }), false);
  assert.equal(response, undefined);
  assert.equal(listener({ type: "bsp-layout-status" }, { id: "extension-id" }, value => { response = value; }), false);
  assert.equal(response.supported, true);
  assert.equal(response.host, "www.google.com");
  assert.equal(response.ready, true);

  stop();
  assert.equal(listeners.size, 0);
});
