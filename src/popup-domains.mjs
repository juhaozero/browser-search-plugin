import { parseDomains } from "./domain-filter.mjs";
import { MAX_BLOCKED_DOMAINS } from "./preferences.mjs";
import { t } from "./i18n.mjs";

/**
 * 屏蔽域名存在偏好里（storage.sync），弹窗不需要连 tab 发消息：
 * 保存后所有已打开的搜索页会通过 storage.onChanged 立即重排。
 * 这也让非搜索页、以及扩展刚重载后的旧页面都能正常编辑。
 */
export async function mountPopupDomains(document, { getDomains, saveDomains } = {}) {
  const section = document.getElementById("bsp-domain-controls");
  if (!section) return { render() {} };
  const input = section.querySelector("input");
  const fieldset = section.querySelector("fieldset");
  const status = section.querySelector("#bsp-domain-error");
  let state = "";
  let count = 0;

  function render() {
    if (!status) return;
    status.textContent = state ? t(document.documentElement.dataset.locale, state).replace("{count}", String(count)) : "";
  }

  function setDomains(value) {
    const list = Array.isArray(value) ? value : [];
    input.value = list.join(", ");
    input.removeAttribute("aria-invalid");
    count = list.length;
    state = count ? "domainCount" : "";
    render();
  }

  async function apply(value = input.value) {
    if (fieldset.disabled) return;
    const domains = parseDomains(value);
    if (!domains) {
      input.setAttribute("aria-invalid", "true");
      state = "domainInvalid";
      render();
      return;
    }
    if (domains.length > MAX_BLOCKED_DOMAINS) {
      input.setAttribute("aria-invalid", "true");
      count = domains.length;
      state = "domainTooMany";
      render();
      return;
    }
    fieldset.disabled = true;
    try {
      const saved = await saveDomains(domains);
      const list = Array.isArray(saved) ? saved : domains;
      input.value = list.join(", ");
      input.removeAttribute("aria-invalid");
      count = list.length;
      state = count ? "domainCount" : "";
    } catch {
      state = "domainApplyFailed";
    } finally {
      fieldset.disabled = false;
      render();
    }
  }

  section.querySelector("[data-domain-apply]").addEventListener("click", () => { void apply(); });
  section.querySelector("[data-domain-clear]").addEventListener("click", () => { void apply(""); });
  input.addEventListener("keydown", event => {
    if (event.key !== "Enter") return;
    event.preventDefault();
    void apply();
  });

  const saved = typeof getDomains === "function" ? await getDomains() : [];
  const list = Array.isArray(saved) ? saved : [];
  input.value = list.join(", ");
  count = list.length;
  state = count ? "domainCount" : "";
  fieldset.disabled = false;
  render();
  return { render, setDomains };
}
