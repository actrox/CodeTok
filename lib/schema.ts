import { z } from "zod";

export const APP_NAME = "CodeTok";
export const BACKUP_SCHEMA_VERSION = 1;
export const PROMPT_VERSION = "codetok.gen.v2";
export const SEED_VERSION = 1;
export const SEED_PATH = "/data/codetok-seed.v1.json";

export const LANGUAGES = [
  "javascript",
  "typescript",
  "python",
  "go",
  "sql",
  "rust",
  "java",
  "cpp",
] as const;

export type Language = (typeof LANGUAGES)[number];

export const LANGUAGE_LABELS: Record<Language, string> = {
  javascript: "JavaScript",
  typescript: "TypeScript",
  python: "Python",
  go: "Go",
  sql: "SQL",
  rust: "Rust",
  java: "Java",
  cpp: "C++",
};

/** Prism grammar names; JavaScript/TypeScript share the base grammars. */
export const LANGUAGE_PRISM: Record<Language, string> = {
  javascript: "javascript",
  typescript: "typescript",
  python: "python",
  go: "go",
  sql: "sql",
  rust: "rust",
  java: "java",
  cpp: "cpp",
};

export const QUESTION_KINDS = [
  "predict_output",
  "behavior",
  "bug",
  "complexity",
] as const;

export type QuestionKind = (typeof QUESTION_KINDS)[number];

export const KIND_LABELS: Record<QuestionKind, string> = {
  predict_output: "预测输出",
  behavior: "行为",
  bug: "找 Bug",
  complexity: "复杂度",
};

export const DIFFICULTY_LABELS: Record<1 | 2 | 3, string> = {
  1: "简单",
  2: "中等",
  3: "较难",
};

export const SOURCE_LABELS: Record<"seed" | "ai" | "manual", string> = {
  seed: "预置",
  ai: "AI",
  manual: "手动",
};

export type RatingValue = 1 | 2 | 3 | 4;

export const RATING_LABELS: Record<RatingValue, string> = {
  1: "忘了",
  2: "模糊",
  3: "会了",
  4: "太简单",
};

export const RATING_KEYS: Record<RatingValue, "again" | "hard" | "good" | "easy"> = {
  1: "again",
  2: "hard",
  3: "good",
  4: "easy",
};

export const TOPIC_SUGGESTIONS: Record<Language, string[]> = {
  javascript: ["闭包", "事件循环", "原型", "类型转换", "数组方法", "Promise"],
  typescript: ["类型收窄", "泛型", "联合类型", "接口", "推断", "工具类型"],
  python: ["可变默认参数", "切片", "装饰器", "生成器", "异常", "推导式"],
  go: ["切片", "defer", "接口", "并发", "错误处理", "字符串"],
  sql: ["JOIN", "GROUP BY", "窗口函数", "NULL", "CTE", "子查询"],
  rust: ["所有权", "借用", "迭代器", "Option", "模式匹配", "生命周期"],
  java: ["字符串", "泛型", "继承", "集合", "异常", "初始化"],
  cpp: ["指针", "引用", "移动语义", "虚函数", "模板", "容器"],
};

export type SrsStateValue = 0 | 1 | 2 | 3; // New / Learning / Review / Relearning

export interface SrsState {
  stability: number;
  difficulty: number;
  elapsedDays: number;
  scheduledDays: number;
  reps: number;
  lapses: number;
  state: SrsStateValue;
  lastReview?: number;
  /**
   * ts-fsrs v5 tracks progress through (re)learning steps on the card itself.
   * Keeping it optional preserves compatibility with the document's schema.
   */
  learningSteps?: number;
}

export interface CodeCard {
  id: string;
  language: Language;
  topic: string;
  kind: QuestionKind;
  difficulty: 1 | 2 | 3;
  code: string;
  question: string;
  options: [string, string, string, string];
  answerIndex: 0 | 1 | 2 | 3;
  explanation: string;
  expectedOutput?: string;
  tags: string[];
  source: "seed" | "ai" | "manual";
  model?: string;
  generationId?: string;
  contentHash: string;
  createdAt: number;

  due: number;
  srs: SrsState;

  starred?: boolean;
  suspended?: boolean;
  lastShownAt?: number;
  flagged?: boolean;
  editedAt?: number;
}

export interface Attempt {
  id: string;
  cardId: string;
  at: number;
  selectedIndex: number | null;
  correct: boolean | null;
  rating: RatingValue | null;
  wasNew: boolean;
  elapsedMs: number;
}

export interface GenerationRecord {
  id: string;
  at: number;
  provider: string;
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
  promptVersion: string;
  tokens?: { input?: number; output?: number };
  error?: string;
}

export interface KVRecord {
  key: string;
  value: unknown;
}

/* ------------------------------------------------------------------ */
/* Zod                                                                 */
/* ------------------------------------------------------------------ */

export const languageSchema = z.enum(LANGUAGES);
export const questionKindSchema = z.enum(QUESTION_KINDS);
export const difficultySchema = z.union([z.literal(1), z.literal(2), z.literal(3)]);
export const answerIndexSchema = z.union([
  z.literal(0),
  z.literal(1),
  z.literal(2),
  z.literal(3),
]);
export const sourceSchema = z.enum(["seed", "ai", "manual"]);
export const ratingSchema = z.union([
  z.literal(1),
  z.literal(2),
  z.literal(3),
  z.literal(4),
]);

export const optionsSchema = z.tuple([
  z.string().min(1),
  z.string().min(1),
  z.string().min(1),
  z.string().min(1),
]);

export const srsStateSchema = z.object({
  stability: z.number().finite(),
  difficulty: z.number().finite(),
  elapsedDays: z.number().finite(),
  scheduledDays: z.number().finite(),
  reps: z.number().int().nonnegative(),
  lapses: z.number().int().nonnegative(),
  state: z.union([z.literal(0), z.literal(1), z.literal(2), z.literal(3)]),
  lastReview: z.number().finite().optional(),
  learningSteps: z.number().int().nonnegative().optional(),
});

export const codeCardSchema = z.object({
  id: z.string().min(1),
  language: languageSchema,
  topic: z.string().min(1),
  kind: questionKindSchema,
  difficulty: difficultySchema,
  code: z.string().min(1),
  question: z.string().min(1),
  options: optionsSchema,
  answerIndex: answerIndexSchema,
  explanation: z.string().min(1),
  expectedOutput: z.string().optional(),
  tags: z.array(z.string()).default([]),
  source: sourceSchema,
  model: z.string().optional(),
  generationId: z.string().optional(),
  contentHash: z.string().min(1),
  createdAt: z.number().finite(),
  due: z.number().finite(),
  srs: srsStateSchema,
  starred: z.boolean().optional(),
  suspended: z.boolean().optional(),
  lastShownAt: z.number().finite().optional(),
  flagged: z.boolean().optional(),
  editedAt: z.number().finite().optional(),
});

export const attemptSchema = z.object({
  id: z.string().min(1),
  cardId: z.string().min(1),
  at: z.number().finite(),
  selectedIndex: z.number().int().min(0).max(3).nullable(),
  correct: z.boolean().nullable(),
  rating: ratingSchema.nullable(),
  wasNew: z.boolean(),
  elapsedMs: z.number().finite().nonnegative(),
});

export const generationParamsSchema = z.object({
  language: languageSchema,
  topic: z.string(),
  difficulty: difficultySchema,
  count: z.number().int().min(1).max(10),
  kind: z.string().min(1),
});

export const generationRecordSchema = z.object({
  id: z.string().min(1),
  at: z.number().finite(),
  provider: z.string(),
  baseUrlHost: z.string(),
  model: z.string(),
  params: generationParamsSchema,
  status: z.enum(["ok", "partial", "failed"]),
  cardIds: z.array(z.string()),
  promptVersion: z.string(),
  tokens: z
    .object({
      input: z.number().optional(),
      output: z.number().optional(),
    })
    .optional(),
  error: z.string().optional(),
});

/** Seed card source data; FSRS fields are added on import. */
export const seedCardSchema = z.object({
  id: z.string().min(1),
  language: languageSchema,
  topic: z.string().min(1).max(40),
  kind: questionKindSchema,
  difficulty: difficultySchema,
  code: z.string().min(1),
  question: z.string().min(5).max(200),
  options: optionsSchema,
  answerIndex: answerIndexSchema,
  explanation: z.string().min(1),
  expectedOutput: z.string().optional(),
  tags: z.array(z.string()).default([]),
  source: sourceSchema.optional(),
  model: z.string().optional(),
  contentHash: z.string().optional(),
  createdAt: z.number().finite().optional(),
});

export const seedEnvelopeSchema = z.object({
  version: z.literal(SEED_VERSION),
  generatedAt: z.union([z.string(), z.number()]).optional(),
  promptVersion: z.string().optional(),
  model: z.string().optional(),
  cards: z.array(z.unknown()),
});

/** Loose envelope for model output; each candidate is validated individually. */
export const generatedEnvelopeSchema = z.object({
  cards: z.array(z.unknown()),
});

export const generatedCardSchema = z.object({
  kind: questionKindSchema,
  code: z.string(),
  question: z.string(),
  options: z.array(z.string()).length(4),
  answerIndex: z.number().int(),
  explanation: z.string(),
  expectedOutput: z.string().optional(),
  tags: z.array(z.string()).optional(),
  topic: z.string().optional(),
  difficulty: z.union([z.number(), z.string()]).optional(),
  language: z.string().optional(),
});

export type SeedCard = z.infer<typeof seedCardSchema>;
export type GeneratedCard = z.infer<typeof generatedCardSchema>;

export const DATABASE_NAME = "codetok";

export function isLanguage(value: unknown): value is Language {
  return typeof value === "string" && (LANGUAGES as readonly string[]).includes(value);
}

export function isQuestionKind(value: unknown): value is QuestionKind {
  return typeof value === "string" && (QUESTION_KINDS as readonly string[]).includes(value);
}

export function languageLabel(value: Language | "all"): string {
  return value === "all" ? "全部语言" : LANGUAGE_LABELS[value];
}
