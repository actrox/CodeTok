"use client";

import {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useRef,
  type ReactNode,
} from "react";
import type { CodeCard, RatingValue } from "@/lib/schema";
import type { SessionMap } from "@/lib/session";
import { FeedCard } from "./FeedCard";

export interface FeedDeckHandle {
  scrollToIndex: (index: number, behavior?: ScrollBehavior) => void;
}

export interface FeedDeckProps {
  queue: CodeCard[];
  activeIndex: number;
  visible: boolean;
  session: SessionMap;
  ratingBusyCardId: string | null;
  onActiveIndexChange: (index: number) => void;
  onSelect: (cardId: string, index: number) => void;
  onRate: (cardId: string, rating: RatingValue) => void;
  onToggleExplanation: (cardId: string) => void;
  onSkip: (cardId: string) => void;
  onNext: (cardId: string) => void;
  onToggleStar: (cardId: string) => void;
  onToggleFlag: (cardId: string) => void;
  endContent: ReactNode;
}

export const FeedDeck = forwardRef<FeedDeckHandle, FeedDeckProps>(function FeedDeck(
  {
    queue,
    activeIndex,
    visible,
    session,
    ratingBusyCardId,
    onActiveIndexChange,
    onSelect,
    onRate,
    onToggleExplanation,
    onSkip,
    onNext,
    onToggleStar,
    onToggleFlag,
    endContent,
  },
  ref,
) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const rafRef = useRef<number | null>(null);
  const lastReportedRef = useRef(activeIndex);
  const wasVisibleRef = useRef(visible);

  useImperativeHandle(
    ref,
    () => ({
      scrollToIndex(index: number, behavior: ScrollBehavior = "smooth") {
        const element = scrollRef.current;
        if (!element) return;
        const clamped = Math.max(0, Math.min(index, queue.length));
        const reduced =
          typeof window.matchMedia === "function" &&
          window.matchMedia("(prefers-reduced-motion: reduce)").matches;
        element.scrollTo({
          top: clamped * element.clientHeight,
          behavior: reduced ? "auto" : behavior,
        });
      },
    }),
    [queue.length],
  );

  useEffect(() => {
    lastReportedRef.current = activeIndex;
  }, [activeIndex]);

  useEffect(() => {
    const element = scrollRef.current;
    if (!element) return;
    if (visible && !wasVisibleRef.current) {
      // The deck stays mounted while other tabs are open; restore the exact
      // card position when it becomes visible again.
      const top = activeIndex * element.clientHeight;
      if (Math.abs(element.scrollTop - top) > 1) element.scrollTop = top;
      lastReportedRef.current = activeIndex;
    }
    wasVisibleRef.current = visible;
  }, [visible, activeIndex]);

  useEffect(() => {
    return () => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    };
  }, []);

  const handleScroll = () => {
    if (rafRef.current !== null) return;
    rafRef.current = requestAnimationFrame(() => {
      rafRef.current = null;
      const element = scrollRef.current;
      if (!element) return;
      const height = element.clientHeight || 1;
      const index = Math.max(
        0,
        Math.min(queue.length, Math.round(element.scrollTop / height)),
      );
      if (index !== lastReportedRef.current) {
        lastReportedRef.current = index;
        onActiveIndexChange(index);
      }
    });
  };

  return (
    <div
      ref={scrollRef}
      className="feed-deck"
      onScroll={handleScroll}
      tabIndex={-1}
      aria-label="题目卡片流，上下滑动切换"
    >
      {queue.map((card, index) => {
        const near = Math.abs(index - activeIndex) <= 1;
        const active = index === activeIndex;
        return (
          <section
            key={card.id}
            className="feed-slide"
            data-index={index}
            data-active={active ? "true" : "false"}
            aria-label={`第 ${index + 1} 题，共 ${queue.length} 题`}
          >
            {near ? (
              <FeedCard
                card={card}
                index={index}
                total={queue.length}
                active={active}
                entry={session[card.id]}
                ratingBusy={ratingBusyCardId === card.id}
                onSelect={onSelect}
                onRate={onRate}
                onToggleExplanation={onToggleExplanation}
                onSkip={onSkip}
                onNext={onNext}
                onToggleStar={onToggleStar}
                onToggleFlag={onToggleFlag}
              />
            ) : (
              <div className="feed-placeholder" aria-hidden="true" />
            )}
          </section>
        );
      })}
      <section
        className="feed-slide feed-slide-end"
        data-index={queue.length}
        data-active={activeIndex === queue.length ? "true" : "false"}
        aria-label="队列结束"
      >
        {activeIndex >= queue.length - 1 ? (
          endContent
        ) : (
          <div className="feed-placeholder" aria-hidden="true" />
        )}
      </section>
    </div>
  );
});
