"use client";

import { useEffect, useRef, useState } from "react";
import { updateCardContent } from "@/lib/cards";
import { db } from "@/lib/db";
import {
  DIFFICULTY_LABELS,
  KIND_LABELS,
  LANGUAGES,
  LANGUAGE_LABELS,
  QUESTION_KINDS,
  type CodeCard,
  type Language,
  type QuestionKind,
} from "@/lib/schema";
import { Sheet } from "./Sheet";

export interface EditCardSheetProps {
  open: boolean;
  card: CodeCard | null;
  onClose: () => void;
  onSaved: (card: CodeCard) => void;
}

const LETTERS = ["A", "B", "C", "D"] as const;

export function EditCardSheet({ open, card, onClose, onSaved }: EditCardSheetProps) {
  const [language, setLanguage] = useState<Language>("javascript");
  const [topic, setTopic] = useState("");
  const [kind, setKind] = useState<QuestionKind>("predict_output");
  const [difficulty, setDifficulty] = useState<1 | 2 | 3>(1);
  const [code, setCode] = useState("");
  const [question, setQuestion] = useState("");
  const [options, setOptions] = useState<string[]>(["", "", "", ""]);
  const [answerIndex, setAnswerIndex] = useState<0 | 1 | 2 | 3>(0);
  const [explanation, setExplanation] = useState("");
  const [expectedOutput, setExpectedOutput] = useState("");
  const [tags, setTags] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const initializedFor = useRef<string | null>(null);

  useEffect(() => {
    if (!open || !card) {
      initializedFor.current = null;
      return;
    }
    if (initializedFor.current === card.id) return;
    initializedFor.current = card.id;
    setLanguage(card.language);
    setTopic(card.topic);
    setKind(card.kind);
    setDifficulty(card.difficulty);
    setCode(card.code);
    setQuestion(card.question);
    setOptions([...card.options]);
    setAnswerIndex(card.answerIndex);
    setExplanation(card.explanation);
    setExpectedOutput(card.expectedOutput ?? "");
    setTags(card.tags.join("，"));
    setError(null);
    setBusy(false);
  }, [open, card]);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!card || busy) return;
    setBusy(true);
    setError(null);
    const result = await updateCardContent(db, card.id, {
      language,
      topic,
      kind,
      difficulty,
      code,
      question,
      options: [options[0] ?? "", options[1] ?? "", options[2] ?? "", options[3] ?? ""],
      answerIndex,
      explanation,
      ...(kind === "predict_output" ? { expectedOutput } : {}),
      tags: tags
        .split(/[，,\n]/)
        .map((tag) => tag.trim())
        .filter(Boolean),
    });
    if (result.ok) {
      setBusy(false);
      onSaved(result.card);
    } else {
      setError(result.error);
      setBusy(false);
    }
  }

  return (
    <Sheet
      open={open && card !== null}
      onClose={onClose}
      title="编辑卡片"
      subtitle="保存后重新计算内容指纹；已排好的 FSRS 复习计划保留。"
      wide
    >
      {card ? (
        <form className="ct-edit-form" onSubmit={handleSubmit}>
          {error ? (
            <div className="ct-error-banner" role="alert" data-testid="edit-error">
              <div>
                <strong>没有保存</strong>
                <p>{error}</p>
              </div>
            </div>
          ) : null}

          <div className="ct-form-grid ct-form-grid-3">
            <label className="ct-field">
              <span className="ct-field-label">语言</span>
              <select
                className="ct-input"
                data-testid="edit-language"
                value={language}
                onChange={(event) => setLanguage(event.target.value as Language)}
              >
                {LANGUAGES.map((item) => (
                  <option key={item} value={item}>
                    {LANGUAGE_LABELS[item]}
                  </option>
                ))}
              </select>
            </label>
            <label className="ct-field">
              <span className="ct-field-label">题型</span>
              <select
                className="ct-input"
                data-testid="edit-kind"
                value={kind}
                onChange={(event) => setKind(event.target.value as QuestionKind)}
              >
                {QUESTION_KINDS.map((item) => (
                  <option key={item} value={item}>
                    {KIND_LABELS[item]}
                  </option>
                ))}
              </select>
            </label>
            <label className="ct-field">
              <span className="ct-field-label">难度</span>
              <select
                className="ct-input"
                data-testid="edit-difficulty"
                value={difficulty}
                onChange={(event) =>
                  setDifficulty(Number(event.target.value) as 1 | 2 | 3)
                }
              >
                {([1, 2, 3] as const).map((level) => (
                  <option key={level} value={level}>
                    {level} · {DIFFICULTY_LABELS[level]}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <label className="ct-field">
            <span className="ct-field-label">主题</span>
            <input
              className="ct-input"
              data-testid="edit-topic"
              value={topic}
              maxLength={40}
              onChange={(event) => setTopic(event.target.value)}
            />
          </label>

          <label className="ct-field">
            <span className="ct-field-label">代码（≤25 行，≤4000 字符）</span>
            <textarea
              className="ct-input ct-code-input"
              data-testid="edit-code"
              value={code}
              rows={9}
              spellCheck={false}
              onChange={(event) => setCode(event.target.value)}
            />
          </label>

          <label className="ct-field">
            <span className="ct-field-label">题干</span>
            <textarea
              className="ct-input"
              data-testid="edit-question"
              value={question}
              rows={2}
              maxLength={200}
              onChange={(event) => setQuestion(event.target.value)}
            />
          </label>

          <fieldset className="ct-field ct-fieldset">
            <legend className="ct-field-label">选项与正确答案</legend>
            <div className="ct-edit-options">
              {LETTERS.map((letter, index) => (
                <div className="ct-edit-option-row" key={letter}>
                  <span className="ct-edit-option-letter">{letter}</span>
                  <input
                    className="ct-input"
                    data-testid={`edit-option-${index}`}
                    value={options[index] ?? ""}
                    placeholder={`选项 ${letter}`}
                    onChange={(event) =>
                      setOptions((previous) => {
                        const next = [...previous];
                        next[index] = event.target.value;
                        return next;
                      })
                    }
                  />
                  <button
                    type="button"
                    className={`ct-answer-pick${answerIndex === index ? " is-active" : ""}`}
                    role="radio"
                    aria-checked={answerIndex === index}
                    aria-label={`将 ${letter} 设为正确答案`}
                    data-testid={`edit-answer-${index}`}
                    onClick={() => setAnswerIndex(index as 0 | 1 | 2 | 3)}
                  >
                    正确答案
                  </button>
                </div>
              ))}
            </div>
          </fieldset>

          <label className="ct-field">
            <span className="ct-field-label">解析（支持 Markdown）</span>
            <textarea
              className="ct-input"
              data-testid="edit-explanation"
              value={explanation}
              rows={4}
              onChange={(event) => setExplanation(event.target.value)}
            />
          </label>

          {kind === "predict_output" ? (
            <label className="ct-field">
              <span className="ct-field-label">expectedOutput（预测输出题必填）</span>
              <textarea
                className="ct-input ct-code-input"
                data-testid="edit-expected"
                value={expectedOutput}
                rows={2}
                spellCheck={false}
                onChange={(event) => setExpectedOutput(event.target.value)}
              />
            </label>
          ) : null}

          <label className="ct-field">
            <span className="ct-field-label">标签（用逗号分隔）</span>
            <input
              className="ct-input"
              data-testid="edit-tags"
              value={tags}
              onChange={(event) => setTags(event.target.value)}
            />
          </label>

          <p className="ct-form-note">
            校验会检查选项数量与唯一性、答案索引、代码安全黑名单、代码行数与长度、题干长度与上下文指代、解析长度，以及同语言题干重复。
          </p>

          <div className="ct-sheet-actions">
            <button type="button" className="ct-btn ct-btn-ghost" onClick={onClose}>
              取消
            </button>
            <button
              type="submit"
              className="ct-btn ct-btn-primary"
              data-testid="edit-save"
              disabled={busy}
            >
              {busy ? "保存中…" : "保存修改"}
            </button>
          </div>
        </form>
      ) : null}
    </Sheet>
  );
}
