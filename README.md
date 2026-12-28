# SearchLayout

Chrome 扩展：把 **Google、Bing、DuckDuckGo 和百度的桌面网页搜索结果**排成更易读的单列或双列，并支持自动翻页。

![谷歌搜索结果双列布局示意](./extension/store-assets/screenshot-04-dual-column-live.png)

[官网](https://juhaozero.github.io/browser-search-plugin/) · [English](./README.en.md) · [隐私政策](./PRIVACY.md)

## 功能

- **一键预设**：简洁 / 专注阅读 / 极简，调整卡片密度、列宽和各类内容的显示方式。布局、自动翻页开关和阅读预设集中在主面板，更多设置默认收起。
- **屏蔽域名**：在弹窗「更多设置 → 域名」中输入 `pinterest.com`、`zhihu.com` 等域名并应用，对所有搜索页长期生效（子域名和自动翻页追加的结果一并过滤），刷新、重开浏览器都保留。点「全部解封」即可移除。
- **特殊结果折叠**：「大家还在问」（People Also Ask）、视频轮播、精选摘要分别开关，可就地展开，关闭后恢复原节点；仅处理已识别结构
- **列模式**：自动 / 原始 / 单列 / 单列居中 / 双列（结果以卡片形式排列）；自动模式在宽屏用双列、窄屏用单列居中；右键工具栏图标可直接切换，悬停标题显示当前模式
- **工具栏右键菜单**：任意页面均可切换布局偏好；已打开的结果页通过 `storage` 订阅立即生效，文案跟随弹窗语言。菜单底部可打开 [GitHub 项目主页](https://github.com/juhaozero/browser-search-plugin/)
- **AI 摘要布局**：单列居中和双列模式将识别到的 Google AI 概览、Bing Copilot 答案、DuckDuckGo Search Assist 和百度 AI 回答卡片在页面中居中。Google AI 概览在结果之后出现时，也会从首次显示起居中
- **自动翻页**：滚到底部时，在同一页接上下一页的自然结果。开启时隐藏原生页码，关闭后恢复手动分页；最多保留 1000 条有效结果，达到上限后停止并提示（DuckDuckGo 切回原始模式或关闭自动翻页时恢复已加载的全部结果）
- **DuckDuckGo**：有「更多结果」按钮时，自动翻页沿用扩展的批次设置。网站开启自己的无限滚动时，加载由网站控制
- **百度**：支持四种布局和自动翻页。居中模式会对齐搜索框、主导航和筛选栏。调整布局时隐藏已识别的相关搜索模块
- **加载状态**：显示已追加页数；失败后可点击重试；默认每追加 10 页暂停（可在「更多设置 → 翻页参数」调整为 1–50 页），可点击继续加载，并提供返回顶部按钮
- **偏好即时生效**：点工具栏图标即可切换；设置保存在 `chrome.storage`，可随 Chrome 账号同步
- **设置体验**：弹窗宽 400px，跟随系统深浅色；主面板只保留布局、自动翻页与阅读预设，更多设置按「内容 / 域名 / 外观 / 翻页参数 / 导航」标签页分组并默认收起；底部可「恢复默认设置」（二次确认，含清空屏蔽域名，界面语言保持不变）
- **布局自检**：弹窗底部「布局没有生效？」可检查当前标签的引擎、列模式和诊断代码，并复制诊断信息到 GitHub 反馈；诊断不包含搜索词
- **阅读外观**：紧凑 / 舒适 / 宽松；最大单列宽度可设为 320–1600px，留空使用自动宽度，双列时分别限制每列
- **内容显示**：分别控制 Google 侧栏、Bing 侧栏和 Google AI 概览。单列居中和双列模式下，Google AI 概览的来源卡放在正文下方，随 Google 侧栏开关显示或隐藏
- **广告呈现**：已识别的顶／底广告保持原样、折叠或弱化；折叠可展开，切回原样会恢复原节点，全程在本地处理
- **翻页参数**：每批 1–50 页，距底部 0–3000px 触发；可选择每批暂停或接近底部时自动继续
- **结果打开方式**：自然结果标题可保持引擎默认、当前标签、新标签或后台标签打开；后两者保留结果页，组合键／中键仍遵循浏览器行为
- **相关搜索固定条**：将已识别的相关查询复制到底部常驻条，窄屏可横向滚动，原相关搜索保留
- **站点强化**：统一显示域名，优先复用结果已有的站点图标，再尝试目标站自己的 HTTPS `/favicon.ico`。两种图标均不可用时显示首字母。
- **已访问弱化**：通过 CSS 调淡已访问链接；新标签／后台标签创建成功后，补充当前结果页的「已打开」标记。仅保留当前页内存记录，刷新或重建会话后清除，不读取浏览历史或增加 `history` 权限；创建标签不代表目标页已成功加载

默认：自动列模式（宽屏双列、窄屏单列居中）+ 自动翻页开启。

打开方式默认保持引擎行为；固定相关搜索、站点强化与已访问弱化默认关闭，在弹窗「更多设置 → 导航」中开启。打开方式只接管自然结果标题，不改广告、导航或相关查询。后台开标签使用扩展后台脚本，不需要新增 `tabs` 权限。相关条只读取已识别的 Google／Bing 相关搜索容器，没有相关查询时不显示。

域名屏蔽与特殊模块折叠均通过本地 DOM 完成，不新增请求或权限，也不阻止引擎自身加载。屏蔽域名作为普通偏好写入 `chrome.storage.sync`（最多 200 条域名，单条校验为合法主机名），开启 Chrome 同步时会随账号同步到其他设备，不上传到任何第三方服务；若同步写入失败，改动只保存在本机，弹窗会提示「已保存到本机，未同步」。弹窗与搜索页都从同一份偏好读写，因此不再依赖页面之间的消息通道。三类特殊块默认不折叠，未识别的结构保持原样。

新增选项默认保持卡片布局的原有效果：舒适密度、自动宽度、Google 侧栏和 AI 显示、Bing 侧栏隐藏、广告原样；每批 10 页、触发距离 800px、批次结束暂停。旧设置会自动补齐默认值。侧栏、AI 和广告显示与列模式独立，包括原始模式；侧栏／AI 仅控制显示，不阻止搜索引擎自身请求。广告只处理明确的引擎广告标记，不通过文案猜测，不删除自然结果。未识别的新结构保持原样。

### 引擎差异与已知限制

- 特殊结果折叠、广告折叠／弱化、侧栏显示和固定相关搜索主要针对已识别的 Google／Bing 结构；百度与 DuckDuckGo 的其他已支持能力（列布局、AI 摘要居中、百度相关搜索隐藏、自动翻页）不受影响。
- Google 内容脚本只注入 `www.` 开头的结果页；裸区域域名依赖搜索引擎重定向到 `www.`。
- 页面原有的内联样式不会被逐项快照还原，切回原始模式时会移除扩展管理的样式；引擎仅通过切换 class/style 显示或隐藏模块时，布局可能等到下一次结构变化或窗口缩放才刷新。详见 [docs/AI_LAYOUT_FIX.md](./docs/AI_LAYOUT_FIX.md)。

## 适用范围

仅桌面版**网页搜索结果页**：

| 引擎       | 说明                                                        |
| ---------- | ----------------------------------------------------------- |
| 谷歌       | `google.com` / `www.google.com` 及完整地区域名的 `/search*` |
| 必应       | `www.bing.com` / `cn.bing.com` 的 `/search*`                |
| DuckDuckGo | `duckduckgo.com` 带查询词的根路径                           |
| 百度       | `baidu.com` / `www.baidu.com` 的 `/s`                       |

不支持：图片 / 视频 / 资讯 / 地图等垂类、手机版页面、搜索首页或结果落地页。

## 安装（开发加载）

1. 安装依赖并构建：

```bash
npm ci
npm run build
```

2. 打开 Chrome → `chrome://extensions`
3. 开启「开发者模式」
4. 「加载已解压的扩展程序」→ 选择本仓库的 `extension` 或 `dist` 目录

修改源码后重新执行 `npm run build`，再在扩展页点击刷新。

首次安装后，点开扩展弹窗即可查看快速上手。弹窗、状态条和右键菜单按浏览器界面语言自动显示英文、简体中文或繁体中文，不保存界面语言偏好。「一键开启双列并预览」会切换为双列，并打开 Bing 示例搜索。「跳过」会直接进入设置。完成状态仅保存在当前浏览器，扩展更新不会触发引导。

## 开发

| 命令                   | 说明                                                                        |
| ---------------------- | --------------------------------------------------------------------------- |
| `npm run build`        | 用 esbuild 打包 `content.js` / `popup.js` / `background.js`，并产出 `dist/` |
| `npm test`             | 运行 Node 内置测试（linkedom）                                              |
| `npm run lint`         | ESLint 检查源码、脚本与测试                                                 |
| `npm run typecheck`    | 检查运行时 JSDoc/TypeScript 契约类型                                        |
| `npm run sync`         | 同步版本、内容脚本域名和 CSS 布局常量                                       |
| `npm run test:browser` | 本机 Chromium 布局回归                                                      |
| `npm run test:live`    | 真实页面验证，先构建；可能被搜索引擎验证页面阻断                            |

开发环境要求 Node.js 24+。`npm test` 自动发现 `test/` 下所有 `*.test.mjs`，浏览器测试单独运行。ESLint 与 Node 内置测试不能校验 JSDoc 声明的运行时接口，因此使用 TypeScript 的 `--allowJs --checkJs` 检查 `src/boot.mjs`、`src/content.mjs` 及其依赖图；启用 `strict` 模式但暂时关闭 `strictNullChecks` 和 `noImplicitAny`，定位为运行时接口契约检查，而不是全仓库严格类型迁移。

`extension/manifest.json` 的版本号为唯一来源，发版只修改这里；运行 `npm run sync` 或 `npm run build` 后提交同步的 `package.json` 与 `package-lock.json`。域名权限统一维护在 `src/search-hosts.mjs`，布局尺寸统一维护在 `src/layout-constants.mjs`，构建时同步 manifest 与 CSS 生成区。弹窗、状态条与右键菜单按浏览器界面语言自动显示英文、简体中文或繁体中文，不再保存界面语言偏好。Chrome 网上应用店的名称/简介走 `extension/_locales/`（`en`、`zh_CN`、`zh_TW`）与 `default_locale`，与弹窗内自建文案相互独立；另有 `ja`、`es`、`de`、`fr`、`ko` 的商店名称和简介，弹窗界面仍为 EN／简体中文／繁體中文。

PR 与推送通过 GitHub Actions 执行 lint、类型检查、单元测试、构建和生成文件一致性检查。类型检查作为现有 `check` 任务的一步运行，只覆盖核心运行时依赖图，不改变浏览器及真实页面检查的手动触发策略。

发布通过 `v*` 标签触发：`package` 任务校验标签与 `extension/manifest.json` 版本一致，构建 `searchlayout-<版本>.zip`（`manifest.json` 位于压缩包根目录）和对应 `.sha256`，`release` 任务直接创建 GitHub Release 并上传这两个文件。普通推送和 PR 只做检查与打包，普通推送及手动触发会上传 Actions artifact；发布流程不运行浏览器或真实页面回归，打标签前先完成需要的浏览器验证。发布步骤：更新 `extension/manifest.json` 版本并运行 `npm run sync`，提交后执行 `git tag -a vX.Y.Z -m "SearchLayout X.Y.Z"` 并推送该标签。

主要目录：

```text
src/                 # 源码（content / popup / session / boot…）
  boot.mjs           # 会话、偏好、语言与 dispose 装配
  shell-layout.mjs   # 结果壳、列宽与侧栏布局
  nav-chrome.mjs     # 顶栏与导航对齐
  search-field.mjs   # 搜索框对齐及还原
  bing-layout.mjs    # Bing 事实行与侧栏处理
  dom-watch.mjs      # 观察器、静默改写与滚动监听
  layout-dom.mjs     # 共用 DOM 几何操作
  content-lifecycle.mjs # 查询切换与 boot 世代
  preferences.mjs    # 偏好默认值、校验与存储
  auto-page.mjs      # 自动翻页与状态条
  search-session.mjs # 结果识别、分页与导入
  result-tools.mjs   # 相关搜索、站点强化、已访问弱化与打开方式
  page-appearance.mjs # 密度、侧栏、AI、广告与折叠
  i18n.mjs           # 界面文案
  content-boot.mjs   # 旧导入路径的兼容导出
extension/           # 可加载的扩展目录（manifest、样式、图标、构建产物）
test/                # 测试
scripts/build.mjs    # 构建脚本
PRIVACY.md           # 隐私政策
```

## 权限说明

- `storage`：保存布局与自动翻页偏好
- `contextMenus`：仅用于扩展工具栏图标的右键布局菜单，不读取页面内容
- 内容脚本在匹配的 Google、Bing、DuckDuckGo 和百度网页搜索结果页生效。百度首页的脚本用于检测站内首次搜索跳转。

扩展**不会**把搜索词或页面内容上传到开发者服务器。详见 [PRIVACY.md](./PRIVACY.md)。

## License

[MIT](./LICENSE)
