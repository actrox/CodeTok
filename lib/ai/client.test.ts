import { describe, expect, it, vi } from "vitest";
import {
  AiError,
  chatEndpoint,
  hasUsableCredentials,
  isAiConfigured,
  isLocalEndpoint,
  parseJsonText,
  requestChatCompletion,
  sanitizeErrorText,
  stripJsonFence,
  testConnection,
} from "@/lib/ai/client";

const BASE_REQUEST = {
  baseUrl: "https://mock.test/v1",
  apiKey: "sk-secret-key",
  model: "mock-model",
  messages: [{ role: "user" as const, content: "hi" }],
  jsonMode: false,
};

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function completion(content: string) {
  return jsonResponse({
    choices: [{ message: { content } }],
    usage: { prompt_tokens: 12, completion_tokens: 34 },
  });
}

describe("chatEndpoint", () => {
  it("appends /chat/completions once", () => {
    expect(chatEndpoint("https://mock.test/v1")).toBe(
      "https://mock.test/v1/chat/completions",
    );
    expect(chatEndpoint("https://mock.test/v1/")).toBe(
      "https://mock.test/v1/chat/completions",
    );
    expect(chatEndpoint("https://mock.test/v1/chat/completions")).toBe(
      "https://mock.test/v1/chat/completions",
    );
  });
});

describe("configuration helpers", () => {
  it("detects local endpoints and allows an empty key only there", () => {
    expect(isLocalEndpoint("http://localhost:11434/v1")).toBe(true);
    expect(isLocalEndpoint("http://127.0.0.1:8000/v1")).toBe(true);
    expect(isLocalEndpoint("https://api.openai.com/v1")).toBe(false);
    expect(hasUsableCredentials("http://localhost:11434/v1", "")).toBe(true);
    expect(hasUsableCredentials("https://api.openai.com/v1", "")).toBe(false);
    expect(hasUsableCredentials("https://api.openai.com/v1", "sk-x")).toBe(true);
    expect(isAiConfigured("https://api.openai.com/v1", "sk-x", "gpt")).toBe(true);
    expect(isAiConfigured("https://api.openai.com/v1", "sk-x", "")).toBe(false);
  });
});

describe("stripJsonFence / parseJsonText", () => {
  it("strips markdown fences and surrounding prose", () => {
    expect(stripJsonFence('```json\n{"a":1}\n```')).toBe('{"a":1}');
    expect(stripJsonFence('Here you go: {"cards":[]} thanks')).toBe(
      '{"cards":[]}',
    );
    expect(parseJsonText('```json\n{"a":1}\n```')).toEqual({ a: 1 });
  });

  it("throws a parse AiError on invalid JSON", () => {
    expect(() => parseJsonText("not json")).toThrowError(AiError);
    try {
      parseJsonText("not json");
    } catch (error) {
      expect((error as AiError).code).toBe("parse");
    }
  });
});

describe("requestChatCompletion", () => {
  it("sends an OpenAI-compatible request and returns content + usage", async () => {
    const fetchMock = vi.fn(async () => completion('{"cards":[]}'));
    const result = await requestChatCompletion({
      ...BASE_REQUEST,
      jsonMode: true,
      fetchImpl: fetchMock as unknown as typeof fetch,
    });
    expect(result.content).toBe('{"cards":[]}');
    expect(result.usage).toEqual({ input: 12, output: 34 });
    expect(result.jsonModeUsed).toBe(true);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [
      string,
      RequestInit,
    ];
    expect(url).toBe("https://mock.test/v1/chat/completions");
    const headers = init.headers as Record<string, string>;
    expect(headers.Authorization).toBe("Bearer sk-secret-key");
    const body = JSON.parse(String(init.body));
    expect(body.model).toBe("mock-model");
    expect(body.response_format).toEqual({ type: "json_object" });
    expect(body.stream).toBe(false);
  });

  it("retries once without response_format when JSON mode gets HTTP 400", async () => {
    const fetchMock = vi.fn(async (_url: unknown, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body));
      if (body.response_format) {
        return jsonResponse({ error: { message: "response_format unsupported" } }, 400);
      }
      return completion('{"cards":[{"kind":"behavior"}]}');
    });
    const result = await requestChatCompletion({
      ...BASE_REQUEST,
      jsonMode: true,
      fetchImpl: fetchMock as unknown as typeof fetch,
    });
    expect(result.jsonModeUsed).toBe(false);
    expect(result.content).toContain("cards");
    expect(fetchMock).toHaveBeenCalledTimes(2);
    const secondBody = JSON.parse(
      String((fetchMock.mock.calls[1] as unknown as [string, RequestInit])[1].body),
    );
    expect(secondBody.response_format).toBeUndefined();
  });

  it("does not retry 400 when JSON mode is already off", async () => {
    const fetchMock = vi.fn(async () =>
      jsonResponse({ error: { message: "bad request" } }, 400),
    );
    await expect(
      requestChatCompletion({
        ...BASE_REQUEST,
        jsonMode: false,
        fetchImpl: fetchMock as unknown as typeof fetch,
      }),
    ).rejects.toMatchObject({ code: "bad_request", status: 400 });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("classifies 401, 402, 429 and 500 without leaking the API key", async () => {
    const cases: [number, string, boolean][] = [
      [401, "auth", false],
      [402, "balance", false],
      [429, "rate_limit", true],
      [500, "server", true],
    ];
    for (const [status, code, retryable] of cases) {
      const fetchMock = vi.fn(async () =>
        jsonResponse(
          { error: { message: `failed with key sk-secret-key (${status})` } },
          status,
        ),
      );
      let caught: unknown;
      try {
        await requestChatCompletion({
          ...BASE_REQUEST,
          fetchImpl: fetchMock as unknown as typeof fetch,
        });
      } catch (error) {
        caught = error;
      }
      expect(caught).toBeInstanceOf(AiError);
      const error = caught as AiError;
      expect(error.code).toBe(code);
      expect(error.status).toBe(status);
      expect(error.retryable).toBe(retryable);
      expect(error.message).not.toContain("sk-secret-key");
    }
  });

  it("turns fetch failures into a network/CORS error", async () => {
    const fetchMock = vi.fn(async () => {
      throw new TypeError("Failed to fetch");
    });
    await expect(
      requestChatCompletion({
        ...BASE_REQUEST,
        fetchImpl: fetchMock as unknown as typeof fetch,
      }),
    ).rejects.toMatchObject({ code: "network", retryable: true });
  });

  it("times out a hanging request", async () => {
    const fetchMock = vi.fn(
      async (_url: unknown, init?: RequestInit) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener("abort", () => {
            reject(new DOMException("Aborted", "AbortError"));
          });
        }),
    );
    await expect(
      requestChatCompletion({
        ...BASE_REQUEST,
        timeoutMs: 10,
        fetchImpl: fetchMock as unknown as typeof fetch,
      }),
    ).rejects.toMatchObject({ code: "timeout", retryable: true });
  });

  it("reports user cancellation separately from timeout", async () => {
    const controller = new AbortController();
    const fetchMock = vi.fn(
      async (_url: unknown, init?: RequestInit) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener("abort", () => {
            reject(new DOMException("Aborted", "AbortError"));
          });
        }),
    );
    const promise = requestChatCompletion({
      ...BASE_REQUEST,
      signal: controller.signal,
      timeoutMs: 10_000,
      fetchImpl: fetchMock as unknown as typeof fetch,
    });
    controller.abort();
    await expect(promise).rejects.toMatchObject({ code: "cancelled" });
  });

  it("does not send an Authorization header for an empty key on localhost", async () => {
    const fetchMock = vi.fn(async () => completion('{"cards":[]}'));
    await requestChatCompletion({
      ...BASE_REQUEST,
      baseUrl: "http://localhost:11434/v1",
      apiKey: "",
      fetchImpl: fetchMock as unknown as typeof fetch,
    });
    const init = (fetchMock.mock.calls[0] as unknown as [string, RequestInit])[1];
    expect((init.headers as Record<string, string>).Authorization).toBeUndefined();
  });

  it("errors when there is no text content", async () => {
    const fetchMock = vi.fn(async () =>
      jsonResponse({ choices: [{ message: { content: "" } }] }),
    );
    await expect(
      requestChatCompletion({
        ...BASE_REQUEST,
        fetchImpl: fetchMock as unknown as typeof fetch,
      }),
    ).rejects.toMatchObject({ code: "provider" });
  });
});

describe("sanitizeErrorText", () => {
  it("redacts the key and bearer tokens and caps the message", () => {
    const text = sanitizeErrorText(
      `bad sk-secret-key Bearer abc.def ${"x".repeat(400)}`,
      "sk-secret-key",
    );
    expect(text).not.toContain("sk-secret-key");
    expect(text).not.toContain("Bearer abc.def");
    expect(text.length).toBeLessThanOrEqual(300);
  });
});

describe("testConnection", () => {
  it("sends a tiny non-JSON request and returns latency", async () => {
    const fetchMock = vi.fn(async () => completion("OK"));
    const result = await testConnection({
      baseUrl: "https://mock.test/v1",
      apiKey: "sk-test",
      model: "mock-model",
      fetchImpl: fetchMock as unknown as typeof fetch,
    });
    expect(result.model).toBe("mock-model");
    expect(result.latencyMs).toBeGreaterThanOrEqual(0);
    const init = (fetchMock.mock.calls[0] as unknown as [string, RequestInit])[1];
    const body = JSON.parse(String(init.body));
    expect(body.messages[0].content).toContain("OK");
    expect(body.max_tokens).toBe(16);
    expect(body.response_format).toBeUndefined();
  });
});
