"use client";

import { useEffect, useMemo, useState } from "react";
import { formatDue, STATE_LABELS } from "@/lib/learning/fsrs";
import {
  DIFFICULTY_LABELS,
  KIND_LABELS,
  LANGUAGES,
  LANGUAGE_LABELS,
  SOURCE_LABELS,
  type Attempt,
  type CodeCard,
  type Language,
} from "@/lib/schema";
import {
  IconEdit,
  IconPause,
  IconPlay,
  IconSearch,
  IconStar,
  IconTrash,
} from "./icons";

export type LibraryStatus =
  | "all"
  | "due"
  | "new"
  | "starred"
  | "suspended"
  | "wrong"
  | "flagged";

export interface LibraryViewProps {
  cards: CodeCard[];
  attempts: Attempt[];
  onEdit: (card: CodeCard) => void;
  onDelete: (card: CodeCard) => void;
  onToggleStar: (cardId: string) => void;
  onToggleSuspend: (cardId: string) => void;
}

const STATUS_LABELS: Record<LibraryStatus, string> = {
  all: "全部状态",
  due: "已到期",
  new: "新卡",
  starred: "已收藏",
  suspended: "已暂停",
  wrong: "错题",
  flagged: "已标记问题",
};

function isDue(card: CodeCard, now: number): boolean {
  return !card.suspended && card.srs.state !== 0 && card.due <= now;
}

function codePreview(code: string): string {
  const lines = code.trim().split(/\r\n|\r|\n/);
  const preview = lines.slice(0, 4).join("\n");
  return lines.length > 4 ? `${preview}\n…` : preview;
}

export function LibraryView({
  cards,
  attempts,
  onEdit,
  onDelete,
  onToggleStar,
  onToggleSuspend,
}: LibraryViewProps) {
  const [query, setQuery] = useState("");
  const [language, setLanguage] = useState<Language | "all">("all");
  const [topic, setTopic] = useState<string | "all">("all");
  const [status, setStatus] = useState<LibraryStatus>("all");
  const now = Date.now();

  const wrongIds = useMemo(() => {
    const set = new Set<string>();
    for (const attempt of attempts) {
      if (attempt.correct === false) set.add(attempt.cardId);
    }
    return set;
  }, [attempts]);

  const topics = useMemo(() => {
    const set = new Set<string>();
    for (const card of cards) set.add(card.topic);
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [cards]);

  useEffect(() => {
    if (topic !== "all" && !topics.includes(topic)) setTopic("all");
  }, [topic, topics]);

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return cards
      .filter((card) => {
        if (language !== "all" && card.language !== language) return false;
        if (topic !== "all" && card.topic !== topic) return false;
        if (status === "due" && !isDue(card, now)) return false;
        if (status === "new" && card.srs.state !== 0) return false;
        if (status === "starred" && !card.starred) return false;
        if (status === "suspended" && !card.suspended) return false;
        if (status === "wrong" && !wrongIds.has(card.id)) return false;
        if (status === "flagged" && !card.flagged) return false;
        if (needle) {
          const haystack = [
            card.question,
            card.code,
            card.topic,
            card.explanation,
            ...card.tags,
            ...card.options,
          ]
            .join("\n")
            .toLowerCase();
          if (!haystack.includes(needle)) return false;
        }
        return true;
      })
      .sort((a, b) => b.createdAt - a.createdAt || a.id.localeCompare(b.id));
  }, [cards, language, topic, status, query, wrongIds, now]);

  const filtersActive =
    query.trim() !== "" || language !== "all" || topic !== "all" || status !== "all";

  function resetFilters() {
    setQuery("");
    setLanguage("all");
    setTopic("all");
    setStatus("all");
  }

  return (
    <div className="ct-library-view" data-testid="library-view">
      <div className="ct-library-toolbar">
        <div className="ct-library-heading">
          <div>
            <p className="ct-view-kicker">Library</p>
            <h1 className="ct-view-title">卡库</h1>
          </div>
          <span className="ct-count-pill">
            {filtered.length} / {cards.length}
          </span>
        </div>

        <div className="ct-search">
          <IconSearch />
          <input
            type="search"
            className="ct-search-input"
            placeholder="搜索题干、代码、主题或标签…"
            aria-label="搜索卡片"
            data-testid="library-search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
        </div>

        <div className="ct-library-filters">
          <label className="ct-field ct-field-compact">
            <span className="ct-field-label">语言</span>
            <select
              className="ct-input"
              aria-label="按语言筛选"
              data-testid="library-language"
              value={language}
              onChange={(event) =>
                setLanguage(event.target.value as Language | "all")
              }
            >
              <option value="all">全部语言</option>
              {LANGUAGES.map((item) => (
                <option key={item} value={item}>
                  {LANGUAGE_LABELS[item]}
                </option>
              ))}
            </select>
          </label>
          <label className="ct-field ct-field-compact">
            <span className="ct-field-label">主题</span>
            <select
              className="ct-input"
              aria-label="按主题筛选"
              data-testid="library-topic"
              value={topic}
              onChange={(event) => setTopic(event.target.value)}
            >
              <option value="all">全部主题</option>
              {topics.map((item) => (
                <option key={item} value={item}>
                  {item}
                </option>
              ))}
            </select>
          </label>
          <label className="ct-field ct-field-compact">
            <span className="ct-field-label">状态</span>
            <select
              className="ct-input"
              aria-label="按状态筛选"
              data-testid="library-status"
              value={status}
              onChange={(event) =>
                setStatus(event.target.value as LibraryStatus)
              }
            >
              {(Object.keys(STATUS_LABELS) as LibraryStatus[]).map((item) => (
                <option key={item} value={item}>
                  {STATUS_LABELS[item]}
                </option>
              ))}
            </select>
          </label>
        </div>

        {filtersActive ? (
          <button
            type="button"
            className="ct-inline-link"
            data-testid="library-reset"
            onClick={resetFilters}
          >
            清除筛选
          </button>
        ) : null}
      </div>

      {cards.length === 0 ? (
        <div className="ct-empty" data-testid="library-empty">
          <h2>卡库还是空的</h2>
          <p>
            可以在设置里导入预置题库，或配置 AI 后生成一组新题。生成和导入的卡片都会保存在本机。
          </p>
        </div>
      ) : filtered.length === 0 ? (
        <div className="ct-empty" data-testid="library-no-results">
          <h2>没有符合条件的卡片</h2>
          <p>试试换一个关键词，或清除上面的筛选。</p>
          <button type="button" className="ct-btn ct-btn-ghost" onClick={resetFilters}>
            清除筛选
          </button>
        </div>
      ) : (
        <ul className="ct-library-list">
          {filtered.map((card) => {
            const due = isDue(card, now);
            const stateLabel = STATE_LABELS[card.srs.state];
            const wrong = wrongIds.has(card.id);
            return (
              <li
                key={card.id}
                className={`ct-library-card${card.suspended ? " is-suspended" : ""}`}
                data-testid="library-card"
                data-card-id={card.id}
              >
                <div className="ct-library-card-top">
                  <div className="ct-library-meta">
                    <span className="ct-language-pill" data-lang={card.language}>
                      {LANGUAGE_LABELS[card.language]}
                    </span>
                    <span className="ct-library-topic">{card.topic}</span>
                    <span className="ct-library-kind">{KIND_LABELS[card.kind]}</span>
                    <span className="ct-library-difficulty">
                      {DIFFICULTY_LABELS[card.difficulty]}
                    </span>
                    <span className="ct-library-source">
                      {SOURCE_LABELS[card.source]}
                      {card.model ? ` · ${card.model}` : ""}
                    </span>
                  </div>
                  <div className="ct-library-actions">
                    <button
                      type="button"
                      className={`ct-icon-btn${card.starred ? " is-starred" : ""}`}
                      data-testid="library-star"
                      aria-label={card.starred ? "取消收藏" : "收藏"}
                      aria-pressed={Boolean(card.starred)}
                      onClick={() => onToggleStar(card.id)}
                    >
                      <IconStar filled={Boolean(card.starred)} />
                    </button>
                    <button
                      type="button"
                      className="ct-icon-btn"
                      data-testid="library-edit"
                      aria-label="编辑卡片"
                      onClick={() => onEdit(card)}
                    >
                      <IconEdit />
                    </button>
                    <button
                      type="button"
                      className="ct-icon-btn"
                      data-testid="library-suspend"
                      aria-label={card.suspended ? "恢复卡片" : "暂停卡片"}
                      onClick={() => onToggleSuspend(card.id)}
                    >
                      {card.suspended ? <IconPlay /> : <IconPause />}
                    </button>
                    <button
                      type="button"
                      className="ct-icon-btn ct-icon-danger"
                      data-testid="library-delete"
                      aria-label="删除卡片"
                      onClick={() => onDelete(card)}
                    >
                      <IconTrash />
                    </button>
                  </div>
                </div>

                <h2 className="ct-library-question">{card.question}</h2>
                <pre className="ct-library-code" aria-label="代码预览">
                  <code>{codePreview(card.code)}</code>
                </pre>
                <div className="ct-library-answer">
                  <span>正确答案</span>
                  <strong>
                    {"ABCD"[card.answerIndex]}. {card.options[card.answerIndex]}
                  </strong>
                </div>
                <div className="ct-library-card-foot">
                  <span className={`ct-state-badge state-${card.srs.state}`}>
                    {stateLabel}
                    {card.srs.state !== 0
                      ? due
                        ? " · 已到期"
                        : ` · ${formatDue(card.due)}后`
                      : ""}
                  </span>
                  {card.suspended ? <span className="ct-tag">已暂停</span> : null}
                  {card.starred ? <span className="ct-tag">已收藏</span> : null}
                  {card.flagged ? <span className="ct-tag">已标记问题</span> : null}
                  {wrong ? <span className="ct-tag ct-tag-warn">做错过</span> : null}
                  {card.tags.map((tag) => (
                    <span className="ct-tag" key={tag}>
                      {tag}
                    </span>
                  ))}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
