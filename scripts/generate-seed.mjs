#!/usr/bin/env node
/**
 * Generate a seed deck with an OpenAI-compatible model. This is the manual
 * update path described in §5.4 of the design doc; it is never run by CI with a
 * real key.
 *
 * Required env:
 *   AI_BASE_URL   e.g. https://api.deepseek.com/v1
 *   AI_API_KEY    provider key (or "ollama" for a local Ollama)
 *   AI_MODEL      e.g. deepseek-chat
 * Optional env:
 *   AI_JSON_MODE  "false" to skip response_format (default true)
 *   AI_COUNT      cards per call, 5–10 (default 5)
 *   AI_DIFFICULTY 1–3 (default 2)
 *
 * Examples:
 *   npm run seed:generate
 *   npm run seed:generate -- --language javascript --topic 闭包 --count 5
 *   npm run seed:generate -- --output public/data/codetok-seed.v1.json
 *   npm run seed:generate -- --dry-run
 *
 * Without --language / --topic, the built-in topic list is used. Output
 * defaults to public/data/codetok-seed.v1.json (same file the app reads), so
 * this script overwrites the bundled deck when not run with --dry-run. Keep the
 * hand-reviewed deck under scripts/seed-src (rebuild with npm run seed:build)
 * and review AI output before using it.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  contentHash,
  normalize,
  questionKey,
  validateCard,
  verifyRuntime,
} from "./seed-lib.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const DEFAULT_OUTPUT = join(ROOT, "public", "data", "codetok-seed.v1.json");
const PROMPT_VERSION = "codetok.seed.ai.v1";
const REQUEST_TIMEOUT_MS = 60_000;

const SYSTEM_PROMPT = `你是资深软件工程师、代码阅读教练和出题人。请根据用户指定的编程语言、主题和难度，生成可直接展示在卡片流里的代码理解题。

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
- 避免浮点精度争议、环境相关编码、依赖未指定版本的第三方库。`;

const CORRECTION_PROMPT =
  "上一次输出无法解析为合法 JSON。请修正：只输出一个 JSON 对象，结构为 {\"cards\":[...]}，不要 Markdown 代码块、解释或任何前后缀。保持题目内容与要求不变。";

const DEFAULT_TOPICS = [
  { language: "javascript", topic: "闭包" },
  { language: "javascript", topic: "事件循环" },
  { language: "typescript", topic: "类型收窄" },
  { language: "typescript", topic: "泛型" },
  { language: "python", topic: "可变默认参数" },
  { language: "python", topic: "生成器" },
  { language: "go", topic: "切片" },
  { language: "go", topic: "defer" },
  { language: "sql", topic: "JOIN" },
  { language: "sql", topic: "窗口函数" },
  { language: "rust", topic: "所有权" },
  { language: "rust", topic: "迭代器" },
  { language: "java", topic: "字符串" },
  { language: "java", topic: "泛型" },
  { language: "cpp", topic: "指针与引用" },
  { language: "cpp", topic: "移动语义" },
];

const LANGUAGE_LABELS = {
  javascript: "JavaScript",
  typescript: "TypeScript",
  python: "Python",
  go: "Go",
  sql: "SQL",
  rust: "Rust",
  java: "Java",
  cpp: "C++",
};
const DIFFICULTY_LABELS = { 1: "简单", 2: "中等", 3: "较难" };
const SUPPORTED_LANGUAGES = new Set(Object.keys(LANGUAGE_LABELS));

function parseArgs(argv) {
  const args = {
    language: "",
    topic: "",
    count: Number(process.env.AI_COUNT || 5),
    difficulty: Number(process.env.AI_DIFFICULTY || 2),
    output: DEFAULT_OUTPUT,
    dryRun: false,
    help: false,
  };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--help" || arg === "-h") args.help = true;
    else if (arg === "--dry-run") args.dryRun = true;
    else if (arg === "--language") args.language = argv[++i] ?? "";
    else if (arg === "--topic") args.topic = argv[++i] ?? "";
    else if (arg === "--count") args.count = Number(argv[++i]);
    else if (arg === "--difficulty") args.difficulty = Number(argv[++i]);
    else if (arg === "--output") args.output = resolve(argv[++i] ?? DEFAULT_OUTPUT);
    else if (arg === "--all") {
      // default behavior; accepted for explicitness
    } else if (arg.startsWith("--")) {
      throw new Error(`未知参数：${arg}`);
    }
  }
  args.count = Math.max(5, Math.min(10, Math.round(args.count) || 5));
  args.difficulty = Math.max(1, Math.min(3, Math.round(args.difficulty) || 2));
  return args;
}

function printHelp() {
  console.log(`用法：AI_BASE_URL=... AI_API_KEY=... AI_MODEL=... node scripts/generate-seed.mjs [选项]

选项：
  --language <id>       只生成某个语言（javascript/typescript/python/go/sql/rust/java/cpp）
  --topic <主题>        只生成某个主题；通常与 --language 一起使用
  --count <5-10>        每次请求生成的数量（默认 5）
  --difficulty <1-3>    题目难度（默认 2）
  --output <路径>       输出文件（默认 public/data/codetok-seed.v1.json）
  --dry-run             校验但不覆盖文件
  --all                 使用内置主题清单（默认行为）
  --help                显示本帮助

环境变量：AI_BASE_URL、AI_API_KEY、AI_MODEL、AI_JSON_MODE、AI_COUNT、AI_DIFFICULTY。
未提供 --language/--topic 时使用内置主题清单，每个主题调用 1 次；有效题不足 5 张时再调用 1 次。
`);
}

function userPrompt({ language, topic, difficulty, count, recentQuestions }) {
  const lines = [
    `语言：${LANGUAGE_LABELS[language]}（${language}）`,
    `主题：${topic}`,
    `难度：${difficulty}（${DIFFICULTY_LABELS[difficulty]}）`,
    `数量：${count}`,
    "题型偏好：mixed（混合）",
    "最近出过的题目（避免重复，可为空）：",
  ];
  const recent = recentQuestions
    .map((question) => question.trim())
    .filter(Boolean)
    .slice(0, 12);
  if (recent.length === 0) lines.push("- （无）");
  else for (const question of recent) lines.push(`- ${question.slice(0, 120)}`);
  lines.push("只输出 JSON 对象。");
  return lines.join("\n");
}

function stripJsonFence(text) {
  let value = text.trim();
  value = value.replace(/^```(?:json|JSON)?\s*/i, "").replace(/\s*```$/i, "").trim();
  const start = value.indexOf("{");
  const end = value.lastIndexOf("}");
  if (start >= 0 && end > start) value = value.slice(start, end + 1);
  return value.trim();
}

function parseEnvelope(text) {
  const stripped = stripJsonFence(text);
  if (!stripped) throw new Error("模型返回空内容，无法解析 JSON。");
  let data;
  try {
    data = JSON.parse(stripped);
  } catch {
    throw new Error("模型返回的不是合法 JSON。");
  }
  if (!data || typeof data !== "object" || !Array.isArray(data.cards)) {
    throw new Error("模型返回的 JSON 缺少 cards 数组。");
  }
  return data.cards;
}

function sanitize(text, apiKey) {
  let value = text;
  if (apiKey) value = value.split(apiKey).join("***");
  value = value.replace(/Bearer\s+[A-Za-z0-9._~+/=-]+/gi, "Bearer ***");
  return value.replace(/\s+/g, " ").trim().slice(0, 400);
}

function chatEndpoint(baseUrl) {
  const trimmed = baseUrl.trim().replace(/\/+$/, "");
  return trimmed.endsWith("/chat/completions")
    ? trimmed
    : `${trimmed}/chat/completions`;
}

async function requestChat({
  baseUrl,
  apiKey,
  model,
  messages,
  jsonMode,
  maxTokens,
}) {
  const url = chatEndpoint(baseUrl);
  const body = {
    model,
    messages,
    temperature: 0.5,
    max_tokens: maxTokens,
    stream: false,
  };
  if (jsonMode) body.response_format = { type: "json_object" };

  const attempt = async (withJsonMode) => {
    const payload = { ...body };
    if (withJsonMode) payload.response_format = { type: "json_object" };
    else delete payload.response_format;

    let response;
    try {
      response = await fetch(url, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
    } catch (error) {
      if (error?.name === "TimeoutError" || error?.name === "AbortError") {
        throw new Error("请求超时（60 秒），请检查网络或换更快的模型。");
      }
      throw new Error(
        "无法连接供应商：可能是网络问题，或供应商不允许浏览器/命令行跨域。",
      );
    }

    if (!response.ok) {
      let detail = "";
      try {
        const text = await response.text();
        try {
          const data = JSON.parse(text);
          detail =
            typeof data?.error === "string"
              ? data.error
              : data?.error?.message ?? data?.message ?? text;
        } catch {
          detail = text;
        }
      } catch {
        // ignore
      }
      const error = new Error(
        `HTTP ${response.status}：${sanitize(String(detail || ""), apiKey)}`,
      );
      error.status = response.status;
      throw error;
    }

    let data;
    try {
      data = await response.json();
    } catch {
      throw new Error("供应商响应不是合法 JSON。");
    }
    const content = data?.choices?.[0]?.message?.content;
    if (typeof content !== "string" || !content.trim()) {
      throw new Error("供应商响应里没有文本内容。");
    }
    return content;
  };

  if (jsonMode) {
    try {
      return await attempt(true);
    } catch (error) {
      if (error?.status === 400) return attempt(false);
      throw error;
    }
  }
  return attempt(false);
}

async function requestCards(settings, params, messages) {
  const chat = (nextMessages) =>
    requestChat({
      baseUrl: settings.baseUrl,
      apiKey: settings.apiKey,
      model: settings.model,
      messages: nextMessages,
      jsonMode: settings.jsonMode,
      maxTokens: Math.min(4000, Math.max(800, params.count * 600)),
    });

  let content = await chat(messages);
  try {
    return parseEnvelope(content);
  } catch (error) {
    if (settings.signal?.aborted) throw error;
    console.error(`  ${error.message} 正在自动修正重试一次…`);
    const corrected = [
      ...messages,
      { role: "assistant", content: String(content).slice(0, 6000) },
      { role: "user", content: CORRECTION_PROMPT },
    ];
    content = await chat(corrected);
    return parseEnvelope(content);
  }
}

function toCandidate(raw, language, topic, difficulty) {
  if (typeof raw !== "object" || raw === null) {
    return { errors: ["卡片不是对象"], candidate: null };
  }
  const candidate = {
    id: `seed-ai-${language}-candidate`,
    language,
    topic,
    kind: raw.kind,
    difficulty,
    code: raw.code,
    question: raw.question,
    options: raw.options,
    answerIndex: raw.answerIndex,
    explanation: raw.explanation,
    ...(raw.expectedOutput !== undefined ? { expectedOutput: raw.expectedOutput } : {}),
    tags: raw.tags,
  };
  const errors = [];
  validateCard(candidate, language, errors);
  if (errors.length > 0) return { errors, candidate: null };
  const hash = contentHash(candidate);
  candidate.id = `seed-ai-${language}-${hash.slice(0, 12)}`;
  return { errors: [], candidate, hash };
}

function parseTopicSelection(args) {
  if (args.language && !SUPPORTED_LANGUAGES.has(args.language)) {
    throw new Error(`不支持的语言：${args.language}`);
  }
  if (args.topic) {
    if (args.language) return [{ language: args.language, topic: args.topic }];
    const matches = DEFAULT_TOPICS.filter((item) => item.topic === args.topic);
    if (matches.length === 1) return matches;
    throw new Error("指定 --topic 时请同时给出 --language，或使用内置主题。");
  }
  if (args.language) {
    return DEFAULT_TOPICS.filter((item) => item.language === args.language);
  }
  return DEFAULT_TOPICS;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.help) {
    printHelp();
    return;
  }

  const baseUrl = process.env.AI_BASE_URL?.trim() ?? "";
  const apiKey = process.env.AI_API_KEY?.trim() ?? "";
  const model = process.env.AI_MODEL?.trim() ?? "";
  if (!baseUrl || !apiKey || !model) {
    console.error(
      "缺少环境变量：AI_BASE_URL、AI_API_KEY、AI_MODEL。请参考 .env.example；本脚本不会在 CI 中自动运行。",
    );
    process.exitCode = 1;
    return;
  }
  const jsonMode = process.env.AI_JSON_MODE !== "false";
  const topics = parseTopicSelection(args);
  if (topics.length === 0) throw new Error("没有可生成的主题。");

  console.log(
    `模型：${model} · ${baseUrl} · JSON mode ${jsonMode ? "on" : "off"} · 每个主题目标 ${args.count} 张`,
  );
  console.log(`主题数：${topics.length}；每主题最多 2 次请求；输出：${relative(process.cwd(), args.output) || args.output}`);
  if (!args.dryRun) {
    console.log("注意：该脚本会覆盖输出文件。建议先保留手检题库（scripts/seed-src）并人工复核生成结果。");
  }

  const accepted = [];
  const hashes = new Set();
  const questions = new Set();
  const stats = { raw: 0, invalid: 0, duplicates: 0, generated: 0 };

  for (const { language, topic } of topics) {
    const recentQuestions = accepted
      .filter((card) => card.language === language)
      .map((card) => card.question)
      .slice(-12);
    const messages = [
      { role: "system", content: SYSTEM_PROMPT },
      {
        role: "user",
        content: userPrompt({
          language,
          topic,
          difficulty: args.difficulty,
          count: args.count,
          recentQuestions,
        }),
      },
    ];
    const settings = { baseUrl, apiKey, model, jsonMode };
    const validForTopic = [];

    for (let call = 0; call < 2; call += 1) {
      let rawCards;
      try {
        rawCards = await requestCards(settings, {
          language,
          topic,
          difficulty: args.difficulty,
          count: args.count,
        }, messages);
      } catch (error) {
        console.error(`生成失败（${language} / ${topic}）：${sanitize(error.message, apiKey)}`);
        process.exitCode = 1;
        return;
      }
      stats.raw += rawCards.length;
      for (const raw of rawCards) {
        const { errors, candidate, hash } = toCandidate(
          raw,
          language,
          topic,
          args.difficulty,
        );
        if (!candidate || !hash) {
          stats.invalid += 1;
          console.error(`  - 丢弃一张未通过校验的题：${errors[0] ?? "未知原因"}`);
          continue;
        }
        const qKey = questionKey(candidate);
        if (hashes.has(hash) || questions.has(qKey)) {
          stats.duplicates += 1;
          continue;
        }
        hashes.add(hash);
        questions.add(qKey);
        validForTopic.push(candidate);
        accepted.push(candidate);
      }
      if (validForTopic.length >= 5 || call === 1) break;
      console.log(`  ${language} / ${topic} 有效题 ${validForTopic.length} 张，再请求一次补足。`);
    }
    stats.generated += validForTopic.length;
    console.log(
      `  ${language} / ${topic}：接受 ${validForTopic.length} 张（累计 ${accepted.length} 张）`,
    );
  }

  const warnings = [];
  const { verification, failures } = await verifyRuntime(accepted, { warnings });
  const failedIds = new Set(failures.map((failure) => failure.id));
  for (const failure of failures) {
    console.error(`  - 运行时验证失败，丢弃 ${failure.id}：${failure.message}`);
  }
  const finalCards = accepted.filter((card) => !failedIds.has(card.id));
  if (finalCards.length === 0) {
    console.error("没有任何题目通过校验与运行时验证，未写入文件。");
    process.exitCode = 1;
    return;
  }

  const generatedAt = new Date();
  const baseTime = generatedAt.getTime();
  const outputCards = finalCards.map((card, index) => ({
    ...card,
    source: "seed",
    model,
    contentHash: contentHash(card),
    createdAt: baseTime - index,
  }));

  const envelope = {
    version: 1,
    generatedAt: generatedAt.toISOString(),
    promptVersion: PROMPT_VERSION,
    model,
    cards: outputCards,
  };

  if (!args.dryRun) {
    mkdirSync(dirname(args.output), { recursive: true });
    writeFileSync(args.output, `${JSON.stringify(envelope, null, 2)}\n`, "utf8");
  }

  console.log(
    `完成：返回 ${stats.raw} 张，校验丢弃 ${stats.invalid} 张，重复跳过 ${stats.duplicates} 张，运行时丢弃 ${failures.length} 张，最终 ${outputCards.length} 张。`,
  );
  console.log(
    `运行时验证：JS ${verification.js.passed}/${verification.js.checked}，TS ${verification.ts.passed}/${verification.ts.checked}，Python ${verification.python.passed}/${verification.python.checked}，SQL ${verification.sql.passed}/${verification.sql.checked}，Java ${verification.java.passed}/${verification.java.checked}`,
  );
  if (warnings.length > 0) {
    console.log("提示：");
    for (const warning of warnings) console.log(`  - ${warning}`);
  }
  if (args.dryRun) console.log("dry-run：未写入文件。");
  else console.log(`已写入 ${args.output}`);
  console.log("Go / Rust / C++ 没有本地编译器，生成后仍需人工复核；发布前请抽检所有语言。");
}

main().catch((error) => {
  console.error(`生成 seed 失败：${sanitize(error?.message ?? String(error), process.env.AI_API_KEY ?? "")}`);
  process.exitCode = 1;
});
