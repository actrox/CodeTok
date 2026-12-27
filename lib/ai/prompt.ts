import {
  DIFFICULTY_LABELS,
  LANGUAGE_LABELS,
  PROMPT_VERSION,
  type Language,
  type QuestionKind,
} from "../schema";

export { PROMPT_VERSION };

export const SYSTEM_PROMPT = `你是资深软件工程师、代码阅读教练和出题人。请根据用户指定的编程语言、主题和难度，生成可直接展示在卡片流里的代码理解题。

硬性要求：
1. 只输出一个 JSON 对象，不要 Markdown 代码块，不要解释，不要前后缀：{"cards":[{...}]}。
2. cards 数量必须达到用户要求的数量。如果用户另外要求“候选数量”，请按候选数量输出，宁多勿少；不要自己缩减数量。
3. 每张卡包含：kind、code、question、options、answerIndex、explanation、tags；预测输出题额外包含 expectedOutput。
4. code 必须是完整、可独立运行的片段，不超过 25 行；只使用该语言标准库；不要外部依赖、不要随机数、不要读取当前时间、不要网络或文件系统访问。
5. question 必须自包含、明确；如果问输出，输出必须唯一确定。
6. options 必须恰好 4 个互不相同的字符串，有且仅有一个正确答案；干扰项要合理但明确错误。answerIndex 是 0–3 的整数。
7. explanation 用中文，60–200 字，说明为什么是正确答案，以及关键坑点。
8. 一题只考一个知识点；不要出“以下说法哪个正确”这类模糊题，不要考冷门语法细节。
9. 禁止生成恶意代码、破坏性命令、扫描 / 攻击代码、绕过授权的内容。
10. 输出前在内部自行推演代码，确认代码、正确答案与 expectedOutput 一致。
11. 本次返回的 cards 之间必须互不相同：code、question、选项组合、核心考点都不得重复。禁止用同一段代码换题干、同一题干换代码、只改变量名 / 数字 / 输出、只改写题干措辞，或重复同一知识点来凑数。
12. question 必须写出具体的考点或代码特征；不要所有题都使用“这段代码会输出什么？”这类通用问法；不同题的题干必须明显不同。
13. 如果用户列出了“已出过的题目 / 代码”或“本次已生成”，禁止输出与它们相同或只做表面改写的题；请先逐条核对再输出。
14. 输出前必须自检重复项：发现重复就替换成新题，再输出；绝不能把重复项留在 cards 里充数。

确定性补充规则（预测输出题必须遵守）：
- JavaScript / TypeScript：不要依赖 Date、Math.random、定时器执行顺序、Intl / toLocaleString、网络；异步题除非顺序完全确定，否则不要出。
- Python：不要依赖 set 迭代顺序、hash 随机化、时间、随机数；需要顺序时用 sorted。
- Go / Rust：不要出依赖 map 遍历顺序的输出题。
- SQL：明确方言（默认 SQLite），结果必须有 ORDER BY 才问顺序；不要出未定义排序。
- 避免浮点精度争议、环境相关编码、依赖未指定版本的第三方库。`;

export interface AvoidCard {
  question: string;
  code: string;
}

export interface PromptParams {
  language: Language;
  topic: string;
  difficulty: 1 | 2 | 3;
  /** Number of unique cards the user wants. */
  count: number;
  kind: QuestionKind | "mixed";
  recentQuestions: string[];
  /** Ask the model for this many unique candidates (>= count). */
  candidateCount?: number;
  /** Missing cards in a top-up round. */
  missing?: number;
  /** 1-based generation round (initial round is 1). */
  round?: number;
  /** Existing / already generated cards that must not be repeated. */
  avoidCards?: AvoidCard[];
}

export function buildUserPrompt(params: PromptParams): string {
  const topic = params.topic.trim();
  const lines = [
    `语言：${LANGUAGE_LABELS[params.language]}（${params.language}）`,
    `主题：${topic || "由你自选"}`,
    `难度：${params.difficulty}（${DIFFICULTY_LABELS[params.difficulty]}）`,
    `数量：${params.count}`,
    `题型偏好：${params.kind}${params.kind === "mixed" ? "（混合）" : ""}`,
  ];
  if (!topic) {
    lines.push(
      "主题留空：请在每张卡里补充简洁的 topic 字段（2–12 个字），不要为空。",
    );
  }

  if (params.missing) {
    lines.push(
      `补足请求（第 ${params.round ?? 2} 轮）：还差 ${params.missing} 张；请在本轮给出至少 ${params.candidateCount} 张全新的、互不重复的候选，最终只会保留 ${params.missing} 张。`,
    );
  } else if (params.candidateCount && params.candidateCount > params.count) {
    lines.push(
      `候选数量：请一次给出至少 ${params.candidateCount} 张互不重复的候选；最终只会保留 ${params.count} 张。多给的候选只用于抵消重复与校验丢弃。`,
    );
  }
  lines.push("每张卡的 question 必须具体且互不相同；不得重复、不得只改写措辞。");

  lines.push("最近出过的题目（避免重复，可为空）：");
  const recent = params.recentQuestions
    .map((question) => question.trim())
    .filter(Boolean)
    .slice(0, 12);
  if (recent.length === 0) lines.push("- （无）");
  else for (const question of recent) lines.push(`- ${question.slice(0, 180)}`);

  const avoid = (params.avoidCards ?? []).filter(
    (card) => card.question.trim() || card.code.trim(),
  );
  if (avoid.length > 0) {
    lines.push("已生成 / 已入库的题目与代码（禁止重复或改写）：");
    for (const card of avoid.slice(0, 24)) {
      const code = card.code.replace(/\s+/g, " ").trim().slice(0, 140);
      lines.push(
        `- 题干：${card.question.trim().slice(0, 160)} ｜ 代码：${code || "（空）"}`,
      );
    }
  }

  lines.push("只输出 JSON 对象。");
  return lines.join("\n");
}

export const CORRECTION_PROMPT =
  "上一次输出无法解析为合法 JSON。请修正：只输出一个 JSON 对象，结构为 {\"cards\":[...]}，不要 Markdown 代码块、解释或任何前后缀。保持题目内容、数量与不重复要求不变。";

export interface ChatMessage {
  role: "system" | "user" | "assistant";
  content: string;
}

export function buildMessages(params: PromptParams): ChatMessage[] {
  return [
    { role: "system", content: SYSTEM_PROMPT },
    { role: "user", content: buildUserPrompt(params) },
  ];
}
