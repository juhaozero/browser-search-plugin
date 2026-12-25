import { applyLocale, createLocaleStore, DEFAULT_LOCALE, detectLocale, normalizeLocale, t } from "./i18n.mjs";
import { DEFAULT_PREFS, PREF_PRESETS, applyPreset, createChromePrefsStore, normalizePrefs } from "./preferences.mjs";
import { mountPopupDomains } from "./popup-domains.mjs";
import { finishOnboarding, hasPendingOnboarding } from "./onboarding.mjs";

/**
 * @param {Document} document
 * @param {{
 *   prefsStore?: {
 *     load: () => Promise<object>,
 *     save: (prefs: object) => Promise<object>,
 *     saveWithStatus?: (prefs: object) => Promise<{ prefs: object, synced: boolean }>,
 *   },
 *   localeStore?: { load: () => Promise<string> },
 * }} [deps]
 */
export async function mountPopup(document, deps = {}) {
  const api = typeof chrome === "undefined" ? null : chrome;
  const store = deps.prefsStore ?? (api?.storage ? createChromePrefsStore(api.storage) : null);
  if (!store) throw new Error("没有可用的偏好存储");

  const guide = document.getElementById("bsp-onboarding");
  const showGuide = Boolean(guide && api?.runtime && await hasPendingOnboarding(api.storage?.local));
  const localeStore = deps.localeStore ?? createLocaleStore(detectLocale(api));

  const [prefs, locale] = await Promise.all([store.load(), localeStore.load()]);
  applyLocale(document, locale);
  paint(document, prefs);
  const form = document.getElementById("bsp-prefs");
  if (!form) throw new Error("弹窗缺少表单");
  const saveError = document.getElementById("bsp-prefs-save-error");
  const saveLocal = document.getElementById("bsp-prefs-save-local");
  const restoreButton = document.getElementById("bsp-restore-defaults");
  const restoreStatus = document.getElementById("bsp-restore-status");
  let domains;
  let restoreArmed = false;
  let restoreTimer = 0;
  // 屏蔽域名是输入框即时录入的，readForm 读不到它，单独持有避免被其他开关的保存覆盖掉
  let blockedDomains = prefs.blockedDomains ?? [];
  let pendingSave = Promise.resolve();
  let saveGeneration = 0;

  async function showSettings() {
    if (guide) guide.hidden = true;
    form.hidden = false;
    domains = await mountPopupDomains(document, {
      getDomains: () => blockedDomains,
      saveDomains: async list => {
        const saved = await commit(list);
        return saved.blockedDomains;
      },
    });
  }

  const currentLocale = () => document.documentElement.dataset.locale;

  function setRestoreLabel() {
    if (!restoreButton) return;
    const key = restoreArmed ? "restoreConfirm" : "restoreDefaults";
    restoreButton.setAttribute("data-i18n", key);
    restoreButton.textContent = t(currentLocale(), key);
    restoreButton.classList.toggle("is-armed", restoreArmed);
  }

  function setRestoreStatus(key) {
    if (!restoreStatus) return;
    restoreStatus.setAttribute("data-i18n", key);
    restoreStatus.textContent = t(currentLocale(), key);
    restoreStatus.hidden = false;
  }

  function setSaveError(key) {
    if (!saveError) return;
    saveError.setAttribute("data-i18n", key);
    saveError.textContent = t(currentLocale(), key);
    saveError.hidden = false;
  }

  function invalidNumericInput() {
    for (const input of document.querySelectorAll(
      "#bsp-prefs input[name='maxColumnWidth'], #bsp-prefs input[name='pagesPerBatch'], #bsp-prefs input[name='nearBottomPx']",
    )) {
      const raw = input.value.trim();
      if (input.name === "maxColumnWidth" && raw === "") continue;
      const value = Number(raw);
      const min = Number(input.getAttribute("min"));
      const max = Number(input.getAttribute("max"));
      if (raw === "" || !Number.isFinite(value) || value < min || value > max) return input;
    }
    return null;
  }

  function disarmRestore() {
    if (!restoreArmed) return;
    restoreArmed = false;
    if (restoreTimer) {
      (globalThis.clearTimeout ?? clearTimeout)(restoreTimer);
      restoreTimer = 0;
    }
    setRestoreLabel();
    if (restoreStatus?.getAttribute("data-i18n") === "restoreConfirmHint") restoreStatus.hidden = true;
  }

  async function restoreDefaults() {
    if (restoreTimer) {
      (globalThis.clearTimeout ?? clearTimeout)(restoreTimer);
      restoreTimer = 0;
    }
    restoreArmed = false;
    setRestoreLabel();
    if (restoreStatus) restoreStatus.hidden = true;
    const saved = await commit([], normalizePrefs(DEFAULT_PREFS));
    domains?.setDomains(saved.blockedDomains ?? []);
    setRestoreStatus("restoreDone");
    return saved;
  }

  restoreButton?.addEventListener("click", () => {
    if (!restoreArmed) {
      restoreArmed = true;
      setRestoreLabel();
      setRestoreStatus("restoreConfirmHint");
      restoreTimer = (globalThis.setTimeout ?? setTimeout)(disarmRestore, 6000);
      restoreTimer?.unref?.();
      return;
    }
    void restoreDefaults().catch(() => {});
  });

  mountLayoutCheck(document, api);
  mountTabs(document);
  mountHelpToggle(document);

  async function commit(domainList, formPrefs) {
    const form = formPrefs ?? readForm(document);
    if (!formPrefs && domainList === undefined) {
      const invalid = invalidNumericInput();
      const inputs = document.querySelectorAll("#bsp-prefs input[type='number']");
      for (const input of inputs) input.removeAttribute("aria-invalid");
      if (invalid) {
        saveGeneration += 1;
        invalid.setAttribute("aria-invalid", "true");
        invalid.focus?.();
        if (saveLocal) saveLocal.hidden = true;
        setSaveError("prefsValueInvalid");
        throw new Error("invalid preference value");
      }
    }
    const generation = ++saveGeneration;
    const save = pendingSave.then(() => {
      const next = { ...form, blockedDomains: domainList ?? blockedDomains };
      return typeof store.saveWithStatus === "function"
        ? store.saveWithStatus(next)
        : store.save(next).then(prefs => ({ prefs, synced: true }));
    });
    pendingSave = save.catch(() => {});
    try {
      const result = await save;
      const saved = result.prefs;
      if (generation === saveGeneration) {
        if (saveError) saveError.hidden = true;
        if (saveLocal) saveLocal.hidden = result.synced;
        blockedDomains = saved.blockedDomains ?? blockedDomains;
        paint(document, saved);
      }
      return saved;
    } catch (error) {
      if (generation === saveGeneration) {
        if (saveError) setSaveError("prefsSaveFailed");
        if (saveLocal) saveLocal.hidden = true;
      }
      throw error;
    }
  }

  const saveFromForm = () => {
    disarmRestore();
    if (restoreStatus) restoreStatus.hidden = true;
    void commit().catch(() => {});
  };

  form.addEventListener("change", event => {
    if (event.target.closest("#bsp-domain-controls")) return;
    if (event.target.matches('input[name="columnMode"]')) paintModeHelp(document, event.target.value);
    saveFromForm();
  });
  form.addEventListener("submit", event => event.preventDefault());

  for (const button of document.querySelectorAll("[data-preset]")) {
    button.addEventListener("click", () => {
      paint(document, applyPreset(readForm(document), button.dataset.preset));
      saveFromForm();
    });
  }

  if (showGuide) {
    guide.hidden = false;
    const button = document.getElementById("bsp-onboarding-try");
    const skip = document.getElementById("bsp-onboarding-skip");
    const errorMessage = document.getElementById("bsp-onboarding-error");
    const labelButton = key => {
      button.setAttribute("data-i18n", key);
      button.textContent = t(document.documentElement.dataset.locale, key);
    };
    async function finishGuide(action, trigger) {
      if (button.disabled) return;
      button.disabled = true;
      skip.disabled = true;
      errorMessage.hidden = true;
      if (action === "preview") labelButton("onboardingStarting");
      const result = await finishOnboarding(api, action);
      if (result === "ok") {
        paint(document, await store.load());
        const settings = showSettings();
        form.querySelector("input[name='columnMode']:checked")?.focus();
        await settings;
      } else {
        button.disabled = false;
        skip.disabled = false;
        labelButton("onboardingTry");
        const errorKey = result === "preview" ? "onboardingPreviewFailed"
          : result === "storage" ? "onboardingStorageFailed" : "onboardingFailed";
        errorMessage.setAttribute("data-i18n", errorKey);
        errorMessage.textContent = t(document.documentElement.dataset.locale, errorKey);
        errorMessage.hidden = false;
        trigger.focus();
      }
    }
    button.addEventListener("click", () => { void finishGuide("preview", button); });
    skip.addEventListener("click", () => { void finishGuide("skip", skip); });
  } else {
    await showSettings();
  }

  return {
    commit,
    restoreDefaults,
    async getPrefs() {
      return store.load();
    },
    async getLocale() {
      return localeStore.load();
    },
  };
}

/**
 * 高级区标签页：只切换面板显示，不改偏好。
 * 选择只保留在当前弹窗页面内，重新打开回到第一项。
 * @param {Document} document
 */
function mountTabs(document) {
  const list = document.getElementById("bsp-tabs");
  if (!list) return { activate() {} };
  const tabs = [...list.querySelectorAll('[role="tab"]')];
  const panels = tabs.map(tab => document.getElementById(tab.getAttribute("aria-controls")));

  function activate(index, focus = false) {
    tabs.forEach((tab, item) => {
      const active = item === index;
      tab.setAttribute("aria-selected", String(active));
      tab.tabIndex = active ? 0 : -1;
      if (panels[item]) panels[item].hidden = !active;
    });
    if (focus) tabs[index]?.focus();
  }

  list.addEventListener("click", event => {
    const tab = event.target.closest('[role="tab"]');
    if (!tab) return;
    const index = tabs.indexOf(tab);
    if (index >= 0) activate(index);
  });

  list.addEventListener("keydown", event => {
    const current = tabs.indexOf(document.activeElement);
    if (current < 0) return;
    let next;
    if (event.key === "ArrowRight") next = (current + 1) % tabs.length;
    else if (event.key === "ArrowLeft") next = (current - 1 + tabs.length) % tabs.length;
    else if (event.key === "Home") next = 0;
    else if (event.key === "End") next = tabs.length - 1;
    else return;
    event.preventDefault();
    activate(next, true);
  });

  activate(0);
  return { activate };
}

/**
 * 底部「布局没有生效？」入口控制自检面板显隐。
 * @param {Document} document
 */
function mountHelpToggle(document) {
  const toggle = document.getElementById("bsp-help-toggle");
  const panel = document.getElementById("bsp-help");
  if (!toggle || !panel) return;
  toggle.addEventListener("click", () => {
    const open = panel.hidden;
    panel.hidden = !open;
    toggle.setAttribute("aria-expanded", String(open));
    const key = open ? "helpHide" : "helpTitle";
    toggle.setAttribute("data-i18n", key);
    toggle.textContent = t(document.documentElement.dataset.locale, key);
  });
}

/**
 * 布局自检：只读当前标签的扩展状态，不读取搜索词。
 * 诊断信息由用户主动复制，扩展不会自动上报。
 * @param {Document} document
 * @param {typeof chrome | null} api
 */
function mountLayoutCheck(document, api) {
  const section = document.getElementById("bsp-help");
  if (!section) return;
  const check = document.getElementById("bsp-help-check");
  const copy = document.getElementById("bsp-help-copy");
  const status = document.getElementById("bsp-help-status");
  const locale = () => document.documentElement.dataset.locale;
  const engineNames = { google: "Google", bing: "Bing", duckduckgo: "DuckDuckGo", baidu: "Baidu" };
  let latest = null;
  let statusState = null;

  function fill(template, values = {}) {
    let text = template;
    for (const [name, value] of Object.entries(values)) text = text.replaceAll(`{${name}}`, String(value));
    return text;
  }

  function renderStatus() {
    if (!status || !statusState) return;
    status.textContent = fill(t(locale(), statusState.key), statusState.values);
    status.hidden = false;
  }

  function setStatus(key, values = {}) {
    statusState = { key, values };
    renderStatus();
  }

  function engineName(engine) {
    return engineNames[engine] ?? t(locale(), "helpUnknownEngine");
  }

  function modeName(mode) {
    const key = MODE_I18N[mode]?.[0];
    return key ? t(locale(), key) : mode;
  }

  async function copyDiagnostics() {
    if (!latest) return;
    let version = "";
    try {
      version = api?.runtime?.getManifest?.()?.version ?? "";
    } catch {
      // Extension context may be invalidated while the popup is open.
    }
    const text = [
      version ? `SearchLayout ${version}` : "SearchLayout",
      `Host: ${latest.host ?? "unknown"}`,
      `Engine: ${latest.engine ?? "unknown"}`,
      `Layout: ${latest.mode ?? "none"}`,
      `Ready: ${latest.ready ? "yes" : "no"}`,
      `Active: ${latest.active ? "yes" : "no"}`,
      ...(latest.diagnostic ? [`Diagnostic: ${latest.diagnostic}`] : []),
    ].join("\n");
    try {
      if (!navigator.clipboard?.writeText) throw new Error("clipboard unavailable");
      await navigator.clipboard.writeText(text);
      setStatus("helpCopied");
    } catch {
      setStatus("helpCopyFailed");
    }
  }

  async function checkTab() {
    if (!api?.tabs?.query || typeof api.tabs.sendMessage !== "function") {
      setStatus("helpUnavailable");
      return;
    }
    if (check) check.disabled = true;
    latest = null;
    if (copy) copy.hidden = true;
    setStatus("helpChecking");
    try {
      const tabs = await api.tabs.query({ active: true, currentWindow: true });
      const tab = Array.isArray(tabs) ? tabs[0] : null;
      if (!tab?.id) {
        setStatus("helpNoTab");
        return;
      }
      let result;
      try {
        result = await api.tabs.sendMessage(tab.id, { type: "bsp-layout-status" });
      } catch {
        setStatus("helpNotSearch");
        return;
      }
      if (!result || result.supported === false) {
        setStatus("helpNotSearch");
        return;
      }
      latest = result;
      if (copy) copy.hidden = false;
      if (result.diagnostic === "no-results-shell") {
        setStatus("helpNoResults");
      } else if (!result.ready) {
        setStatus("helpStillLoading");
      } else if (result.active && result.mode) {
        setStatus("helpActive", { engine: engineName(result.engine), mode: modeName(result.mode) });
      } else {
        setStatus("helpInactive");
      }
    } catch {
      setStatus("helpCheckFailed");
    } finally {
      if (check) check.disabled = false;
    }
  }

  check?.addEventListener("click", () => { void checkTab(); });
  copy?.addEventListener("click", () => { void copyDiagnostics(); });
}

const MODE_I18N = {
  auto: ["modeAuto", "modeAutoDesc"],
  original: ["modeOriginal", "modeOriginalDesc"],
  single: ["modeSingle", "modeSingleDesc"],
  "single-center": ["modeSingleCenter", "modeSingleCenterDesc"],
  double: ["modeDouble", "modeDoubleDesc"],
};

/**
 * 更新当前列模式的一行说明，文案随界面语言显示。
 * @param {Document} document
 * @param {string} mode
 */
function paintModeHelp(document, mode) {
  const help = document.getElementById("bsp-mode-help");
  if (!help) return;
  const [labelKey, descriptionKey] = MODE_I18N[mode] ?? MODE_I18N.auto;
  const locale = normalizeLocale(document.documentElement.dataset.locale);
  const separator = locale === "en" ? ": " : "：";
  help.textContent = `${t(locale, labelKey)}${separator}${t(locale, descriptionKey)}`;
}

/**
 * @param {Document} document
 * @param {Partial<typeof DEFAULT_PREFS>} prefs
 */
export function paint(document, prefs) {
  const normalized = normalizePrefs(prefs);
  paintModeHelp(document, normalized.columnMode);
  const matchingPreset = Object.keys(PREF_PRESETS).find(name =>
    Object.entries(PREF_PRESETS[name]).every(([key, value]) => normalized[key] === value),
  );
  for (const button of document.querySelectorAll("[data-preset]")) {
    button.setAttribute("aria-pressed", String(button.dataset.preset === matchingPreset));
  }
  // 用可见性而不是 hidden 保留徽标占位：切换预设时弹窗高度不跳动，避免整页缩一下
  document.getElementById("bsp-preset-custom")?.classList.toggle("is-invisible", Boolean(matchingPreset));
  for (const input of document.querySelectorAll("input[name='columnMode']")) {
    input.checked = input.value === normalized.columnMode;
  }
  for (const [name, value] of Object.entries(normalized)) {
    if (name === "columnMode") continue;
    const input = document.querySelector(`[name='${name}']`);
    if (!input) continue;
    if (input.type === "checkbox") input.checked = value;
    else if (input.tagName === "SELECT") {
      for (const option of input.querySelectorAll("option")) if (option.value === value) option.selected = true;
    }
    else input.value = name === "maxColumnWidth" && value === 0 ? "" : String(value);
  }
}

/**
 * @param {Document} document
 */
export function readForm(document) {
  const column = [...document.querySelectorAll("input[name='columnMode']")].find((input) => input.checked);
  const next = { ...DEFAULT_PREFS, columnMode: column?.value ?? DEFAULT_PREFS.columnMode };
  for (const [name, fallback] of Object.entries(DEFAULT_PREFS)) {
    // columnMode 是单选组，blockedDomains 由域名编辑器单独写入，都不从通用字段读
    if (name === "columnMode" || name === "blockedDomains") continue;
    const input = document.querySelector(`[name='${name}']`);
    if (!input) continue;
    next[name] = typeof fallback === "boolean" ? Boolean(input.checked)
      : typeof fallback === "number" ? Number(input.value) : input.value;
  }
  return normalizePrefs(next);
}

if (typeof document !== "undefined" && document.getElementById("bsp-prefs")) {
  void mountPopup(document);
}

export { DEFAULT_LOCALE, applyLocale };
