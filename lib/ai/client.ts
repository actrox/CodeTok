import { requestAI } from "@/lib/tokai/client";
import type { ChatMessage } from "./prompt";

export type AiErrorCode =
  | "not_configured"
  | "auth"
  | "balance"
  | "rate_limit"
  | "network"
  | "timeout"
  | "bad_request"
  | "server"
  | "parse"
  | "cancelled"
  | "provider";

export interface AiErrorOptions {
  status?: number;
  retryable?: boolean;
}

export class AiError extends Error {
  code: AiErrorCode;
  status?: number;
  retryable: boolean;

  constructor(code: AiErrorCode, message: string, options: AiErrorOptions = {}) {
    super(message);
    this.name = "AiError";
    this.code = code;
    this.status = options.status;
    this.retryable = options.retryable ?? false;
  }
}

export interface ChatRequest {
  baseUrl: string;
  apiKey: string;
  model: string;
  messages: ChatMessage[];
  jsonMode: boolean;
  temperature?: number;
  maxTokens?: number;
  signal?: AbortSignal;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
}

export interface TokenUsage {
  input?: number;
  output?: number;
}

export interface ChatResult {
  content: string;
  usage?: TokenUsage;
  jsonModeUsed: boolean;
}

const DEFAULT_TIMEOUT_MS = 60_000;

export function isLocalEndpoint(baseUrl: string): boolean {
  try {
    const url = new URL(baseUrl);
    return (
      url.hostname === "localhost" ||
      url.hostname === "127.0.0.1" ||
      url.hostname === "0.0.0.0" ||
      url.hostname === "[::1]" ||
      url.hostname.endsWith(".local")
    );
  } catch {
    return /localhost|127\.0\.0\.1/i.test(baseUrl);
  }
}

/** Local models (Ollama, LM Studio, …) usually accept a placeholder empty key. */
export function hasUsableCredentials(baseUrl: string, apiKey: string): boolean {
  if (!baseUrl.trim()) return false;
  return apiKey.trim().length > 0 || isLocalEndpoint(baseUrl);
}

export function isAiConfigured(baseUrl: string, apiKey: string, model: string): boolean {
  return model.trim().length > 0 && hasUsableCredentials(baseUrl, apiKey);
}

export function chatEndpoint(baseUrl: string): string {
  const trimmed = baseUrl.trim().replace(/\/+$/, "");
  return trimmed.endsWith("/chat/completions")
    ? trimmed
    : `${trimmed}/chat/completions`;
}

export function baseUrlHost(baseUrl: string): string {
  try {
    return new URL(baseUrl).host;
  } catch {
    return baseUrl.replace(/^https?:\/\//i, "").split("/")[0].slice(0, 80);
  }
}

/** Remove secrets and cap provider messages before they reach the UI or DB. */
export function sanitizeErrorText(text: string, apiKey = ""): string {
  let clean = text;
  if (apiKey) clean = clean.split(apiKey).join("***");
  clean = clean
    .replace(/Bearer\s+[A-Za-z0-9._~+/=-]+/gi, "Bearer ***")
    .replace(/\s+/g, " ")
    .trim();
  return clean.slice(0, 300);
}

export function stripJsonFence(text: string): string {
  let value = text.trim();
  value = value.replace(/^```(?:json|JSON)?\s*/i, "").replace(/\s*```$/i, "").trim();
  const start = value.indexOf("{");
  const end = value.lastIndexOf("}");
  if (start >= 0 && end > start) value = value.slice(start, end + 1);
  return value.trim();
}

export function parseJsonText(text: string): unknown {
  const stripped = stripJsonFence(text);
  if (!stripped) {
    throw new AiError("parse", "模型输出为空，无法解析 JSON。", { retryable: true });
  }
  try {
    return JSON.parse(stripped);
  } catch {
    throw new AiError(
      "parse",
      "模型输出的不是合法 JSON（可能被截断或夹杂了说明文字）。",
      { retryable: true },
    );
  }
}

async function summarizeProviderBody(response: Response, apiKey: string): Promise<string> {
  let text = "";
  try {
    text = await response.text();
  } catch {
    return "";
  }
  if (!text) return "";
  try {
    const data = JSON.parse(text) as {
      error?: { message?: string } | string;
      message?: string;
    };
    if (typeof data.error === "string") text = data.error;
    else if (data.error && typeof data.error.message === "string") text = data.error.message;
    else if (typeof data.message === "string") text = data.message;
  } catch {
    // Keep raw text; it will be trimmed and sanitized below.
  }
  return sanitizeErrorText(text, apiKey);
}

async function toProviderError(response: Response, apiKey: string): Promise<AiError> {
  const status = response.status;
  const detail = await summarizeProviderBody(response, apiKey);
  const suffix = detail ? ` ${detail}` : "";

  if (status === 401) {
    return new AiError(
      "auth",
      `鉴权失败（401）：API Key 无效或没有权限。请检查 Key 与供应商设置。${suffix}`,
      { status, retryable: false },
    );
  }
  if (status === 402) {
    return new AiError(
      "balance",
      `余额不足（402）：请充值、更换 Key 或更换供应商。${suffix}`,
      { status, retryable: false },
    );
  }
  if (status === 429) {
    return new AiError(
      "rate_limit",
      `触发限流或配额（429）：请稍后再试，或降低生成数量。${suffix}`,
      { status, retryable: true },
    );
  }
  if (status === 400) {
    return new AiError(
      "bad_request",
      `请求被拒绝（400）：请检查模型名、Base URL 与 JSON 模式。${suffix}`,
      { status, retryable: false },
    );
  }
  if (status === 403) {
    return new AiError(
      "auth",
      `供应商拒绝访问（403）：请检查 Key 权限、模型可用性或账户状态。${suffix}`,
      { status, retryable: false },
    );
  }
  if (status === 404) {
    return new AiError(
      "bad_request",
      `接口不存在（404）：请检查 Base URL，通常应以 /v1 结尾。${suffix}`,
      { status, retryable: false },
    );
  }
  if (status >= 500) {
    return new AiError(
      "server",
      `供应商服务异常（${status}）：请稍后重试。${suffix}`,
      { status, retryable: true },
    );
  }
  return new AiError(
    "provider",
    `供应商返回错误（${status}）${detail ? `：${detail}` : "。"}`,
    { status, retryable: false },
  );
}

function extractContent(data: unknown): string | null {
  const choices = (data as { choices?: unknown })?.choices;
  if (!Array.isArray(choices) || choices.length === 0) return null;
  const message = (choices[0] as { message?: { content?: unknown } })?.message;
  const content = message?.content;
  if (typeof content === "string") return content;
  if (Array.isArray(content)) {
    return content
      .map((part) => {
        if (typeof part === "string") return part;
        if (part && typeof part === "object" && "text" in part) {
          return String((part as { text?: unknown }).text ?? "");
        }
        return "";
      })
      .join("");
  }
  return null;
}

function extractUsage(data: unknown): TokenUsage | undefined {
  const usage = (data as { usage?: Record<string, unknown> })?.usage;
  if (!usage || typeof usage !== "object") return undefined;
  const input = usage.prompt_tokens ?? usage.input_tokens;
  const output = usage.completion_tokens ?? usage.output_tokens;
  if (input === undefined && output === undefined) return undefined;
  return {
    ...(typeof input === "number" ? { input } : {}),
    ...(typeof output === "number" ? { output } : {}),
  };
}

function combineUsage(a?: TokenUsage, b?: TokenUsage): TokenUsage | undefined {
  if (!a && !b) return undefined;
  return {
    ...(a?.input !== undefined || b?.input !== undefined
      ? { input: (a?.input ?? 0) + (b?.input ?? 0) }
      : {}),
    ...(a?.output !== undefined || b?.output !== undefined
      ? { output: (a?.output ?? 0) + (b?.output ?? 0) }
      : {}),
  };
}

async function fetchCompletion(
  req: ChatRequest,
  useJsonMode: boolean,
): Promise<{ content: string; usage?: TokenUsage }> {
  const fetchImpl = req.fetchImpl ?? fetch;
  const url = chatEndpoint(req.baseUrl);
  const apiKey = req.apiKey.trim();
  const controller = new AbortController();
  let timedOut = false;
  const timeoutMs = req.timeoutMs ?? DEFAULT_TIMEOUT_MS;

  const abortFromUser = () => controller.abort();
  if (req.signal) {
    if (req.signal.aborted) controller.abort();
    else req.signal.addEventListener("abort", abortFromUser, { once: true });
  }
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);

  const cleanup = () => {
    clearTimeout(timer);
    req.signal?.removeEventListener("abort", abortFromUser);
  };

  let response: Response;
  try {
    response = await requestAI(fetchImpl,url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(apiKey ? { Authorization: `Bearer ${apiKey}` } : {}),
      },
      body: JSON.stringify({
        model: req.model.trim(),
        messages: req.messages,
        temperature: req.temperature ?? 0.45,
        ...(req.maxTokens !== undefined ? { max_tokens: req.maxTokens } : {}),
        stream: false,
        ...(useJsonMode ? { response_format: { type: "json_object" } } : {}),
      }),
      signal: controller.signal,
    }, false);
  } catch (error) {
    cleanup();
    if (req.signal?.aborted) {
      throw new AiError("cancelled", "已取消生成。");
    }
    if (timedOut) {
      throw new AiError(
        "timeout",
        `请求超时（${Math.round(timeoutMs / 1000)} 秒）：请检查网络，或换一个更快的模型后重试。`,
        { retryable: true },
      );
    }
    if (error instanceof AiError) throw error;
    throw new AiError(
      "network",
      "无法连接供应商：可能是网络问题，或该供应商不允许浏览器跨域（CORS）。请更换支持跨域的供应商，或改用本地 Ollama。",
      { retryable: true },
    );
  }

  try {
    if (!response.ok) {
      throw await toProviderError(response, apiKey);
    }
  } finally {
    cleanup();
  }

  let data: unknown;
  try {
    data = await response.json();
  } catch {
    throw new AiError("provider", "供应商响应不是合法的 JSON，请检查 Base URL 或稍后重试。", {
      retryable: true,
    });
  }
  const content = extractContent(data);
  if (content === null || content.trim() === "") {
    throw new AiError(
      "provider",
      "供应商响应里没有文本内容。请检查模型名；推理模型若只返回思考内容，请改用普通对话模型。",
    );
  }
  return { content, usage: extractUsage(data) };
}

/**
 * OpenAI-compatible chat completion.
 * If the provider rejects `response_format` with HTTP 400, retry once without
 * it. No other automatic HTTP retries happen here.
 */
export async function requestChatCompletion(req: ChatRequest): Promise<ChatResult> {
  if (!req.baseUrl.trim() || !req.model.trim()) {
    throw new AiError(
      "not_configured",
      "AI 尚未配置：请先在设置里填写 Base URL、模型和 API Key。",
    );
  }
  if (!hasUsableCredentials(req.baseUrl, req.apiKey)) {
    throw new AiError(
      "not_configured",
      "AI 尚未配置：请先填写 API Key；本地模型（localhost）可以留空。",
    );
  }

  if (req.jsonMode) {
    try {
      const first = await fetchCompletion(req, true);
      return { ...first, jsonModeUsed: true };
    } catch (error) {
      if (error instanceof AiError && error.code === "bad_request" && error.status === 400) {
        const second = await fetchCompletion(req, false);
        return { ...second, jsonModeUsed: false };
      }
      throw error;
    }
  }

  const result = await fetchCompletion(req, false);
  return { ...result, jsonModeUsed: false };
}

export interface ChatJsonResult extends ChatResult {
  json: unknown;
}

export async function chatJson(req: ChatRequest): Promise<ChatJsonResult> {
  const result = await requestChatCompletion(req);
  let json: unknown;
  try {
    json = parseJsonText(result.content);
  } catch (error) {
    throw error instanceof AiError ? error : new AiError("parse", "模型输出无法解析。");
  }
  return { ...result, json };
}

export interface TestConnectionRequest {
  baseUrl: string;
  apiKey: string;
  model: string;
  signal?: AbortSignal;
  fetchImpl?: typeof fetch;
}

export async function testConnection(
  req: TestConnectionRequest,
): Promise<{ latencyMs: number; model: string }> {
  const started = Date.now();
  const result = await requestChatCompletion({
    baseUrl: req.baseUrl,
    apiKey: req.apiKey,
    model: req.model,
    messages: [{ role: "user", content: "只回复：OK" }],
    jsonMode: false,
    temperature: 0,
    maxTokens: 16,
    signal: req.signal,
    fetchImpl: req.fetchImpl,
  });
  return { latencyMs: Date.now() - started, model: req.model.trim() };
}

export { combineUsage };
