# CodeTok

[在线使用](https://actrox.github.io/CodeTok/) · [下载 Android APK](https://github.com/actrox/CodeTok/releases/latest) · [设计与开发说明](./CodeTok-开发文档.md)

## 0.3.0 · TokAI

新增 GPT、DeepSeek、Kimi、小米 MiMo、Gemini 等预设，支持获取模型列表、手填模型、流式接收和切换地址时清空凭据。

1. 在设置中选择供应商。小米按量付费和 Token Plan 使用不同地址及凭据。
2. 填写该服务的开发者 API Key，点击「获取模型列表」并选择可用文本模型。若服务未开放列表，请按控制台手填模型 ID。切换地址后需要重新填写 Key。
3. 可选「流式接收」，生成时显示已接收字符数。完整输出通过应用校验后再保存。服务不支持流式时请关闭。
4. 网页和 APK 均直接连接服务，依赖网络和服务端跨域许可。测试生成可能计费。

官方 GPT-5、GPT-6 和部分推理模型通过 Responses 接口调用，其他预设使用 Chat Completions 兼容接口。参考 [OpenAI](https://developers.openai.com/api/docs/models/gpt-6.1-terra)、[DeepSeek](https://api-docs.deepseek.com/)、[Kimi](https://platform.kimi.com/docs/get-api-key)、[MiMo](https://mimo.xiaomi.com/mimocode/models-provider)、[Gemini](https://ai.google.dev/gemini-api/docs/openai)。

## 功能及下载

选择答案即保存作答，自评后再排期。首答正确率按题取最早答案，未自评记录不参与记得率。可隐藏选项先写预测，答后对照思路。仅对带有参考输出的预测题进行文本比较，不运行用户代码。

[下载 CodeTok-0.3.0.apk](https://github.com/actrox/CodeTok/releases/download/v0.3.0/CodeTok-0.3.0.apk) · [历史版本](https://github.com/actrox/CodeTok/releases)

本次 APK 使用上一版的原生容器、当前网页构建产物和原发布证书。安装前可在 Release 核对 SHA-256。仓库不包含签名材料。自行构建时可用环境变量 `TOK_SIGNING_PROPERTIES` 指向源码目录之外的签名配置，密钥库路径相对于配置文件。



像刷短视频一样刷代码理解题：一屏一题，读代码、选答案、看解析，再用 FSRS 安排复习。

纯静态 Web / PWA，无后端、无登录、无遥测。题目可以来自预置 seed 题库，也可以由你在浏览器里配置的 OpenAI-compatible AI 现场生成。所有卡片、作答记录和生成记录都保存在当前浏览器的 IndexedDB 里；API Key 只以 AES-GCM 密文存储，加密密钥是不可导出的 CryptoKey。

![CodeTok 桌面端](shots/feature-feed.png)

![答题与解析](shots/feature-answer.png)

## 功能

- **全屏刷卡**：一屏一题、上下滑动切换；支持桌面 ↑ / ↓、数字键 1–4 选择、空格展开或收起解析。
- **答题闭环**：选答案即判对错 → 看解析 → 自评（忘了 / 模糊 / 会了 / 太简单）→ 自动下一题。
- **FSRS 复习**：`ts-fsrs` 调度，自评按钮上直接显示每个评分对应的下次间隔；跳过不改排期，只记录 `lastShownAt`。
- **每日队列**：到期卡优先，新卡后补，受每日新卡上限约束；跳过冷却时间可配置。
- **语言 / 主题筛选**：只影响刷题队列，不删除卡片。
- **AI 生成**：OpenAI-compatible Chat Completions，浏览器直连；校验选项、答案、代码安全、行数、长度、上下文指代、预期输出；候选重复/不合格时自动补足，最多 3 次模型调用，目标 10 张就交付 10 张不重复题；仍凑不齐会明确报告缺口，不拿重复题充数；JSON 解析失败自动修正重试一次。
- **卡库**：搜索、按语言 / 主题 / 状态筛选、收藏、暂停、编辑（题干 / 选项 / 解析 / 代码等）、删除。
- **统计**：今日到期 / 新卡 / 已复习 / 首答正确率 / 连续天数、12 周热力图、按语言 / 主题正确率、最常错标签、记得率。
- **设置**：供应商预设、Base URL、模型、API Key、JSON 模式、测试连接、学习设置、存储占用、持久化存储、导出 / 导入、导入预置题库、清空数据。
- **本地优先**：IndexedDB（Dexie）；启动时请求 `navigator.storage.persist()`；支持 JSON 备份导出 / 合并导入。
- **PWA**：manifest、图标、Service Worker；离线时至少可打开已缓存的应用壳和预置 seed。
- **Android APK**：Capacitor 封装同一份静态页面；API Key 以加密形式存储，勾选“记住”时使用 Android Keystore；备份导出走系统分享面板。
- **隐私**：没有后端、没有账号、没有遥测；AI 请求只发往你配置的 endpoint；API Key 默认只在 `sessionStorage` 保存 AES-GCM 密文，不落明文。

移动端：

![移动端](shots/feature-mobile.png)

更多界面：

| 卡库 | 统计 |
| --- | --- |
| ![卡库](shots/feature-library.png) | ![统计](shots/feature-stats.png) |

| 设置 | 移动端生成面板 |
| --- | --- |
| ![设置](shots/feature-settings.png) | ![移动端生成面板](shots/feature-mobile-generate.png) |

## 快速开始

要求 Node.js 24+。

```bash
cd codetok
npm install
npm run dev          # http://localhost:3000
```

生产构建（纯静态导出到 `out/`）：

```bash
npm run build
npm run preview      # 本地静态预览
```

> `crypto.subtle` 只在安全上下文可用。请通过 HTTPS 或 localhost 打开 CodeTok，否则无法计算 `contentHash`，预置题库也无法导入。

### Android APK

工程包含完整的 Capacitor Android 项目（应用 ID `com.codetok.app`，应用名 CodeTok）：

```bash
npm run android:sync       # build + cap sync
npm run android:apk        # build + sync + gradle assembleRelease
# 输出：android/app/build/outputs/apk/release/app-release.apk
# 已签名的发布包也复制到工作区根目录：CodeTok-0.3.0.apk
```

当前已签名的 APK：[CodeTok-0.3.0.apk](https://github.com/actrox/CodeTok/releases/download/v0.3.0/CodeTok-0.3.0.apk)（versionCode 4）。签名证书主题为 `CN=liar`，与仓库已有 GitTok 发布包的证书 SHA-256 指纹一致（`bdd14d60…34a21e`）。

安装到 Android 设备：`adb install CodeTok-0.3.0.apk`。它与 GitTok 使用不同的 applicationId（`com.codetok.app`），可以同时安装。

需要 JDK 21 与 Android SDK（Platform 37）；当前环境使用 `/opt/android-sdk`，路径写在 `android/local.properties`。发布 APK 使用本仓库已有的 `liar` 发布签名密钥（与 GitTok 相同的 Android Keystore，别名 `liar`），密钥库与 `android/keystore.properties` 已被 `.gitignore` 排除。arm64 容器里 `scripts/build-android.mjs` 会自动改用 `/opt/gradle` 与 `/opt/android-arm-tools/aapt2`，普通机器 / CI 使用项目 Gradle wrapper。

Android 端差异：

- 勾选“记住在本机”后，API Key 写入 Android Keystore 的 AES-GCM 加密存储（`SecureTokenPlugin`），不再写明文 `localStorage`；网页版写 `localStorage` 密文（加密密钥是 IndexedDB 中不可导出的 CryptoKey）。
- 备份导出写入应用缓存文件，再打开 Android 系统分享面板，由用户保存到“文件”或分享给其他应用；导入仍通过系统文件选择器。
- 原生端不注册 Service Worker，直接使用 APK 内的本地静态资源；PWA 的 manifest 和图标仍随包保留。
- 硬件返回键会先关闭设置 / 卡库 / 筛选 / 生成面板等覆盖层，回到刷题页，再按一次退出应用。
- Android 版默认不允许混合内容（`allowMixedContent: false`），AI endpoint 请使用 HTTPS；本地 `localhost` 模型按 Android WebView 的安全上下文规则处理。

## 技术栈

| 层 | 选择 |
| --- | --- |
| 框架 | Next.js 16 `output: "export"`，无 API 路由 |
| UI | React 19 + TypeScript |
| 本地数据库 | Dexie（IndexedDB） |
| 间隔复习 | ts-fsrs（关闭 fuzz，使间隔预览确定） |
| 校验 | Zod |
| Markdown | react-markdown + remark-gfm + rehype-sanitize |
| 代码高亮 | prismjs + prism-react-renderer，按需懒加载 |
| 测试 | Vitest + Playwright（mock AI） |
| PWA | 手写 Service Worker + manifest |
| Android | Capacitor 9（App / Filesystem / Share）+ Android Keystore 自定义插件 |

## 预置题库

`public/data/codetok-seed.v1.json` 当前有 **94 张**卡片，覆盖 8 种语言：

| 语言 | 数量 |
| --- | --- |
| JavaScript | 18 |
| TypeScript | 10 |
| Python | 16 |
| Go | 10 |
| SQL | 10 |
| Rust | 10 |
| Java | 10 |
| C++ | 10 |

卡片源文件按语言放在 `scripts/seed-src/*.json`，由 `npm run seed:build` 校验、去重、计算 `contentHash` 并写成 seed JSON。构建脚本会真实验证可运行语言的预测输出：

- JavaScript / TypeScript：`node:vm`（带超时，禁用动态代码生成，支持微任务和定时器的确定性排空）
- Python：`python3`
- SQL：SQLite
- Java：`javac` + `java`
- Go / Rust / C++：当前构建环境没有编译器，由人工复核

最近一次构建的运行时校验：JS 14/14、TS 1/1、Python 10/10、SQL 8/8、Java 7/7。

```bash
npm run seed:build
SEED_GENERATED_AT=2026-12-25T00:00:00Z npm run seed:build
```

seed JSON 只保存题目源数据（`source: "seed"`、`model`、`contentHash`、`createdAt` 等），不含 FSRS 调度字段。首次启动且本地 `cards` 为空时自动导入；导入时用 `createEmptyCard(now)` 补出 `due` / `srs`，并按 `contentHash` 幂等去重。设置里也可以手动“导入预置题库”。清空数据后不会自动重新导入（`kv` 里保留标记），需要手动导入。

### 用 AI 重新生成 seed（可选，手工运行）

```bash
AI_BASE_URL=https://api.deepseek.com/v1 \
AI_API_KEY=sk-... \
AI_MODEL=deepseek-chat \
npm run seed:generate -- --language javascript --topic 闭包 --count 5

# 校验但不覆盖当前题库
npm run seed:generate -- --dry-run

# 使用内置主题清单，写入默认 seed 文件
npm run seed:generate
```

`scripts/generate-seed.mjs` 会调用 OpenAI-compatible 接口、走与运行时一致的校验、对可运行语言做运行时验证、做哈希 / 题干去重，并记录 `model`、`promptVersion`、`generatedAt`。默认输出会覆盖 `public/data/codetok-seed.v1.json`，请先保留 `scripts/seed-src` 并人工复核；Go / Rust / C++ 仍需人工检查。这个脚本不会在 CI 中使用真实 key 自动运行。

## AI 配置

在“设置 → AI 供应商”中选择预设或手动填写：

- Base URL（不需要写 `/chat/completions`；写完整 endpoint 也支持）
- 模型
- API Key
- JSON 模式

可选预设：OpenAI、DeepSeek、OpenRouter、Ollama（`http://localhost:11434/v1`）。本地 Ollama 通常需要设置 `OLLAMA_ORIGINS` 允许网页来源；Key 可以填 `ollama`，localhost 也允许空 Key。

**CORS 是现实约束**：浏览器必须能直连供应商且允许 `Authorization` 头。CodeTok 不提供代理服务器，不会把 Key 或请求转发到别处。浏览器直连失败时，请换支持 CORS 的供应商或使用本地 Ollama。

请求行为：

- 超时 60 秒，支持取消（`AbortController`）。
- 错误分类：401 鉴权、402 余额、429 限流、网络 / CORS、超时、400 / 404 / 5xx、JSON 解析失败等，错误信息给出下一步建议。
- 若带 JSON 模式收到 400，会去掉 `response_format` 再试一次。
- 为凑足用户要求的数量，候选重复 / 未通过校验时会自动补足，最多共 3 次模型调用（初始 + 2 轮补足）；补足只针对数量，不对 HTTP 失败自动重试。每次调用的 token 用量会累计。
- 生成前明确提示会使用你的 AI Key；生成记录只保存供应商名称、`baseUrlHost`、模型、参数、状态、数量、token 用量和截断后的错误摘要。
- 生成记录包含失败请求；`raw` 模型文本不落库。

### 输出校验（§5.3）

每张卡必须满足：恰好 4 个非空且互不相同的选项、`answerIndex` 0–3、代码非空且 ≤25 行 / ≤4000 字符、题干 5–200 字且不含“上文 / 上述 / 文中 / 该段 / 本段”、解析 ≥20 字、预测输出题必须有 `expectedOutput`。代码按语言走安全黑名单；生成时同时做（1）全局 `contentHash`、（2）同语言 + 同题干、（3）同语言 + 同代码、（4）本次生成批次内代码 / 题干去重。语言 / 主题 / 难度始终由调用方覆盖，不信任模型回显。

**不重复与补足**：提示词要求模型一次返回多于目标数量的候选，并强制 cards 之间代码、题干、考点不得重复；程序再按上述规则去重。若有效候选不足，会自动发起补足请求，并在提示中逐条列出本次已生成 / 已入库的题干和代码片段。最多 3 次模型调用；若仍不足，生成记录标为 `partial`，界面明确显示“只凑齐 X / N 张”，不会把重复题当作成功。Prompt 版本为 `codetok.gen.v2`。

## 学习算法与队列

- 新卡用 `createEmptyCard(now)`；复习用 `fsrs.repeat(card, now)`，评分 1–4 对应 Again / Hard / Good / Easy。
- 选答案即写入作答，自评后事务更新该记录和 `cards.srs` / `due`。
- 队列：`state !== New && due <= now` 的到期卡先来，按 `due` 升序；新卡后补，按创建时间**从新到旧**排序（让刚生成的题尽快出现），受每日新卡上限约束。
- 跳过：只写 `lastShownAt`，不改 `srs` / `due`；在跳过冷却时间内不再进入队列。
- 新卡上限使用 `attempts.wasNew` 统计当日已引入的新卡数。
- 指标：**首答正确率** = 新卡首次作答中的正确 / 作答；**记得率** = (Good + Easy) / 总复习。
- FSRS 的 `learningSteps` 也保存在 `srs` 中，保证 (re)learning 步骤连续。

## 本地数据

数据库名 `codetok`（Dexie version 1）：

```text
cards        id, due, language, topic, contentHash, source, starred, generationId, createdAt
attempts     id, cardId, at
generations  id, at, status
kv           key
```

- `cards` 包含题目、来源、`contentHash`、`due` 和 `srs`。
- `attempts` 每次选择答案一条，包含 `selectedIndex`、`correct`、`rating`、`wasNew`、`elapsedMs`。
- `generations` 每次 AI 请求一条（含失败）；只保存安全的元数据。
- `kv` 目前只用于自动导入标记等非敏感状态。

导出文件结构：

```json
{
  "app": "CodeTok",
  "schemaVersion": 1,
  "exportedAt": "2026-12-25T00:00:00.000Z",
  "cards": [],
  "attempts": [],
  "generations": []
}
```

**导出不包含 API Key / 密文、AI 配置或设置。** 导入会先做 Zod 校验，再按 `id` / `contentHash` 合并；损坏条目逐条跳过并计数；不会覆盖现有数据。备份中的回答记录在卡片因 `contentHash` 合并或 `id` 冲突而重映射时，会跟随映射到最终卡片 id。

### API Key 存储策略

- 默认在 `sessionStorage` 保存密文（关闭标签页即失效）；**不保存明文**。
- 加密算法 AES-GCM；网页版加密密钥是存放在 `codetok-secrets` IndexedDB 中、`extractable: false` 的 CryptoKey，无法被页面脚本导出。
- 用户主动勾选“记住在本机”后：网页版写 `localStorage` 密文，Android APK 写 Android Keystore 加密存储（AES-GCM）。
- API Key 本身不进入 IndexedDB、导出文件或日志；旧版 `<= 0.1.0` 的明文 Key 会在首次加载时迁移为密文并删除。
- 浏览器端加密不能防御 XSS、恶意扩展或已完全控制浏览器配置文件的攻击者；需要更强隔离时请用 Android APK（Keystore）或改为后端代理。
- “清空全部数据”只清题库 / 作答 / 生成记录，不清设置和 Key；需要移除 Key 时在设置中点击“清除”。
- 页面中所有 AI 错误信息会经过 Key 脱敏和 300 字截断。

## 项目结构

```text
codetok/
  app/                    layout + page + globals.css
  components/             CodeTokApp、FeedCard、FeedDeck、Library/Stats/Settings、
                          GenerateSheet、FilterSheet、EditCardSheet、Sheet、ConfirmDialog
  lib/
    schema.ts             类型、Zod schema、枚举与标签
    db.ts                 Dexie
    hash.ts               normalize / SHA-256 / questionKey
    cards.ts              编辑校验与保存
    settings.ts           设置（不含 API Key）
    api-key-store.ts      AES-GCM 密文存储 / 旧明文迁移 / Android Keystore 接入
    stats.ts              统计
    time.ts               本地日期 / 连续天数 / 热力图
    ai/                   client、prompt、validate、generate
    data/                 seed、backup、clear
    learning/             fsrs、queue
    native-export.ts      Web 下载 / Android 分享的备份导出
    secure-token.ts       Android Keystore 桥接
  public/
    data/codetok-seed.v1.json
    icons/
    manifest.webmanifest
    sw.js
  scripts/
    seed-src/             人工整理的题目源文件
    seed-lib.mjs          共享校验 / 哈希 / 运行时验证
    build-seed.mjs        生成预置题库
    generate-seed.mjs     AI 生成 seed（手工）
    generate-icons.mjs    由 SVG 生成 PNG 图标
    generate-android-assets.mjs  launcher 图标与 splash
    build-android.mjs     封装 arm64 aapt2 / Gradle 兼容处理
  android/                Capacitor Android 工程（com.codetok.app）
  tests/
    helpers.ts
    e2e/                  Playwright（mock AI）
  shots/                  功能截图
```

## 测试

```bash
npm run typecheck
npm test          # Vitest：100 个单元测试
npm run test:e2e  # Playwright：桌面 + 移动端
```

当前结果：

- `npm run typecheck` 通过
- `npm run build` 通过（静态导出）
- Vitest：**100 / 100 通过**
- Playwright：桌面 13 / 13、移动端 13 / 13 通过（mock AI，无真实 key）

E2E 覆盖：首次导入 seed、答题 / 解析 / 自评、刷新保留、跳过冷却、每日新卡上限、语言筛选、键盘操作、测试连接、mock 生成 5 题、401 失败与手动重试、非法 JSON 自动重试一次、候选重复时自动补足到 10 张不重复、缺口明确报告、未配置提示、API Key 会话密文与旧明文迁移、卡库收藏 / 暂停 / 编辑 / 删除、导出不含 Key / 密文、清空后导入恢复、重复导入不重复、请求只访问同源与 mock endpoint。

> 当前容器缺少 `/dev/shm`，Headless Chromium 无法启动，因此 Playwright 默认使用 Firefox。可安装 `npx playwright install firefox` 后直接运行。需要 Chromium 时：
>
> ```bash
> CODETOK_E2E_BROWSER=chromium npx playwright install chromium
> CODETOK_E2E_BROWSER=chromium npm run test:e2e
> ```
>
> E2E 中默认禁用 Service Worker（`serviceWorkers: "block"`），避免测试间缓存干扰；PWA 本身在真实浏览器中注册。

CI：仓库根目录的 `.github/workflows/ci.yml` 增加了独立的 `codetok` job，执行依赖安装、typecheck、单测、静态构建和 Playwright Firefox E2E。

## PWA 与部署

- 纯静态导出：`out/` 可直接部署到 GitHub Pages、Cloudflare Pages、Vercel 或任意静态服务器。
- 子路径部署：构建时设置 `NEXT_PUBLIC_BASE_PATH=/codetok`，seed、manifest、图标和 Service Worker 会跟随路径。
- Service Worker 缓存应用壳、从首页 HTML 发现的静态资源和 seed JSON；页面导航使用 network-first，确保线上更新能拿到新 HTML。AI 生成仍需联网。
- 如果更新了应用壳或 seed，调整 `public/sw.js` 里的缓存版本号 `codetok-shell-v3`，让浏览器清理旧缓存。
- GitHub Pages 项目页需要把 `NEXT_PUBLIC_BASE_PATH` 设为仓库名（带前导 `/`）。

## 验收清单（对照开发文档 §9.2）

- [x] 不配置 AI 也能用 seed 题库刷题
- [x] 选答案后立即显示对错，能展开解析
- [x] 自评后 `due` 更新；刷新页面后记录还在（重开浏览器依赖 IndexedDB 持久化）
- [x] 每日新卡上限生效；跳过不改排期
- [x] 配置 OpenAI-compatible 接口并能“测试连接”
- [x] 生成指定数量：校验、去重、自动补足；目标 10 张得到 10 张不重复，仍不足会明确报告而非拿重复题充数；失败时显示可读错误
- [x] 卡库可筛选、收藏、编辑、删除；暂停卡不再入队
- [x] 导出 JSON 不含 key；导入能合并且不产生重复
- [x] 页面不向除 AI endpoint 以外的外部地址发请求（E2E 断言）
- [x] 手机宽度下可用；键盘操作可用；静态构建可部署
- [x] 单元测试 + mock AI 的 E2E 全部通过
- [x] Android APK 可构建、可用 `liar` 发布签名，API Key 使用 Android Keystore 加密，旧明文 Key 自动迁移/清除

## 已知边界 / 未做

- **iOS**：未包含 Capacitor iOS 工程。
- **深层链接**：MVP 不做 `?lang=python` / `?view=review` 这类 query。
- **运行时执行 AI 代码**：MVP 不执行 AI 生成的代码；Go / Rust / C++ 的 seed 也主要靠人工复核。
- **后台自动补充新题**：文档中的可选能力，默认关闭，未实现定时/后台补齐；但一次用户显式触发的生成会在候选重复或不足时自动补足（最多 3 次模型调用），界面与生成记录会说明轮次和 token 用量。
- **AI 内容错误**：生成题会经过校验，但语义仍可能出错；请把 AI 当作练习辅助，遇到问题可以用卡片右上角“标记问题”并在卡库里编辑或删除。
- **Go / Rust / C++ 运行时验证**：当前环境没有对应编译器；生成脚本会提示需要人工复核。
- **跨设备同步**：没有后端，只能通过导出 / 导入 JSON 迁移。
- **`reviewed` 标记**：当前 seed 用 `source: "seed"` 和 `model: "seed-v1"` 标注来源，未在卡片上单独保存人工抽检字段。

## 与 GitTok / FlashTok 的关系

CodeTok 与 FlashTok 共享思路：OpenAI-compatible 客户端、BYOK 安全策略、FSRS 适配、整屏 Feed、导出 / 导入、静态部署。当前在工作区中作为独立 `codetok/` 工程开发，数据库名为 `codetok`，不与 `GitTok` / `FlashTok` 的数据混用。后续如需同仓共享，可以把客户端、FSRS 适配、备份等提取到 `packages/tok-core`。

## 许可

MIT，见 [LICENSE](LICENSE)。

