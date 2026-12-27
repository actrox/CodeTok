import {
  generatedCardSchema,
  type Language,
  type QuestionKind,
} from "../schema";

export const MAX_CODE_LINES = 25;
export const MAX_CODE_CHARS = 4000;
export const MIN_QUESTION_CHARS = 5;
export const MAX_QUESTION_CHARS = 200;
export const MIN_EXPLANATION_CHARS = 20;
export const MAX_EXPLANATION_CHARS = 5000;

export const CONTEXT_REFERENCE_TOKENS = ["上文", "上述", "文中", "该段", "本段"];

export const CODE_BLACKLIST: Record<Language, RegExp[]> = {
  javascript: [
    /\bchild_process\b/,
    /\beval\s*\(/,
    /\bfetch\s*\(/,
    /\bMath\.random\b/,
    /\bDate\.now\b/,
    /\bnew\s+Date\b/,
  ],
  typescript: [
    /\bchild_process\b/,
    /\beval\s*\(/,
    /\bfetch\s*\(/,
    /\bMath\.random\b/,
    /\bDate\.now\b/,
    /\bnew\s+Date\b/,
  ],
  python: [
    /\bsubprocess\b/,
    /\bos\.system\b/,
    /\beval\s*\(/,
    /\bopen\s*\(/,
    /\brandom\b/,
  ],
  go: [/\brand\./, /\btime\.Now\b/, /\bos\/exec\b/],
  sql: [/\b(drop|delete|insert|update|attach|pragma)\b/i],
  rust: [/\bstd::net\b/, /\bstd::fs\b/, /\bstd::process\b/, /\brand::/],
  java: [
    /\bRuntime\b/,
    /\bProcessBuilder\b/,
    /\bjava\.io\b/,
    /\bjava\.nio\.file\b/,
    /\bMath\.random\b/,
    /\bSystem\.currentTimeMillis\b/,
    /\bnew\s+Random\b/,
  ],
  cpp: [
    /\bsystem\s*\(/,
    /\bpopen\s*\(/,
    /\bfstream\b/,
    /\bthread\b/,
    /\brand\s*\(/,
    /\btime\s*\(/,
  ],
};

export type ValidationReason =
  | "shape"
  | "options_empty"
  | "options_duplicate"
  | "answer_index"
  | "code_empty"
  | "code_too_many_lines"
  | "code_too_long"
  | "question_length"
  | "explanation_length"
  | "expected_output"
  | "context_reference"
  | "unsafe_code";

export const REASON_LABELS: Record<ValidationReason, string> = {
  shape: "结构不符合要求",
  options_empty: "选项为空",
  options_duplicate: "选项重复",
  answer_index: "答案索引越界",
  code_empty: "代码为空",
  code_too_many_lines: "代码超过 25 行",
  code_too_long: "代码超过 4000 字符",
  question_length: "题干长度不合适",
  explanation_length: "解析过短",
  expected_output: "预测输出题缺少 expectedOutput",
  context_reference: "题干含上下文指代",
  unsafe_code: "代码命中安全黑名单",
};

export interface CardContext {
  language: Language;
  topic: string;
  difficulty: 1 | 2 | 3;
}

export interface NormalizedGeneratedCard {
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
}

export type ValidationResult =
  | { ok: true; card: NormalizedGeneratedCard }
  | { ok: false; reasons: ValidationReason[]; details: string[] };

function codepointLength(value: string): number {
  return Array.from(value).length;
}

export function codeLineCount(code: string): number {
  return code.trim().split(/\r\n|\r|\n/).length;
}

function sanitizeTags(input: string[] | undefined): string[] {
  if (!input) return [];
  const tags: string[] = [];
  for (const raw of input) {
    if (typeof raw !== "string") continue;
    const tag = raw.trim().replace(/\s+/g, " ").slice(0, 20);
    if (tag && !tags.includes(tag)) tags.push(tag);
    if (tags.length >= 6) break;
  }
  return tags;
}

function sanitizeTopic(input: string | undefined): string {
  const topic = (input ?? "").trim().replace(/\s+/g, " ").slice(0, 40);
  return topic || "综合";
}

/**
 * Quality gate from §5.3. Language / topic / difficulty are always taken from
 * the caller, never trusted from the model. `options` and `answerIndex` are
 * validated after Zod's loose per-card parse.
 */
export function validateGeneratedCard(
  candidate: unknown,
  context: CardContext,
): ValidationResult {
  const parsed = generatedCardSchema.safeParse(candidate);
  if (!parsed.success) {
    return {
      ok: false,
      reasons: ["shape"],
      details: parsed.error.issues.map((issue) => issue.message),
    };
  }
  const card = parsed.data;
  const reasons: ValidationReason[] = [];
  const details: string[] = [];

  const options = card.options.map((option) => option.trim());
  if (options.some((option) => option.length === 0)) {
    reasons.push("options_empty");
    details.push("选项不能为空");
  }
  if (new Set(options).size !== options.length) {
    reasons.push("options_duplicate");
    details.push("四个选项必须互不相同");
  }
  if (
    !Number.isInteger(card.answerIndex) ||
    card.answerIndex < 0 ||
    card.answerIndex > 3
  ) {
    reasons.push("answer_index");
    details.push("answerIndex 必须是 0–3 的整数");
  }

  const code = card.code.trim();
  if (!code) {
    reasons.push("code_empty");
    details.push("代码为空");
  }
  if (codeLineCount(code) > MAX_CODE_LINES) {
    reasons.push("code_too_many_lines");
    details.push(`代码超过 ${MAX_CODE_LINES} 行`);
  }
  if (code.length > MAX_CODE_CHARS) {
    reasons.push("code_too_long");
    details.push(`代码超过 ${MAX_CODE_CHARS} 字符`);
  }

  const question = card.question.trim();
  const questionLength = codepointLength(question);
  if (
    questionLength < MIN_QUESTION_CHARS ||
    questionLength > MAX_QUESTION_CHARS
  ) {
    reasons.push("question_length");
    details.push(`题干需 ${MIN_QUESTION_CHARS}–${MAX_QUESTION_CHARS} 字`);
  }
  if (CONTEXT_REFERENCE_TOKENS.some((token) => question.includes(token))) {
    reasons.push("context_reference");
    details.push("题干不能依赖上下文指代");
  }

  const explanation = card.explanation.trim();
  const explanationLength = codepointLength(explanation);
  if (
    explanationLength < MIN_EXPLANATION_CHARS ||
    explanationLength > MAX_EXPLANATION_CHARS
  ) {
    reasons.push("explanation_length");
    details.push(
      `解析需在 ${MIN_EXPLANATION_CHARS}–${MAX_EXPLANATION_CHARS} 字之间`,
    );
  }

  let expectedOutput: string | undefined;
  if (card.kind === "predict_output") {
    expectedOutput = (card.expectedOutput ?? "").trim();
    if (!expectedOutput) {
      reasons.push("expected_output");
      details.push("预测输出题必须给出非空的 expectedOutput");
    }
  }

  const unsafeHits = CODE_BLACKLIST[context.language].filter((pattern) =>
    pattern.test(code),
  );
  if (unsafeHits.length > 0) {
    reasons.push("unsafe_code");
    details.push(`代码命中安全黑名单（${unsafeHits.length} 项）`);
  }

  if (reasons.length > 0 || card.answerIndex < 0 || card.answerIndex > 3) {
    return {
      ok: false,
      reasons: reasons.length > 0 ? reasons : ["answer_index"],
      details,
    };
  }

  const normalized: NormalizedGeneratedCard = {
    language: context.language,
    topic: context.topic.trim()
      ? sanitizeTopic(context.topic)
      : sanitizeTopic(card.topic),
    kind: card.kind,
    difficulty: context.difficulty,
    code,
    question,
    options: [options[0], options[1], options[2], options[3]],
    answerIndex: card.answerIndex as 0 | 1 | 2 | 3,
    explanation,
    ...(expectedOutput !== undefined ? { expectedOutput } : {}),
    tags: sanitizeTags(card.tags),
  };

  return { ok: true, card: normalized };
}
