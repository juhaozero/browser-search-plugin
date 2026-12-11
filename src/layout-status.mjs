import { isDesktopWebSearch } from "./search-session.mjs";

/**
 * 只读当前页的扩展状态，供弹窗自检使用。
 * 不包含查询词、标题或正文，避免反馈时意外带出搜索内容。
 * @param {Document} document
 * @param {string} href
 */
export function readLayoutStatus(document, href) {
  const dataset = document?.documentElement?.dataset ?? {};
  let host = "";
  try {
    host = new URL(href).hostname;
  } catch {
    // Invalid URLs still return the rest of the status.
  }
  return {
    supported: isDesktopWebSearch(href),
    host,
    engine: dataset.bspEngine ?? null,
    mode: dataset.bspColumnMode ?? null,
    ready: dataset.bspReady === "1",
    active: dataset.bspActive === "1",
    diagnostic: dataset.bspDiagnostic ?? null,
  };
}

/**
 * 弹窗发消息读取状态。消息只来自扩展自身，内容脚本仍校验发送方。
 * @param {typeof chrome} api
 * @param {Document} document
 * @param {string | (() => string)} href
 * @returns {() => void} unregister
 */
export function registerLayoutStatus(api, document, href) {
  const runtime = api?.runtime;
  if (!runtime?.onMessage?.addListener) return () => {};
  const getHref = typeof href === "function" ? href : () => href;
  const listener = (message, sender, respond) => {
    if (message?.type !== "bsp-layout-status") return false;
    if (sender?.id && runtime.id && sender.id !== runtime.id) return false;
    respond(readLayoutStatus(document, getHref()));
    return false;
  };
  runtime.onMessage.addListener(listener);
  return () => {
    try {
      runtime.onMessage.removeListener(listener);
    } catch {
      // Extension context invalidated during reload.
    }
  };
}
