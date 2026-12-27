"use client";

import { useMemo, useState } from "react";
import ReactMarkdown from "react-markdown";
import rehypeSanitize from "rehype-sanitize";
import remarkGfm from "remark-gfm";
import { previewIntervals, formatDue } from "@/lib/learning/fsrs";
import {
  DIFFICULTY_LABELS,
  KIND_LABELS,
  LANGUAGE_LABELS,
  RATING_LABELS,
  SOURCE_LABELS,
  type CodeCard,
  type RatingValue,
} from "@/lib/schema";
import type { SessionEntry } from "@/lib/session";
import { CodeBlock } from "./CodeBlock";
import {
  IconCheck,
  IconChevronDown,
  IconChevronUp,
  IconClock,
  IconFlag,
  IconSkip,
  IconStar,
  IconX,
} from "./icons";

export interface FeedCardProps {
  card: CodeCard;
  index: number;
  total: number;
  active: boolean;
  entry?: SessionEntry;
  ratingBusy: boolean;
  onSelect: (cardId: string, index: number) => void;
  onRate: (cardId: string, rating: RatingValue) => void;
  onToggleExplanation: (cardId: string) => void;
  onSkip: (cardId: string) => void;
  onNext: (cardId: string) => void;
  onToggleStar: (cardId: string) => void;
  onToggleFlag: (cardId: string) => void;
}

const OPTION_LETTERS = ["A", "B", "C", "D"] as const;

export function FeedCard({
  card,
  index,
  total,
  active,
  entry,
  ratingBusy,
  onSelect,
  onRate,
  onToggleExplanation,
  onSkip,
  onNext,
  onToggleStar,
  onToggleFlag,
}: FeedCardProps) {
  const selected = entry?.selected;
  const answered = selected !== undefined;
  const correct = answered && selected === card.answerIndex;
  const rating = entry?.rating;
  const [draft, setDraft] = useState("");
  const [writing, setWriting] = useState(false);
  const [revealed, setRevealed] = useState(false);
  const explanationOpen = Boolean(entry?.explanationOpen);
  const previews = useMemo(() => previewIntervals(card), [card]);

  const testId = (id: string) => (active ? id : undefined);

  return (
    <article
      className={`feed-card${answered ? " is-answered" : ""}`}
      data-testid={active ? "feed-card" : "feed-card-neighbor"}
      data-card-id={card.id}
      data-answered={answered ? "true" : "false"}
      aria-hidden={!active}
      inert={!active}
    >
      <div className="feed-card-head">
        <div className="feed-meta">
          <span className="ct-language-pill" data-lang={card.language}>
            {LANGUAGE_LABELS[card.language]}
          </span>
          <span className="feed-topic">{card.topic}</span>
          <span className="feed-dot" aria-hidden="true">
            ·
          </span>
          <span className="feed-kind">{KIND_LABELS[card.kind]}</span>
          <span
            className="ct-difficulty"
            title={`难度：${DIFFICULTY_LABELS[card.difficulty]}`}
            aria-label={`难度 ${DIFFICULTY_LABELS[card.difficulty]}`}
          >
            {[1, 2, 3].map((level) => (
              <span
                key={level}
                className={level <= card.difficulty ? "is-on" : ""}
                aria-hidden="true"
              />
            ))}
          </span>
        </div>
        <div className="feed-head-actions">
          <button
            type="button"
            className={`ct-icon-btn${card.starred ? " is-starred" : ""}`}
            data-testid={testId("star-card")}
            aria-label={card.starred ? "取消收藏" : "收藏这道题"}
            aria-pressed={Boolean(card.starred)}
            onClick={() => onToggleStar(card.id)}
          >
            <IconStar filled={Boolean(card.starred)} />
          </button>
          <button
            type="button"
            className={`ct-icon-btn${card.flagged ? " is-flagged" : ""}`}
            data-testid={testId("flag-card")}
            aria-label={card.flagged ? "取消标记这题有问题" : "标记这题有问题"}
            aria-pressed={Boolean(card.flagged)}
            onClick={() => onToggleFlag(card.id)}
          >
            <IconFlag filled={Boolean(card.flagged)} />
          </button>
          {!rating ? (
            <button
              type="button"
              className="ct-icon-btn"
              data-testid={testId("skip-card")}
              aria-label="跳过这题（不改 FSRS 排期）"
              onClick={() => onSkip(card.id)}
            >
              <IconSkip />
            </button>
          ) : null}
        </div>
      </div>

      <div className="feed-card-body">
        <CodeBlock code={card.code} language={card.language} />

        <h2 className="feed-question" data-testid={testId("question")}>
          {card.question}
        </h2>

        {!answered && !writing && (
          <button type="button" className="ct-expand-btn" onClick={() => setWriting(true)}>
            隐藏选项，先写预测
          </button>
        )}
        {writing && !answered && (
          <>
          <textarea aria-label="预测输出或写下推理" placeholder="写出预测的输出、推理或代码。草稿仅供本次对照。"
            rows={3} style={{ width: "100%", font: "inherit", borderRadius: 10, padding: 10 }}
            value={draft} maxLength={1500} onChange={event => setDraft(event.target.value)} />
          {!revealed && <button type="button" className="ct-expand-btn" onClick={() => setRevealed(true)}>
            对照选项并作答
          </button>}
          </>
        )}
        {answered && draft && <p style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>我的推理 · {draft}</p>}
        {answered && draft.trim() && card.kind === "predict_output" && card.expectedOutput && (
          <p>{draft.trim() === card.expectedOutput.trim() ? "预测文本一致" : "预测文本有差异"} · 参考输出 <code>{card.expectedOutput}</code></p>
        )}
        {(!writing || revealed || answered) && <div className="feed-options" role="group" aria-label="答案选项">
          {card.options.map((option, optionIndex) => {
            const isSelected = selected === optionIndex;
            const isCorrectOption = optionIndex === card.answerIndex;
            const className = [
              "feed-option",
              answered && isCorrectOption ? "is-correct-option" : "",
              answered && isSelected && !isCorrectOption ? "is-wrong-option" : "",
              isSelected ? "is-selected" : "",
            ]
              .filter(Boolean)
              .join(" ");
            return (
              <button
                key={optionIndex}
                type="button"
                className={className}
                data-testid={testId(`answer-option-${optionIndex}`)}
                disabled={answered}
                aria-pressed={isSelected}
                onClick={() => onSelect(card.id, optionIndex)}
              >
                <span className="feed-option-letter" aria-hidden="true">
                  {OPTION_LETTERS[optionIndex]}
                </span>
                <span className="feed-option-text">{option}</span>
                {answered && isCorrectOption ? (
                  <IconCheck size={16} className="feed-option-mark" />
                ) : null}
                {answered && isSelected && !isCorrectOption ? (
                  <IconX size={16} className="feed-option-mark" />
                ) : null}
              </button>
            );
          })}
        </div>}

        {answered ? (
          <>
            <div
              className={`feed-feedback ${correct ? "is-correct" : "is-wrong"}`}
              role="status"
              aria-live="polite"
              data-testid={testId("answer-feedback")}
            >
              <span className="feed-feedback-icon" aria-hidden="true">
                {correct ? <IconCheck /> : <IconX />}
              </span>
              <div>
                <strong>{correct ? "答对了" : "答错了"}</strong>
                {!correct ? (
                  <span>
                    {" "}
                    · 正确答案是 {OPTION_LETTERS[card.answerIndex]}
                  </span>
                ) : null}
                <p>
                  {correct
                    ? "解释一下为什么，再看要不要把它安排到更远的复习。"
                    : "先看解析找出关键坑点，再决定下次什么时候再见它。"}
                </p>
              </div>
            </div>

            <button
              type="button"
              className="ct-expand-btn"
              data-testid={testId("explanation-toggle")}
              aria-expanded={explanationOpen}
              aria-controls={`explanation-${card.id}`}
              onClick={() => onToggleExplanation(card.id)}
            >
              {explanationOpen ? "收起解析" : "看解析"}
              {explanationOpen ? <IconChevronUp /> : <IconChevronDown />}
            </button>

            {explanationOpen ? (
              <div
                className="ct-explanation"
                id={`explanation-${card.id}`}
                data-testid={testId("explanation")}
              >
                {card.expectedOutput !== undefined ? (
                  <div className="ct-expected">
                    <span>预期输出</span>
                    <code>{card.expectedOutput}</code>
                  </div>
                ) : null}
                <ReactMarkdown
                  remarkPlugins={[remarkGfm]}
                  rehypePlugins={[rehypeSanitize]}
                >
                  {card.explanation}
                </ReactMarkdown>
              </div>
            ) : null}

            {rating ? (
              <div className="feed-rated" data-testid={testId("rated-note")}>
                <div className="feed-rated-text">
                  <IconCheck />
                  <span>
                    已记录：{RATING_LABELS[rating]} · 下次复习 {formatDue(card.due)}
                  </span>
                </div>
                <button
                  type="button"
                  className="ct-btn ct-btn-ghost"
                  data-testid={testId("next-card")}
                  onClick={() => onNext(card.id)}
                >
                  继续下一题
                </button>
              </div>
            ) : (
              <div className="feed-rating">
                <div className="feed-rating-head">
                  <span>{correct ? "这道题你掌握得怎么样？" : "答错了，建议选「忘了」或「模糊」"}</span>
                  <span className="feed-rating-hint">自评后自动进入下一题</span>
                </div>
                <div className="feed-rating-grid">
                  {([1, 2, 3, 4] as RatingValue[]).map((value) => (
                    <button
                      key={value}
                      type="button"
                      className={`feed-rate-btn rate-${value}`}
                      data-testid={testId(`rating-${value}`)}
                      disabled={ratingBusy}
                      onClick={() => onRate(card.id, value)}
                    >
                      <span className="feed-rate-label">
                        {RATING_LABELS[value]}
                      </span>
                      <span className="feed-rate-interval">
                        {previews[value].label}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </>
        ) : (
          <p className="feed-idle-hint">
            <IconClock size={15} />
            先选一个答案，再查看解析与自评。跳过不改排期。
          </p>
        )}
      </div>

      <footer className="feed-card-foot">
        <span>
          第 {index + 1} / {total} 题
        </span>
        <span className="feed-source">
          {SOURCE_LABELS[card.source]}
          {card.model ? ` · ${card.model}` : ""}
          {card.editedAt ? " · 已编辑" : ""}
        </span>
      </footer>
    </article>
  );
}
