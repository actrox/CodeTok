# CodeTok 开发文档

> 版本：v0.1（MVP 设计稿）  
> 日期：2026-12-25  
> 一句话：像刷短视频一样刷代码理解题；题目里的代码片段可以由 AI 生成，所有卡片与学习记录保存在你本机的 IndexedDB 里。  
> 形态：纯静态 Web / PWA，无后端、无登录、无遥测；可打包 Android。  
> 关联文档：[FlashTok 开发文档](FlashTok-开发文档.md)

## 0. 一页结论

| 项目 | 决定 |
| --- | --- |
| 首屏 | 全屏卡片流，一屏一题，上下滑动切换 |
| 一张卡 | ≤25 行代码 + 一个问题 + 4 个选项 + 解析 |
| 内容来源 | ① 预置 seed 题库（构建期 AI 生成并抽检）② 运行时 BYOK 现场生成 |
| 学习闭环 | 选答案 → 看解析 → 自评（Again / Hard / Good / Easy）→ FSRS 排期 |
| 本地数据库 | IndexedDB（Dexie）：`cards` / `attempts` / `generations` / `kv` |
| AI 调用 | 浏览器直连用户配置的 OpenAI-compatible 接口（OpenAI / DeepSeek / OpenRouter / 本地 Ollama 等，需支持浏览器跨域） |
| 无服务器 | 没有 API 路由、没有数据库服务器、没有账号系统；静态托管即可 |
| 技术栈 | Next.js 16 静态导出 + React 19 + TypeScript + Dexie + ts-fsrs + Zod |
| 成本 | 托管 0 元；AI 用用户自己的 key 或本地模型；无数据库 / 域名强制费用 |
| MVP 完成定义 | 预置题可刷；答题记录落库；能配置 AI 生成 5 题；刷新后数据还在；能导出 / 导入备份 |

## 1. 产品定义

### 1.1 目标用户

- 想利用碎片时间保持代码手感的开发者 / 计算机学生；
- 不想正襟危坐刷 LeetCode，但愿意看 20 行代码、猜输出、看解析的人；
- 正在学某门语言（JS / TS / Python / Go / SQL / Rust），想通过“读代码”而不是“背语法”理解语义的人。

### 1.2 与相邻产品的区别

| 产品 | 它解决什么 | CodeTok 的不同 |
| --- | --- | --- |
| LeetCode | 写题、判题、排名 | 不写代码，考“读代码 + 推演”；没有判题服务器；卡片流 |
| Anki | 自己制卡、间隔复习 | 内容由 AI 批量供给；代码理解题特化；TikTok 式沉浸体验 |
| GitTok | 发现 GitHub 项目 | 聚焦代码语义，不依赖 GitHub 账号，内容可以无限生成 |
| 技术博客 / 短视频 | 讲解知识点 | 一屏一题、主动回答，不是被动观看 |

### 1.3 非目标（MVP 不做）

- 在线运行 / 判题、OJ 题库、竞赛排名；
- 账号、云同步、多人 PK、公共评论区；
- 视频 / 语音讲解（以后可加 TTS）；
- 抓取第三方题库（版权与稳定性都不可控）；
- 自动执行 AI 生成的代码（安全风险高，放到 M2 的可选能力里）。

### 1.4 设计原则

1. **先答再看**：卡片默认遮住答案，避免“刷过 = 学会”。
2. **本地优先**：断网也能复习已有卡片；数据可导出，不被应用锁定。
3. **内容可解释**：每题都有解析；用户能标记错题、修正错误。
4. **成本可控**：AI 调用由用户显式触发，有数量上限；不默认烧 key。
5. **一屏可读**：代码限制在 25 行以内，移动端优先，解析分层展开。

## 2. 核心体验

### 2.1 首屏 Feed

- 顶栏：CodeTok 标识、语言 / 主题筛选、生成按钮、设置。
- 一张卡从上到下：
  - 元信息：语言、主题、难度（1–3）、题型（预测输出 / 行为 / 找 bug / 复杂度）
  - 代码块：语法高亮、横向滚动；限制行数
  - 题干
  - 选项 A–D（大点击区域）
  - 答后：正确 / 错误反馈 → “看解析” → 自评区（忘了 / 模糊 / 会了 / 太简单）→ 下一题
  - 卡片角落：收藏星标、来源标记（AI / 预置）、报错入口
- 手势：
  - 上下整屏切换：优先用 CSS `scroll-snap`，比手写 touch 手势更稳；
  - 点选项与滑动互不冲突；桌面端用 ↑ / ↓ 或滚轮切题，1–4 选择，空格看解析；
  - 未作答滑走 = 跳过：**不改 FSRS 排期**，只记录 `lastShownAt`，一段时间内不再出现。
- 首次打开、没有配置 AI 时：直接展示预置 seed 卡片，并提示“配置 AI 后可生成更多”。

### 2.2 答题状态机

```text
idle ──选选项──▶ answered ──看解析/自评──▶ rated ──▶ next
  ▲                │
  └── 作答前可换选项 ┘（作答后锁定）
```

- 选选项后立即判对错（本地比较 `answerIndex`）。
- 自评按钮上显示下次复习间隔预览（用 fsrs 计算），点击后写 `attempts`、更新 `cards.srs`，自动进入下一题。
- 跳过：不写作答记录，不改排期，只记录 `lastShownAt`。
- 错题：可在卡库 / 统计中按“错误”筛选，用于针对性复习。

### 2.3 生成一组题

- 入口：顶栏“生成”，或今日队列刷完后的“再来一组”。
- 表单：语言、主题（可留空由 AI 自选）、难度、数量（1–10，默认 5）、题型偏好。
- 点击后：
  - 明确提示“本次调用会使用你配置的 AI key”；
  - 显示进度，可取消（`AbortController`）；
  - 成功后入库，并提示“入库 X 张，跳过重复 / 未通过校验 Y 张”；
  - 失败时显示可操作错误（鉴权 / 余额 / 限流 / 超时 / CORS / JSON 解析），提供手动重试；
  - **不自动重试**失败请求，避免重复扣费。
- 自动补充（可选，默认关闭）：当未刷卡片少于 3 张且 AI 已配置时，提示是否自动生成下一组；有每日 / 每会话上限。

### 2.4 今日队列、卡库与统计

- “今天”：到期复习数、新卡数、已复习数、首答正确率、连续天数。
- 队列规则：
  - 到期卡（`srs.state !== New && due <= now`）先来，按 `due` 升序；
  - 新卡（`srs.state === New`）后补，受每日新卡上限约束，默认 20；
  - 每天的新卡数记录在作答记录的 `wasNew` 字段里，便于统计。
- 队列刷完显示结束页，而不是无限滚：**想继续就生成一组新题**。这是有意的取舍——刷的目的是记住，不是无限滚动。
- 卡库：搜索、按语言 / 主题 / 状态筛选、收藏列表；可编辑题干 / 选项 / 解析、删除或暂停卡片。
- 统计：按语言 / 主题的正确率、最常错的标签、复习热力图（可选）。

### 2.5 设置

- AI 供应商：Base URL、Model、API Key、JSON 模式开关、测试连接。
  - Key 默认只存 `sessionStorage`（关闭标签页即失效）；
  - 用户主动勾选“记住在本机”后写 `localStorage`，并给出风险提示；
  - **不写入导出文件，不写日志，不发给除供应商外的任何地方**。
- 学习：每日新卡上限（默认 20）、默认题型、跳过冷却时间。
- 数据：导出 / 导入、查看存储占用、请求持久化存储、清空题库（二次确认）。
- 关于：版本、隐私说明（数据全部在本机；AI 请求直达用户选择的供应商）。

## 3. 信息架构与路由

- 单页应用：`app/page.tsx` 挂载 `<CodeTokApp />`，视图用 state / 底部 sheet 切换，避免路由切换丢失滚动位置。
- 主要视图：刷题 Feed、卡库、统计、设置；生成用底部 sheet；解析在卡片内展开。
- 深链：MVP 不做；后续可支持 `?lang=python`、`?view=review` 这类 query。
- 底部导航建议：刷 / 卡库 / 统计 / 设置（移动端）；桌面端可收起为侧边按钮。

## 4. 数据模型

### 4.1 TypeScript 定义

```ts
export type Language =
  | "javascript" | "typescript" | "python" | "go" | "sql" | "rust" | "java" | "cpp";

export type QuestionKind = "predict_output" | "behavior" | "bug" | "complexity";

export interface CodeCard {
  id: string;                    // crypto.randomUUID()
  language: Language;
  topic: string;
  kind: QuestionKind;
  difficulty: 1 | 2 | 3;         // 题目难度，和 FSRS 的 difficulty 分开
  code: string;
  question: string;
  options: [string, string, string, string];
  answerIndex: 0 | 1 | 2 | 3;
  explanation: string;           // 中文解析，60–300 字
  expectedOutput?: string;       // 仅预测输出题使用，便于种子阶段自动校验
  tags: string[];
  source: "seed" | "ai" | "manual";
  model?: string;
  generationId?: string;
  contentHash: string;           // 去重键
  createdAt: number;

  // FSRS：由于 IndexedDB 不擅长把 Date 当索引，日期统一用 epoch ms
  due: number;
  srs: {
    stability: number;
    difficulty: number;          // FSRS 内部难度
    elapsedDays: number;
    scheduledDays: number;
    reps: number;
    lapses: number;
    state: 0 | 1 | 2 | 3;        // New / Learning / Review / Relearning
    lastReview?: number;
  };

  starred?: boolean;
  suspended?: boolean;
  lastShownAt?: number;
  flagged?: boolean;             // 用户标记“这题有问题”
  editedAt?: number;
}

export interface Attempt {
  id: string;
  cardId: string;
  at: number;
  selectedIndex: number | null;
  correct: boolean | null;
  rating: 1 | 2 | 3 | 4;         // 1 Again / 2 Hard / 3 Good / 4 Easy
  wasNew: boolean;
  elapsedMs: number;
}

export interface GenerationRecord {
  id: string;
  at: number;
  provider: string;              // 只存名称，不存 key
  baseUrlHost: string;
  model: string;
  params: {
    language: Language;
    topic: string;
    difficulty: 1 | 2 | 3;
    count: number;
    kind: string;
  };
  status: "ok" | "partial" | "failed";
  cardIds: string[];
  promptVersion: string;         // 例如 codetok.gen.v1
  tokens?: { input?: number; output?: number };
  error?: string;               // 截断到 300 字，去掉敏感信息
}
```

### 4.2 Dexie schema

```ts
import Dexie, { type Table } from "dexie";

export class CodeTokDB extends Dexie {
  cards!: Table<CodeCard, string>;
  attempts!: Table<Attempt, string>;
  generations!: Table<GenerationRecord, string>;
  kv!: Table<{ key: string; value: unknown }, string>;

  constructor() {
    super("codetok");
    this.version(1).stores({
      cards: "id, due, language, topic, contentHash, source, starred, generationId, createdAt",
      attempts: "id, cardId, at",
      generations: "id, at, status",
      kv: "key",
    });
  }
}

export const db = new CodeTokDB();
```

界面里用 `useLiveQuery` 读列表 / 计数；写操作放进 `db.transaction("rw", ...)`，避免“卡片写入了但记录没写”。

### 4.3 ID、hash 与去重

- `id`：`crypto.randomUUID()`。
- `contentHash`：`SHA-256(language + "\n" + normalize(code) + "\n" + normalize(question))`。
  - `normalize`：CRLF → LF、去首尾空白、压缩连续空白。
  - 用 Web Crypto (`crypto.subtle.digest`)；仅在 HTTPS / localhost 下可用（部署必须是 HTTPS）。
- 去重：
  - 全库按 `contentHash` 精确去重，跨 seed / AI / 手动题都生效；
  - 生成时额外校验同语言 + 同题干（标准化后）重复；
  - 语义级去重（embedding）MVP 不做，成本与复杂度不划算。
- 哈希碰撞几乎不可能；若用户手动编辑代码，重新计算 `contentHash`。

### 4.4 预置 seed 题库

- 文件：`public/data/codetok-seed.v1.json`，形如 `{ version: 1, generatedAt, promptVersion, cards: [...] }`。
- 规模：约 80–120 张，常见语言各 10–20 张；体积目标 < 1 MB。
- 首次启动且 `cards` 为空时自动导入；设置里可手动“导入预置题库”，按 `contentHash` 幂等去重。
- 来源标注：`source: "seed"`、`model`、`promptVersion`；人工抽检过的题打 `reviewed` 标志（可在 seed JSON 里保留）。
- seed JSON 只保存题目源数据（代码、题干、选项、解析等），**不含 FSRS 调度字段**；导入时用 `createEmptyCard(now)` 补出 `due` / `srs`，再与用户已有卡片按 `contentHash` 去重。
- 生成脚本见 §5.4；seed 是“没 key 也能用”和“离线兜底”的关键。

### 4.5 记录与导出

- `attempts`：每次作答一条；`wasNew` 用于每日新卡统计。
- `generations`：每次 AI 请求一条，用于审计、清理与展示“生成记录”；失败也记录。
- 导出：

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

- **不含 API Key、不含设置里的供应商密钥**。
- 导入：Zod 校验 → 按 `id` / `contentHash` 合并 → `attempts` 按 `id` 去重 → 损坏条目跳过并给出数量。导入前提示“合并，不覆盖现有数据”。
- 存储：启动后请求 `navigator.storage.persist()`；设置里显示 `navigator.storage.estimate()`；界面提醒定期导出。

## 5. AI 出题系统

### 5.1 供应商适配

- 统一使用 OpenAI-compatible Chat Completions：`POST {baseUrl}/chat/completions`。
- 配置项：`baseUrl`、`apiKey`、`model`、`jsonMode`（是否发送 `response_format: { type: "json_object" }`）。
- 可接：OpenAI、DeepSeek、OpenRouter、硅基流动等兼容服务；本地 Ollama 用 `http://localhost:11434/v1`，key 可填 `ollama`（需设置 `OLLAMA_ORIGINS` 允许网页来源）。
- **CORS 是现实约束**：浏览器直连必须供应商允许跨域且允许 `Authorization` 头。上线前用实际供应商实测；不支持时给出明确提示，让用户换供应商或用本地 Ollama，**不要偷偷加代理服务器**。
- 请求超时 60 秒；支持 `AbortController`；错误分类：401 鉴权、402 余额、429 限流、网络 / CORS、JSON 解析失败。
- 不在任何日志、错误消息、导出文件中包含 key；错误信息只保留供应商返回的错误摘要。
- 若供应商不支持 `response_format`（返回 400），自动去掉该字段再试一次，或让用户在设置里关闭 JSON 模式。

### 5.2 Prompt v1

**System**

```text
你是资深软件工程师、代码阅读教练和出题人。请根据用户指定的编程语言、主题和难度，生成可直接展示在卡片流里的代码理解题。

硬性要求：
1. 只输出一个 JSON 对象，不要 Markdown 代码块，不要解释，不要前后缀：{"cards":[{...}]}。
2. cards 数量尽量等于 count；宁少勿滥。
3. 每张卡包含：kind、code、question、options、answerIndex、explanation、tags；预测输出题额外包含 expectedOutput。
4. code 必须是完整、可独立运行的片段，不超过 25 行；只使用该语言标准库；不要外部依赖、不要随机数、不要读取当前时间、不要网络或文件系统访问。
5. question 必须自包含、明确；如果问输出，输出必须唯一确定。
6. options 必须恰好 4 个互不相同的字符串，有且仅有一个正确答案；干扰项要合理但明确错误。answerIndex 是 0–3 的整数。
7. explanation 用中文，60–200 字，说明为什么是正确答案，以及关键坑点。
8. 一题只考一个知识点；不要出“以下说法哪个正确”这类模糊题，不要考冷门语法细节。
9. 禁止生成恶意代码、破坏性命令、扫描 / 攻击代码、绕过授权的内容。
10. 输出前在内部自行推演代码，确认代码、正确答案与 expectedOutput 一致。

确定性补充规则（预测输出题必须遵守）：
- JavaScript / TypeScript：不要依赖 Date、Math.random、定时器执行顺序、Intl / toLocaleString、网络；异步题除非顺序完全确定，否则不要出。
- Python：不要依赖 set 迭代顺序、hash 随机化、时间、随机数；需要顺序时用 sorted。
- Go / Rust：不要出依赖 map 遍历顺序的输出题。
- SQL：明确方言（默认 SQLite），结果必须有 ORDER BY 才问顺序；不要出未定义排序。
- 避免浮点精度争议、环境相关编码、依赖未指定版本的第三方库。
```

**User**

```text
语言：{language}
主题：{topic}
难度：{difficulty}（1 简单 / 2 中等 / 3 较难）
数量：{count}
题型偏好：{kind}（mixed 表示混合）
最近出过的题目（避免重复，可为空）：
- ...
```

**期望输出**

```json
{
  "cards": [
    {
      "kind": "predict_output",
      "code": "const fns = [];\nfor (var i = 0; i < 3; i++) {\n  fns.push(() => i);\n}\nconsole.log(fns.map((f) => f()).join(\" \"));",
      "question": "这段代码会输出什么？",
      "options": ["0 1 2", "3 3 3", "1 2 3", "抛出 ReferenceError"],
      "answerIndex": 1,
      "explanation": "var 是函数作用域，三个箭头函数共享同一个 i。循环结束时 i 为 3，所以输出 3 3 3。若把 var 改成 let，每次迭代会创建独立绑定，输出 0 1 2。",
      "expectedOutput": "3 3 3",
      "tags": ["var", "闭包", "事件循环"],
      "difficulty": 2
    }
  ]
}
```

> 语言、主题、难度由调用方覆盖成用户请求值，不完全信任模型回显。

### 5.3 校验与质量门

解析：

1. 去掉可能的 ```json 围栏；取第一个 `{` 到最后一个 `}`；
2. `JSON.parse`；
3. Zod 结构校验；
4. 逐张卡做语义校验；
5. 通过才写库。

硬性校验：

- `options` 长度 = 4，去重后仍为 4；`answerIndex` 为 0–3 的整数；
- `code` 非空、≤ 25 行、≤ 4,000 字符；`question` 5–200 字；`explanation` ≥ 20 字；
- `kind` 在枚举内；`predict_output` 必须有 `expectedOutput`；
- `question` 不得包含“上文 / 上述 / 文中 / 该段 / 本段”这类依赖上下文的指代（生成卡片会脱离原文）；
- 代码安全：按语言做黑名单（如 JS 的 `child_process` / `eval(` / `fetch(` / `Math.random` / `Date.now`，Python 的 `subprocess` / `os.system` / `eval(` / `open(` / `random`，Go 的 `rand.` / `time.Now` / `os/exec`），预测输出题命中则拒绝；
  - 黑名单只能挡住明显问题，不是安全执行沙箱；MVP 不执行 AI 代码。
- 去重：`contentHash` 全局 + 同语言 / 同题干标准化重复。

处理策略：

- 允许部分成功：通过校验的卡片入库，未通过的丢弃并统计原因；
- 若 0 张通过，整次生成记为 `failed`，界面给“重试 / 换模型 / 放宽难度”的建议；
- 解析失败自动重试一次（附带“只输出合法 JSON”的修正提示）；仍失败则报错，**不无限重试**；
- 生成记录保存 `status`、数量、错误摘要；raw 文本可选保存截断版，默认不存，节省空间。

### 5.4 Seed 生成脚本

- 位置：`scripts/generate-seed.mjs`。
- 环境变量：`AI_BASE_URL`、`AI_API_KEY`、`AI_MODEL`（不提交到仓库）。
- 流程：
  1. 读取主题清单（JS 闭包 / 原型 / 事件循环 / Python 可变默认参数 / Go 切片 / SQL join / 复杂度……）；
  2. 每主题调用 1–2 次，生成 5–10 张；
  3. 走 §5.3 校验；
  4. **JS 预测输出题用 `node:vm` 执行验证**（设置超时，禁用网络与文件访问），比对 `expectedOutput`；不一致则丢弃；注意 `vm` 不是严格安全沙箱，只用于本地构建期对 AI 种子题做辅助验证，不用于运行时执行用户输入；
  5. 去重、人工抽检、写入 `public/data/codetok-seed.v1.json`；
  6. 记录 `model`、`promptVersion`、`generatedAt`。
- 不在 CI 中用真实 key 自动生成；需要更新 seed 时手工运行。
- 也可用本地 Ollama 生成，成本为 0，质量靠抽检。

可选（M2）：运行时自动校验 JS 题——用 QuickJS WASM 或 sandboxed iframe 执行，答案不符则标记。MVP 不做，避免把不可信代码执行引入主页面。

### 5.5 成本与限额

- 数量上限 10 张 / 次；`max_tokens` 按数量设置（5 张约 2,000–3,000）；温度 0.4–0.6。
- 单组 5 张的 token 用量通常在几千以内；按所选模型计费，廉价模型通常是几角以内；本地模型为 0。以供应商账单为准。
- 去重 + 校验拦截可以减少无效花费；失败请求不自动重试；生成记录缓存可显示“最近生成”。
- 可选的“自动补充”默认关闭，并有每日 / 每会话上限。

### 5.6 安全与隐私

- API Key：默认 `sessionStorage`；可选持久化；不进入 DB、不进入导出、不写日志。Android 版可复用 GitTok 的 Android Keystore 加密存储思路。
- 渲染：代码按纯文本 / 高亮组件渲染，不执行；解析用安全 Markdown（`react-markdown` + `rehype-sanitize`，禁用 raw HTML）。
- Prompt 注入：CodeTok 不读取外部文档，注入面很小；仍保留 system prompt 约束与输出校验。
- 内容安全：约束不生成恶意代码；公开部署时仍需注意滥用与内容合规。
- 供应商条款：生成内容的使用限制、是否允许缓存 / 展示，以供应商 Terms 为准。

## 6. 学习算法（FSRS）

- 用 `ts-fsrs`；新卡用 `createEmptyCard(now)`；复习时用 `fsrs.repeat(card, now)` 得到四个评分对应的新卡。
- 评分映射：1 Again / 2 Hard / 3 Good / 4 Easy；每次评分更新 `due`、`stability`、`difficulty` 等字段并写 `attempts`。
- 自评按钮显示下次间隔（例如“<10 分钟”“1 天”），帮助用户理解评分。
- 队列：
  - 到期卡：`state !== New && due <= now && !suspended`，按 due 升序；
  - 新卡：`state === New && !suspended`，受每日新卡上限与语言筛选约束；
  - 先到期后新卡；跳过不改变排期，只更新 `lastShownAt`。
- 新卡上限用 `attempts.wasNew` 统计当日已引入的新卡数。
- 指标：首答正确率 = 正确 / 作答；记得率 = (Good + Easy) / 总复习；不要只展示“刷了多少张”。

## 7. 技术架构

### 7.1 技术选型

| 层 | 选型 | 说明 |
| --- | --- | --- |
| 应用框架 | Next.js 16，`output: "export"` | 与 GitTok 一致；无 API 路由 |
| UI | React 19 + TypeScript | 函数组件 + hooks |
| 本地数据库 | Dexie（IndexedDB） | 事务、索引、`useLiveQuery` |
| 间隔复习 | ts-fsrs | 开源 FSRS 实现 |
| 校验 | Zod | AI 输出与导入文件校验 |
| Markdown | react-markdown + remark-gfm + rehype-sanitize | 解析展示 |
| 代码高亮 | Prism 或 Shiki，按需加载 | 只注册所需语言 |
| 测试 | Vitest + Playwright | 单元测试 + E2E（mock AI） |
| 部署 | GitHub Pages / Cloudflare Pages / Vercel | 纯静态 |
| Android | Capacitor（可选） | 复用 GitTok 的打包经验 |

> Next.js 不是必须的；如果更偏好纯 SPA，可用 Vite + React。本文为与 GitTok 保持一致，按 Next.js 写。

建议依赖（Node.js 24+，与本工作区现有 GitTok 工程一致）：

```bash
npm i dexie dexie-react-hooks ts-fsrs zod react-markdown remark-gfm rehype-sanitize
# 代码高亮二选一：prism-react-renderer 或 shiki（按需加载语言）
npm i -D vitest @playwright/test
```

### 7.2 目录结构（建议）

```text
codetok/
  app/
    page.tsx
    layout.tsx
    globals.css
  components/
    CodeTokApp.tsx          # 视图状态、队列、导航
    FeedCard.tsx            # 单张题卡
    CodeBlock.tsx           # 高亮代码
    AnswerOptions.tsx       # 选项与判题
    RatingButtons.tsx       # 自评与间隔预览
    GenerateSheet.tsx       # 生成表单与进度
    LibrarySheet.tsx        # 卡库
    StatsSheet.tsx          # 统计
    SettingsSheet.tsx       # 设置 / 导出 / 导入
  lib/
    db.ts                   # Dexie 实例
    schema.ts               # 类型 + Zod
    hash.ts                 # SHA-256 / normalize
    ai/
      client.ts             # OpenAI-compatible 请求
      prompt.ts             # prompt v1
      generate.ts           # 生成、校验、入库
      validate.ts           # 质量门
    learning/
      fsrs.ts               # ts-fsrs 适配
      queue.ts              # 今日队列
    data/
      seed.ts               # seed 导入
      backup.ts             # 导出 / 导入
  public/
    data/codetok-seed.v1.json
  scripts/
    generate-seed.mjs
  tests/
```

### 7.3 AI 请求片段

```ts
async function chatJson(req: {
  baseUrl: string;
  apiKey: string;
  model: string;
  messages: { role: "system" | "user"; content: string }[];
  jsonMode: boolean;
  signal?: AbortSignal;
}): Promise<unknown> {
  const res = await fetch(`${req.baseUrl.replace(/\/$/, "")}/chat/completions`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${req.apiKey}`,
    },
    body: JSON.stringify({
      model: req.model,
      messages: req.messages,
      temperature: 0.45,
      ...(req.jsonMode ? { response_format: { type: "json_object" } } : {}),
    }),
    signal: req.signal,
  });

  if (!res.ok) throw await toProviderError(res); // 401/402/429/其他，不含 key
  const data = await res.json();
  const content = data?.choices?.[0]?.message?.content;
  if (typeof content !== "string") throw new Error("供应商响应里没有文本内容");
  return JSON.parse(stripFence(content));
}
```

### 7.4 本地持久化与离线

- 数据库只在浏览器本地；刷新后从 IndexedDB 恢复。
- 启动时调用 `navigator.storage.persist()` 降低被清空概率；设置里引导导出备份。
- PWA 可选：最小 service worker 缓存 app shell 与 seed；AI 生成仍需联网。
- 无后端 → 无法跨设备同步；用导出 / 导入 JSON 作为迁移手段。

### 7.5 可选 Android

- Capacitor 封装同一静态页面，思路与 GitTok 一致。
- API Key 若在 Android 上持久化，使用 Keystore 加密插件（参考 GitTok 的 `SecureTokenPlugin`）。
- 需测试 WebView 下的 IndexedDB 容量、文件导入导出、CORS 行为。

## 8. 非功能需求

- **性能**：首屏不被高亮库拖慢（按需加载）；Feed 只渲染当前与相邻卡片；交互反馈 < 100ms；静态导出体积可控。
- **可访问性**：选项用真实 `button`；判题结果用 `aria-live`；支持键盘；对比度达标；尊重 `prefers-reduced-motion`。
- **移动端**：`100dvh`、safe-area、触控目标 ≥ 44px；避免 hover-only 操作。
- **离线**：已下载 / 已生成的卡片可离线复习；生成需要网络。
- **错误体验**：错误信息要告诉用户下一步（换 key / 换模型 / 检查 CORS / 稍后重试）。
- **隐私**：无 telemetry；不收集用户身份；AI 请求只发往用户配置的 endpoint。

## 9. 开发计划与验收

### 9.1 阶段（1 名开发者 + AI 辅助的粗估）

| 阶段 | 内容 | 估时 |
| --- | --- | --- |
| P0 | 工程初始化、Dexie schema、seed 导入、Feed + 选项 + 解析、作答记录 | 0.5–1 天 |
| P1 | AI 设置、OpenAI-compatible 客户端、prompt、校验、生成入库 + 生成记录 | 1–2 天 |
| P2 | FSRS 队列、卡库、统计、导出 / 导入、错误处理 | 1–2 天 |
| P3 | PWA、E2E、部署、可访问性打磨；Android 可选 | 0.5–1 天 |

### 9.2 验收清单

- [ ] 不配置 AI 也能用 seed 题库刷题；
- [ ] 选答案后立即显示对错，能展开解析；
- [ ] 自评后 `due` 更新；刷新页面 / 重开浏览器后记录还在；
- [ ] 每日新卡上限生效；跳过不改排期；
- [ ] 配置 OpenAI-compatible 接口并能“测试连接”；
- [ ] 生成 5 题：校验、去重、入库成功；失败时显示可读错误；
- [ ] 卡库可筛选、收藏、编辑、删除；暂停卡不再入队；
- [ ] 导出 JSON 不含 key；导入能合并且不产生重复；
- [ ] 页面不向除 AI endpoint 以外的任何地方发请求；
- [ ] 手机宽度下可用；键盘操作可用；静态构建可部署；
- [ ] 单元测试 + mock AI 的 E2E 全部通过。

## 10. 测试计划

### 10.1 单元测试（Vitest）

- `normalize` / `contentHash`：空白、换行、大小写策略固定；
- AI 输出解析：围栏、前后废话、非法 JSON、部分合法；
- Zod 校验与质量门：选项重复、索引越界、代码超长、黑名单、上下文指代；
- 去重：seed / AI / 手动跨来源；
- FSRS 适配：新卡、四个评分、日期序列化；
- 队列：到期优先、新卡上限、语言筛选、跳过；
- 导出 / 导入：版本校验、合并、损坏数据跳过、key 不出现。

### 10.2 E2E（Playwright，mock AI）

- 首次打开 → seed 卡片可见 → 选答案 → 看解析 → 自评 → 下一题；
- 生成流程：填表 → mock 返回 5 张 → 入库 → 从队列可见；
- 生成失败：mock 401 / 非法 JSON → 展示错误、不崩溃；
- 刷新后记录保留；导出后导入到空库；暂停 / 删除卡片；
- 键盘操作与移动端视口；
- 断言网络请求只发往 mock endpoint。

### 10.3 手工 AI 质量检查

- 每种语言 × 各难度生成 5 题，人工核对代码、输出、选项与解析；
- 检查确定性（有随机的题是否被拒绝）；
- 失败兜底：无效 key、无余额、超时、供应商不支持 JSON mode；
- 本地 Ollama 跑通一次，确认 CORS 配置。

## 11. 风险与对策

| 风险 | 影响 | 对策 |
| --- | --- | --- |
| AI 生成的代码 / 答案错误 | 学错知识 | 严格 prompt + 校验；seed 抽检；JS 种子用 vm 验证；用户可编辑 / 标记；不把 AI 当权威 |
| 浏览器直连被 CORS 拦 | 生成不可用 | 上线前实测供应商；支持 Ollama；错误提示清晰；不偷偷加代理 |
| API key 泄露 | 费用损失 | 默认 sessionStorage；不写日志 / 导出；XSS 防护；Android 用 Keystore |
| 供应商不支持 JSON mode | 解析失败 | 开关 + 400 自动降级重试；提示词要求纯 JSON |
| IndexedDB 被清空 | 学习记录丢失 | `persist()` + 导出提醒 + 导入功能 |
| 题目重复 / 低质量 | 体验差 | 哈希去重、数量限制、质量门、用户反馈、换主题 |
| AI 费用失控 | 意外账单 | 显式触发、数量上限、不自动重试、记录 token、本地模型为 0 |
| 高亮库拖慢首屏 | 体验差 | 按需加载、懒渲染、限制代码行数 |
| 孩子 / 学习者把 AI 答案当真理 | 误导 | 标注 AI 生成、展示解析与确定性、鼓励运行验证、可报告问题 |
| 名称 / 上架重名 | 发布受阻 | “CodeTok”先作为工作名，发布前查重 |

## 12. 待确认

1. 默认 AI 供应商与模型？是否内置“推荐配置”（不内置 key）？
2. 是否默认“记住 key”？还是每次会话手动填？
3. 首批支持的语言：JS / TS / Python / Go / SQL 是否够？Rust / Java / C++ 是否进 MVP？
4. seed 题库的规模与语言比例？
5. 是否在 M2 加“本地运行 JS”验证？用 QuickJS 还是 sandboxed iframe？
6. 是否要 Android APK？是否复用 GitTok 的 Capacitor 工程做法？
7. 名字是否定这个？“CodeTok”与现有项目是否重名需查。

## 附录 A：seed 卡片示例

```json
{
  "id": "seed-js-var-timeout",
  "language": "javascript",
  "topic": "事件循环",
  "kind": "predict_output",
  "difficulty": 2,
  "code": "const fns = [];\nfor (var i = 0; i < 3; i++) {\n  fns.push(() => i);\n}\nconsole.log(fns.map((f) => f()).join(\" \"));",
  "question": "这段代码会输出什么？",
  "options": ["0 1 2", "3 3 3", "1 2 3", "抛出 ReferenceError"],
  "answerIndex": 1,
  "explanation": "var 是函数作用域，三个箭头函数共享同一个 i。循环结束时 i 为 3，所以输出 3 3 3。若把 var 改成 let，每次迭代会创建独立绑定，输出 0 1 2。",
  "expectedOutput": "3 3 3",
  "tags": ["var", "闭包", "事件循环"],
  "source": "seed",
  "model": "seed-v1",
  "contentHash": "<脚本生成>",
  "createdAt": 0
}
```

> seed 文件里的 `contentHash` 由生成脚本计算；`createdAt` 为脚本运行时间。此处的 id 仅为示例。

## 附录 B：与 FlashTok 的关系

- 两者共享：OpenAI-compatible 客户端、BYOK 安全策略、FSRS 适配、整屏滑动 Feed、导出 / 导入思路、静态部署方式。
- 不同：CodeTok 是“AI 生成 + 代码题”，FlashTok 是“用户资料 → 出卡”。数据库分开（`codetok` / `flashtok`），便于独立部署。
- 若同仓开发，建议把以上共享部分抽成 `packages/tok-core`；MVP 也可以先复制代码，稳定后再抽。
