"use client";

import {Progress} from "@/lib/tokai/ModelTools";
import { useEffect, useMemo, useRef, useState } from "react";
import { generateCards, type GenerateOutcome, type GeneratePhase } from "@/lib/ai/generate";
import {
  baseUrlHost,
  isAiConfigured,
  sanitizeErrorText,
} from "@/lib/ai/client";
import { REASON_LABELS, type ValidationReason } from "@/lib/ai/validate";
import {
  DIFFICULTY_LABELS,
  KIND_LABELS,
  LANGUAGES,
  LANGUAGE_LABELS,
  QUESTION_KINDS,
  TOPIC_SUGGESTIONS,
  type CodeCard,
  type Language,
  type QuestionKind,
} from "@/lib/schema";
import type { AppSettings, KindPreference } from "@/lib/settings";
import {
  IconCheck,
  IconInfo,
  IconShield,
  IconSparkles,
  IconX,
} from "./icons";
import { Sheet } from "./Sheet";

export interface GenerateSheetProps {
  open: boolean;
  settings: AppSettings;
  apiKey: string;
  cards: CodeCard[];
  onClose: () => void;
  onGenerated: (outcome: GenerateOutcome) => void;
  onStartFeed: () => void;
  onOpenSettings: () => void;
}

const PHASE_LABELS: Record<GeneratePhase, string> = {
  requesting: "正在请求模型生成题目…",
  retrying_parse: "返回格式不合法，正在自动重试一次…",
  topping_up: "正在补足不重复的题目…",
  validating: "正在校验题目质量并去重…",
  saving: "正在写入本地题库…",
  done: "完成",
};

export function GenerateSheet({
  open,
  settings,
  apiKey,
  cards,
  onClose,
  onGenerated,
  onStartFeed,
  onOpenSettings,
}: GenerateSheetProps) {
  const [language, setLanguage] = useState<Language>("javascript");
  const [topic, setTopic] = useState("");
  const [difficulty, setDifficulty] = useState<1 | 2 | 3>(2);
  const [count, setCount] = useState(5);
  const [kind, setKind] = useState<KindPreference>(settings.defaultKind);
  const [busy, setBusy] = useState(false);
  const [phase, setPhase] = useState<GeneratePhase | null>(null);
  const [outcome, setOutcome] = useState<GenerateOutcome | null>(null);
  const [error, setError] = useState<string | null>(null);
  const controllerRef = useRef<AbortController | null>(null);
  const mountedRef = useRef(true);

  const aiConfigured = isAiConfigured(settings.baseUrl, apiKey, settings.model);
  const suggestions = TOPIC_SUGGESTIONS[language];

  const recentQuestions = useMemo(
    () =>
      cards
        .filter((card) => card.language === language)
        .sort((a, b) => b.createdAt - a.createdAt)
        .slice(0, 12)
        .map((card) => card.question),
    [cards, language],
  );

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      controllerRef.current?.abort();
    };
  }, []);

  useEffect(() => {
    if (!open || busy) return;
    setOutcome(null);
    setError(null);
    setPhase(null);
    setKind(settings.defaultKind);
    // Only reset the transient result when the sheet opens; keep the user's
    // language / topic / difficulty / count across opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const handleClose = () => {
    if (busy) {
      controllerRef.current?.abort();
    }
    onClose();
  };

  const resetResult = () => {
    setOutcome(null);
    setError(null);
    setPhase(null);
  };

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    if (!aiConfigured) {
      setError("AI 尚未配置：请先在设置里填写 Base URL、模型和 API Key。");
      return;
    }
    const safeCount = Math.max(1, Math.min(10, Math.round(count) || 1));
    setCount(safeCount);
    setError(null);
    setOutcome(null);
    setBusy(true);
    setPhase("requesting");

    const controller = new AbortController();
    controllerRef.current = controller;
    try {
      const result = await generateCards({
        language,
        topic: topic.trim(),
        difficulty,
        count: safeCount,
        kind,
        recentQuestions,
        settings: {
          provider: settings.provider,
          baseUrl: settings.baseUrl,
          apiKey,
          model: settings.model,
          jsonMode: settings.jsonMode,
        },
        signal: controller.signal,
        onProgress: (next) => {
          if (mountedRef.current) setPhase(next);
        },
      });
      if (!mountedRef.current) return;
      setOutcome(result);
      if (result.added > 0) {
        onGenerated(result);
      }
      if (result.record.status === "failed" || result.added === 0) {
        setError(
          result.cancelled
            ? "已取消生成。已发送的请求可能已产生供应商费用。"
            : result.error || result.record.error || "生成失败，请稍后重试。",
        );
      }
    } catch (caught) {
      if (!mountedRef.current) return;
      const message =
        caught instanceof Error ? caught.message : "生成失败，请稍后重试。";
      setError(sanitizeErrorText(message, apiKey));
    } finally {
      if (mountedRef.current) {
        setBusy(false);
        setPhase(null);
        controllerRef.current = null;
      }
    }
  }

  function cancelRequest() {
    controllerRef.current?.abort();
  }

  function startOver() {
    resetResult();
  }

  function goStudy() {
    onStartFeed();
    onClose();
  }

  const showSuccess =
    outcome !== null && outcome.added > 0 && outcome.record.status === "ok";
  const showShortfall =
    outcome !== null && outcome.added > 0 && outcome.record.status === "partial";
  const rejectionEntries = outcome
    ? (Object.entries(outcome.rejectionReasons) as [ValidationReason, number][])
    : [];

  return (
    <Sheet
      open={open}
      onClose={handleClose}
      title="生成一组代码题"
      subtitle="使用你自己的 OpenAI-compatible 接口；请求从浏览器直达供应商。"
    >
      {busy ? (
        <div className="ct-generate-progress" aria-live="polite">
          <div className="ct-spinner" aria-hidden="true" />
          <Progress/>
          <h3>{phase ? PHASE_LABELS[phase] : "正在生成…"}</h3>
          <p>
            {LANGUAGE_LABELS[language]} · {difficulty} 星难度 · {count} 张 ·{" "}
            {kind === "mixed" ? "混合题型" : KIND_LABELS[kind as QuestionKind]}
          </p>
          <p className="ct-generate-progress-hint">
            为了凑足 {count} 张不重复题，重复或缺席时会自动补足，最多共 3 次模型调用。每次请求最长等待
            60 秒；已发出的请求可能已被供应商计费，失败请求不会自动重试。
          </p>
          <button
            type="button"
            className="ct-btn ct-btn-ghost"
            data-testid="generate-cancel"
            onClick={cancelRequest}
          >
            取消请求
          </button>
        </div>
      ) : showSuccess && outcome ? (
        <div className="ct-generate-success" data-testid="generate-success">
          <div className="ct-success-icon" aria-hidden="true">
            <IconCheck size={30} />
          </div>
          <h3>入库 {outcome.added} 张</h3>
          <p className="ct-generate-success-sub">
            共 {outcome.rounds} 轮 · 总返回 {outcome.totalReturned} 张 · 跳过重复{" "}
            {outcome.skippedDuplicates} 张 · 未通过校验 {outcome.rejected} 张
          </p>
          {outcome.retriedParse ? (
            <p className="ct-note">
              模型首次输出无法解析，已自动修正重试一次并通过。
            </p>
          ) : null}
          {rejectionEntries.length > 0 ? (
            <div className="ct-rejection-list">
              <span>未通过校验的原因：</span>
              <ul>
                {rejectionEntries.map(([reason, value]) => (
                  <li key={reason}>
                    {REASON_LABELS[reason] ?? reason} × {value}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
          {outcome.record.tokens ? (
            <p className="ct-token-line">
              Token 用量：输入 {outcome.record.tokens.input ?? "—"} / 输出{" "}
              {outcome.record.tokens.output ?? "—"}
            </p>
          ) : null}
          <p className="ct-generate-success-hint">
            新题已保存在本机。今日新卡额度若已用完，新题会在额度恢复后进入队列。
          </p>
          <div className="ct-sheet-actions">
            <button
              type="button"
              className="ct-btn ct-btn-ghost"
              data-testid="generate-again"
              onClick={startOver}
            >
              再生成一组
            </button>
            <button
              type="button"
              className="ct-btn ct-btn-primary"
              data-testid="generate-go-study"
              onClick={goStudy}
            >
              <IconSparkles />
              去刷题
            </button>
          </div>
        </div>
      ) : showShortfall && outcome ? (
        <div className="ct-generate-shortfall" data-testid="generate-shortfall">
          <div className="ct-warning-icon" aria-hidden="true">
            <IconInfo size={30} />
          </div>
          <h3>
            只凑齐 {outcome.added} / {outcome.targetCount} 张
          </h3>
          <p className="ct-generate-shortfall-sub">
            已尝试 {outcome.rounds} 轮，共返回 {outcome.totalReturned} 张，仍缺少{" "}
            {outcome.targetCount - outcome.added} 张不重复题。有效的{" "}
            {outcome.added} 张已保存到本机。
          </p>
          {rejectionEntries.length > 0 ? (
            <div className="ct-rejection-list">
              <span>未通过校验的原因：</span>
              <ul>
                {rejectionEntries.map(([reason, value]) => (
                  <li key={reason}>
                    {REASON_LABELS[reason] ?? reason} × {value}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
          {outcome.record.tokens ? (
            <p className="ct-token-line">
              Token 用量：输入 {outcome.record.tokens.input ?? "—"} / 输出{" "}
              {outcome.record.tokens.output ?? "—"}
            </p>
          ) : null}
          <p className="ct-generate-shortfall-hint">
            CodeTok 不会拿重复题凑数。建议换一个模型、换一个主题，或稍后重试；已入库的题不会丢失。
          </p>
          <div className="ct-sheet-actions">
            <button
              type="button"
              className="ct-btn ct-btn-ghost"
              data-testid="generate-shortfall-retry"
              onClick={startOver}
            >
              重新生成
            </button>
            <button
              type="button"
              className="ct-btn ct-btn-primary"
              data-testid="generate-go-study"
              onClick={goStudy}
            >
              查看已入库
            </button>
          </div>
        </div>
      ) : (
        <form className="ct-generate-form" onSubmit={handleSubmit}>
          {error ? (
            <div className="ct-error-banner" role="alert" data-testid="generate-error">
              <IconX />
              <div>
                <strong>生成没有完成</strong>
                <p>{error}</p>
                <p className="ct-error-hint">
                  可以检查设置里的 Key、Base URL 与模型名，或稍后手动重试。CodeTok 不会自动重试失败请求。
                </p>
                <button
                  type="button"
                  className="ct-inline-link"
                  onClick={() => {
                    handleClose();
                    onOpenSettings();
                  }}
                >
                  去设置 AI →
                </button>
              </div>
            </div>
          ) : null}

          {!aiConfigured ? (
            <div className="ct-notice ct-notice-warn" data-testid="generate-unconfigured">
              <IconInfo />
              <div>
                <strong>AI 尚未配置</strong>
                <p>
                  首次打开会用预置题库。配置 Base URL、模型和 API Key
                  后，就能现场生成更多题。
                </p>
                <button
                  type="button"
                  className="ct-inline-link"
                  data-testid="generate-open-settings"
                  onClick={() => {
                    handleClose();
                    onOpenSettings();
                  }}
                >
                  去设置 AI →
                </button>
              </div>
            </div>
          ) : (
            <div className="ct-notice ct-notice-ok">
              <IconShield />
              <div>
                <strong>本次会使用你配置的 AI Key</strong>
                <p>
                  {settings.provider || "OpenAI-compatible"} ·{" "}
                  {settings.model || "未填写模型"}
                  {settings.baseUrl ? ` · ${baseUrlHost(settings.baseUrl)}` : ""}
                  。Key 只保存在浏览器本地，不进入导出文件，也不写日志。为凑足数量，重复/不合格时会自动补足，
                  最多共 3 次模型调用；每次都可能计费。
                </p>
              </div>
            </div>
          )}

          <div className="ct-form-grid">
            <label className="ct-field">
              <span className="ct-field-label">语言</span>
              <select
                className="ct-input"
                data-testid="generate-language"
                value={language}
                onChange={(event) => {
                  setLanguage(event.target.value as Language);
                  setTopic("");
                }}
              >
                {LANGUAGES.map((item) => (
                  <option key={item} value={item}>
                    {LANGUAGE_LABELS[item]}
                  </option>
                ))}
              </select>
            </label>

            <label className="ct-field">
              <span className="ct-field-label">题型偏好</span>
              <select
                className="ct-input"
                data-testid="generate-kind"
                value={kind}
                onChange={(event) => setKind(event.target.value as KindPreference)}
              >
                <option value="mixed">混合（mixed）</option>
                {QUESTION_KINDS.map((item) => (
                  <option key={item} value={item}>
                    {KIND_LABELS[item]}（{item}）
                  </option>
                ))}
              </select>
            </label>
          </div>

          <div className="ct-field">
            <label htmlFor="codetok-generate-topic" className="ct-field-label">
              主题（可留空，由 AI 自选）
            </label>
            <input
              id="codetok-generate-topic"
              className="ct-input"
              data-testid="generate-topic"
              value={topic}
              maxLength={40}
              placeholder={`例如：${suggestions[0]}`}
              onChange={(event) => setTopic(event.target.value)}
            />
            <div className="ct-chip-wrap ct-chip-tight" aria-label="主题建议">
              <button
                type="button"
                className={`ct-chip${topic === "" ? " is-active" : ""}`}
                aria-pressed={topic === ""}
                onClick={() => setTopic("")}
              >
                由 AI 自选
              </button>
              {suggestions.map((item) => (
                <button
                  key={item}
                  type="button"
                  className={`ct-chip${topic === item ? " is-active" : ""}`}
                  aria-pressed={topic === item}
                  onClick={() => setTopic(item)}
                >
                  {item}
                </button>
              ))}
            </div>
          </div>

          <div className="ct-field">
            <span className="ct-field-label">难度</span>
            <div className="ct-segmented" role="group" aria-label="难度">
              {([1, 2, 3] as const).map((level) => (
                <button
                  key={level}
                  type="button"
                  className={`ct-segment${difficulty === level ? " is-active" : ""}`}
                  data-testid={`generate-difficulty-${level}`}
                  aria-pressed={difficulty === level}
                  onClick={() => setDifficulty(level)}
                >
                  {level} · {DIFFICULTY_LABELS[level]}
                </button>
              ))}
            </div>
          </div>

          <div className="ct-field">
            <span className="ct-field-label">数量（1–10 张）</span>
            <div className="ct-stepper">
              <button
                type="button"
                className="ct-stepper-btn"
                aria-label="减少数量"
                onClick={() => setCount((value) => Math.max(1, value - 1))}
                disabled={count <= 1}
              >
                −
              </button>
              <input
                type="number"
                className="ct-stepper-input"
                data-testid="generate-count"
                min={1}
                max={10}
                value={count}
                onChange={(event) => {
                  const value = Number(event.target.value);
                  if (Number.isFinite(value)) setCount(Math.min(10, Math.max(1, Math.round(value))));
                }}
                aria-label="生成数量"
              />
              <button
                type="button"
                className="ct-stepper-btn"
                aria-label="增加数量"
                onClick={() => setCount((value) => Math.min(10, value + 1))}
                disabled={count >= 10}
              >
                +
              </button>
              <span className="ct-stepper-hint">默认 5 张；宁少勿滥，模型可能返回更少。</span>
            </div>
          </div>

          <p className="ct-form-note">
            生成后会立即在本机校验：选项数量与唯一性、答案索引、代码安全黑名单、行数与长度、题干自包含、解析长度，以及预测输出题必须提供 expectedOutput 等。未通过的题不会入库。
          </p>

          <div className="ct-sheet-actions">
            <button type="button" className="ct-btn ct-btn-ghost" onClick={handleClose}>
              取消
            </button>
            <button
              type="submit"
              className="ct-btn ct-btn-primary"
              data-testid="generate-submit"
              disabled={!aiConfigured}
            >
              <IconSparkles />
              {error ? "重试生成" : `生成 ${count} 张`}
            </button>
          </div>
        </form>
      )}
    </Sheet>
  );
}
