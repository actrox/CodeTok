"use client";

import { useEffect, useMemo, useState } from "react";
import type { FeedFilter } from "@/lib/learning/queue";
import { LANGUAGES, LANGUAGE_LABELS, type CodeCard } from "@/lib/schema";
import { Sheet } from "./Sheet";

export interface FilterSheetProps {
  open: boolean;
  filter: FeedFilter;
  cards: CodeCard[];
  onApply: (filter: FeedFilter) => void;
  onClose: () => void;
}

export function FilterSheet({ open, filter, cards, onApply, onClose }: FilterSheetProps) {
  const [draft, setDraft] = useState<FeedFilter>(filter);

  useEffect(() => {
    if (open) setDraft(filter);
  }, [open, filter]);

  const topics = useMemo(() => {
    const counts = new Map<string, number>();
    for (const card of cards) {
      if (card.suspended) continue;
      if (draft.language !== "all" && card.language !== draft.language) continue;
      counts.set(card.topic, (counts.get(card.topic) ?? 0) + 1);
    }
    return Array.from(counts.entries())
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .map(([topic, count]) => ({ topic, count }));
  }, [cards, draft.language]);

  useEffect(() => {
    if (
      draft.topic !== "all" &&
      !topics.some((item) => item.topic === draft.topic)
    ) {
      setDraft((previous) => ({ ...previous, topic: "all" }));
    }
  }, [draft.topic, topics]);

  function apply(next: FeedFilter) {
    onApply(next);
    onClose();
  }

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="筛选题目"
      subtitle="只影响刷题队列与今日统计视图，不会删除任何卡片。"
    >
      <div className="ct-filter-group">
        <h3 className="ct-field-label">语言</h3>
        <div className="ct-chip-wrap" role="group" aria-label="按语言筛选">
          <button
            type="button"
            className={`ct-chip${draft.language === "all" ? " is-active" : ""}`}
            data-testid="filter-language-all"
            aria-pressed={draft.language === "all"}
            onClick={() => setDraft((previous) => ({ ...previous, language: "all" }))}
          >
            全部语言
          </button>
          {LANGUAGES.map((language) => (
            <button
              key={language}
              type="button"
              className={`ct-chip${draft.language === language ? " is-active" : ""}`}
              data-testid={`filter-language-${language}`}
              aria-pressed={draft.language === language}
              onClick={() => setDraft((previous) => ({ ...previous, language }))}
            >
              {LANGUAGE_LABELS[language]}
            </button>
          ))}
        </div>
      </div>

      <div className="ct-filter-group">
        <h3 className="ct-field-label">主题</h3>
        <div className="ct-chip-wrap ct-chip-scroll" role="group" aria-label="按主题筛选">
          <button
            type="button"
            className={`ct-chip${draft.topic === "all" ? " is-active" : ""}`}
            data-testid="filter-topic-all"
            aria-pressed={draft.topic === "all"}
            onClick={() => setDraft((previous) => ({ ...previous, topic: "all" }))}
          >
            全部主题
          </button>
          {topics.map(({ topic, count }) => (
            <button
              key={topic}
              type="button"
              className={`ct-chip${draft.topic === topic ? " is-active" : ""}`}
              data-testid={`filter-topic-${topic}`}
              aria-pressed={draft.topic === topic}
              onClick={() => setDraft((previous) => ({ ...previous, topic }))}
            >
              {topic}
              <span className="ct-chip-count">{count}</span>
            </button>
          ))}
        </div>
      </div>

      <div className="ct-sheet-actions">
        <button
          type="button"
          className="ct-btn ct-btn-ghost"
          data-testid="filter-reset"
          onClick={() => apply({ language: "all", topic: "all" })}
        >
          重置筛选
        </button>
        <button
          type="button"
          className="ct-btn ct-btn-primary"
          data-testid="filter-apply"
          onClick={() => apply(draft)}
        >
          应用筛选
        </button>
      </div>
    </Sheet>
  );
}
