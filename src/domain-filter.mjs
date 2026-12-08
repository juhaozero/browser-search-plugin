export function parseDomains(value) {
  const domains = new Set();
  for (const token of value.trim().split(/[\s,，、;；]+/).filter(Boolean)) {
    // Accept hostnames only, never paths, credentials, ports or wildcard patterns.
    if (/[/\\:@?#*]/.test(token)) return null;
    let host;
    try { host = new URL(`https://${token}`).hostname.toLowerCase().replace(/\.$/, ""); }
    catch { return null; }
    if (host.length > 253 || !host.includes(".") || !host.split(".").every(label =>
      /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(label))) return null;
    domains.add(host);
  }
  return [...domains];
}

export function matchesDomain(host, domain) {
  host = host.toLowerCase().replace(/\.$/, "");
  return host === domain || host.endsWith(`.${domain}`);
}

/**
 * 屏蔽列表来自偏好（storage.sync），本文件只负责把它落到当前页面的结果节点上。
 * 这样刷新、换标签页、换设备都会沿用同一份列表，不需要页面级暂存。
 */
export function createDomainFilter(document, session, getDestination) {
  let domains = [];
  const hidden = new Map();
  return { refresh, dispose, get, apply };

  /** 偏好变化时由 refresh 之前的调用方推入（已在 preferences 里校验过） */
  function apply(list) {
    domains = Array.isArray(list) ? list : [];
    refresh();
  }

  function get() {
    return { ok: true, domains: [...domains], count: hidden.size };
  }

  function refresh() {
    const items = new Set(session.items);
    for (const [item, previous] of hidden) {
      if (!items.has(item) || !shouldHide(item)) { restore(item, previous); hidden.delete(item); }
    }
    for (const item of items) {
      if (!shouldHide(item)) continue;
      if (!hidden.has(item)) hidden.set(item, item.getAttribute("data-bsp-domain-hidden"));
      item.setAttribute("data-bsp-domain-hidden", "true");
    }
  }

  function shouldHide(item) {
    const destination = getDestination(item);
    if (!destination) return false;
    return domains.some(domain => matchesDomain(new URL(destination).hostname, domain));
  }

  function restore(item, previous) {
    if (previous === null) item.removeAttribute("data-bsp-domain-hidden");
    else item.setAttribute("data-bsp-domain-hidden", previous);
  }

  function dispose() {
    for (const [item, previous] of hidden) restore(item, previous);
    hidden.clear();
    domains = [];
  }
}
