# SearchLayout

A Chrome extension that makes **Google, Bing, DuckDuckGo, and Baidu desktop web search results** easier to read with single- and dual-column layouts and optional automatic pagination.

![Dual-column layout on Google Search](./extension/store-assets/screenshot-04-dual-column-live.png)

[Website](https://juhaozero.github.io/browser-search-plugin/en/) · [中文说明](./README.md) · [Privacy Policy](./PRIVACY.md)

## Features

- **Quick presets**: Simple / Focused / Minimal adjust card density, column width, and content visibility. Layout, the auto-page switch, and presets stay on the main panel; More settings starts collapsed.
- **Blocked domains**: Open More settings → Domains, enter domains such as `pinterest.com` or `zhihu.com`, then select Apply. Rules apply to every search page, include subdomains and appended results, and stay after reload. Up to 200 hostnames are stored with your other preferences in `chrome.storage.sync` and may sync through your Chrome account; they are never uploaded to a third-party server. Select Unblock all to clear the list.
- **Special result blocks**: Separate switches for People Also Ask, video carousels and featured snippets. Recognized blocks can be expanded in place and restored without replacing their nodes.
- **Column modes**: Auto / Original / Single / Single-center / Double (results as cards). Auto uses dual columns on wide screens and centered single column on narrow ones. Right-click the toolbar icon to switch; the hover title shows the current mode
- **Toolbar context menu**: Change the layout preference from any page. Open search tabs update immediately through the existing storage subscription, and labels follow the popup language. The menu also links to the [GitHub repository](https://github.com/juhaozero/browser-search-plugin/)
- **AI answer layout**: Single-center and Double center recognized Google AI Overviews, Bing Copilot answers, DuckDuckGo Search Assist, and Baidu AI answers. Google AI Overviews that arrive after the results appear centered from their first render.
- **Auto-page**: Append the next page of organic results as you scroll near the bottom. Turn off auto-page to restore native pagination controls; keeps at most 1000 active results and stops with a notice at the limit (DuckDuckGo restores all loaded results in Original mode or when auto-page is off)
- **DuckDuckGo**: When the native More Results button is available, auto-page follows the extension’s batch settings. DuckDuckGo controls loading when its own Infinite Scroll setting is enabled
- **Baidu**: All four desktop web search layouts and automatic pagination are available. Centered modes align the search box, navigation, and filters. Custom layouts hide recognized related-search modules
- **Loading status**: See the number of appended pages, retry failed requests, continue after the configured batch pause (1–50 pages; default 10), or return to the top
- **Instant preferences**: Change settings from the toolbar popup; stored in `chrome.storage` and can sync with your Chrome account
- **Settings experience**: A 400px popup that follows the system light/dark theme; More settings groups Content / Domains / Display / Paging / Navigation into tabs and starts collapsed, with a two-step “Restore defaults” action at the bottom (also clears blocked domains and keeps the interface language)
- **Layout self-check**: “Layout not applied?” at the bottom of the popup reports the current tab’s engine, layout and diagnostic code, and copies diagnostics for a GitHub report without including the search query
- **Reading appearance**: Compact / Comfortable / Relaxed, with an optional 320–1600px maximum per-column width (blank uses automatic width)
- **Visibility controls**: Google sidebar, Bing sidebar, and Google AI Overview. In centered modes, Google AI Overview source cards appear below the answer and follow the Google sidebar toggle.
- **Ads**: Keep, collapse, or dim explicitly identified top/bottom ad areas locally; collapsed ads can be expanded and original nodes are restored when disabled
- **Pagination settings**: 1–50 pages per batch, 0–3000px bottom threshold, and optional automatic continuation while near the bottom
- **Result opening**: Engine default, current tab, new tab, or background tab for organic result titles. New/background tabs preserve the results page; modifier and middle clicks keep browser behavior
- **Pinned related searches**: Copy recognized related queries into a fixed bottom bar with horizontal scrolling on narrow screens; keep the original links
- **Site identity**: Domain badges use an existing result icon when available, then try the destination site's HTTPS `/favicon.ico`. If neither image loads, the badge shows the site's initial.
- **Visited links**: Optional muted link colors using CSS `:visited`, plus a page-session “opened” mark after successful new/background tab creation. Destination URLs stay in page memory only and are cleared on reload or session teardown; no history permission, history access, or persistent click records. Opening a tab does not confirm the destination loaded successfully

Defaults: Auto layout (dual columns on wide screens, centered single column on narrow screens) + auto-page on.

Domain blocking and block folding only change the local DOM, without additional requests or permissions. They do not prevent engine requests. The domain list is stored with your other preferences in `chrome.storage.sync` (up to 200 hostnames, validated on save), may sync through your Chrome account, and is never uploaded to a third-party server; the popup and every search page read the same list. If Chrome Sync is unavailable, the latest settings are kept in `chrome.storage.local` and the popup tells you they were saved on this device only. All three block switches default to off; unrecognized structures remain unchanged. Detailed navigation options are under More settings → Navigation.

Result opening defaults to the engine's behavior; pinned queries, site badges and visited colors are opt-in under More settings → Navigation. Opening preferences affect organic titles only. A background service worker opens tabs without additional `tabs` permission. The related bar appears only when supported related-search containers contain valid queries.

New defaults preserve the existing card layout: comfortable density, automatic width, Google sidebar and AI visible, Bing sidebar hidden, ads unchanged, 10 pages per batch, an 800px threshold, and a pause after each batch. Existing preferences receive these defaults automatically. Sidebar, AI and ad visibility are independent of column mode, including Original. Visibility settings do not block engine requests. Ad handling uses explicit engine markers, never text matching; unrecognized structures are left unchanged.

### Engine differences and known limits

- Special block folding, ad collapsing / dimming, sidebar visibility and pinned related searches mainly target recognized Google / Bing structures; other supported Baidu and DuckDuckGo features (column layouts, centered AI answers, Baidu related-search hiding, auto-paging) are unaffected.
- Google content scripts only inject on `www.` result hosts; bare regional domains rely on the engine redirecting to `www.`.
- The page's original inline styles are not snapshotted property by property, and returning to Original removes styles managed by the extension; when an engine only toggles class/style to show or hide a module, layout may wait for the next structural change or resize. See [docs/AI_LAYOUT_FIX.md](./docs/AI_LAYOUT_FIX.md).

## Scope

Desktop **web search result pages** only:

| Engine | Matches                                                              |
| ------ | -------------------------------------------------------------------- |
| Google | `google.com` / `www.google.com` and every regional Google `/search*` domain |
| Bing   | `www.bing.com` / `cn.bing.com` `/search*`                            |
| DuckDuckGo | `duckduckgo.com` root path with a search query |
| Baidu | `baidu.com` / `www.baidu.com` `/s` |

Not supported: image / video / news / maps verticals, mobile pages, the search homepage, or destination sites after you click a result.

## Install (unpacked / development)

1. Install dependencies and build:

```bash
npm ci
npm run build
```

2. Open Chrome → `chrome://extensions`
3. Enable **Developer mode**
4. **Load unpacked** → select the `extension` or `dist` folder in this repo

After code changes, run `npm run build` again and click **Reload** on the extension card.

Open the extension popup after the first install to see the getting-started guide. The popup, loading status and context menu follow the browser interface language automatically and show English, Simplified Chinese or Traditional Chinese; no language preference is stored. **Enable dual columns and preview** turns on dual columns and opens a sample Bing search. **Skip** goes straight to settings. The guide is marked complete in the current browser and stays complete after extension updates.

## Development

See [AGENTS.md](AGENTS.md) for the repository's development and verification rules.

| Command         | Description                                                     |
| --------------- | --------------------------------------------------------------- |
| `npm run build` | Bundle `content.js` / `popup.js` / `background.js` with esbuild and write `dist/` |
| `npm test`      | Run Node’s built-in test runner (linkedom)                      |
| `npm run lint` | Lint source, scripts and tests |
| `npm run typecheck` | Check runtime JSDoc/TypeScript contracts |
| `npm run sync` | Synchronize versions, host permissions and CSS dimensions |
| `npm run test:browser` | Run local Chromium layout regression tests |
| `npm run test:live` | Check live search pages after building; verification pages may block access |

Use Node.js 24+. Unit tests automatically discover `test/**/*.test.mjs`; browser tests run separately. ESLint and Node tests cannot validate runtime interfaces declared through JSDoc, so TypeScript `--allowJs --checkJs` checks `src/boot.mjs`, `src/content.mjs` and their dependency graph; `strict` is enabled with `strictNullChecks` and `noImplicitAny` temporarily disabled, making this a runtime contract check rather than a full strict migration. The manifest version is authoritative: change only `extension/manifest.json`, then run `npm run sync` or `npm run build` and commit the synchronized package and lockfile. Supported hosts live in `src/search-hosts.mjs`; shared layout dimensions live in `src/layout-constants.mjs`. The build updates manifest matches and the generated CSS block. The popup, loading status and context menu follow the browser UI language automatically and show English, Simplified Chinese or Traditional Chinese; no interface language preference is stored. Chrome Web Store names and descriptions come from `extension/_locales/` (`en`, `zh_CN`, `zh_TW`) plus `default_locale`, separate from the in-popup copy; `ja`, `es`, `de`, `fr` and `ko` add localized store names and descriptions while the popup UI stays EN/简体中文/繁體中文.

PRs and pushes run lint, type checking, unit tests, build and generated-file consistency checks in GitHub Actions. Type checking runs as a step in the existing `check` job, covers the core runtime dependency graph, and does not change the manual workflow-dispatch policy for browser and live checks. Layout implementation is separated into boot, shell, navigation, search field, Bing and DOM observer modules; `content-boot.mjs` preserves the original exports.

Release publishing is tag-driven: pushing a `v*` tag validates the tag against `extension/manifest.json`, builds `searchlayout-<version>.zip` with `manifest.json` at the archive root plus a matching `.sha256` file, and creates a GitHub Release directly with both assets. Regular pushes and PRs only run checks and packaging; regular pushes and manual dispatches upload the zip as an Actions artifact for 14 days. Release workflows do not run browser or live-page checks, so complete any required browser verification before tagging. To release, update the version in `extension/manifest.json`, run `npm run sync`, commit, then `git tag -a vX.Y.Z -m "SearchLayout X.Y.Z"` and push the tag.

Layout:

```text
src/                 # Source (content / popup / session / boot …)
  boot.mjs           # Session, preferences, locale and dispose wiring
  shell-layout.mjs   # Result shell, column widths and sidebar layout
  content-lifecycle.mjs # Query changes and boot generations
  preferences.mjs    # Preference defaults, validation and storage
  auto-page.mjs      # Auto-paging and status bar
  search-session.mjs # Result recognition, pagination and imports
  result-tools.mjs   # Related searches, site badges, visited marks and opening
  page-appearance.mjs # Density, sidebars, AI, ads and folding
  i18n.mjs           # Interface copy
extension/           # Loadable extension (manifest, CSS, icons, build output)
test/                # Tests
scripts/build.mjs    # Build script
PRIVACY.md           # Privacy policy
```

## Permissions

- `storage` — save layout and auto-page preferences
- `contextMenus` — toolbar icon right-click layout menu only; does not read page content
- Content scripts run on matching Google, Bing, DuckDuckGo, and Baidu web searches. The Baidu homepage script detects the first in-page search navigation.

The extension does **not** upload your queries or page content to a developer server. See [PRIVACY.md](./PRIVACY.md).

## License

[MIT](./LICENSE)
