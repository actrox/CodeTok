"use client";

import { useEffect, useId, useRef, type ReactNode } from "react";
import { IconX } from "./icons";

export interface SheetProps {
  open: boolean;
  title: string;
  subtitle?: string;
  onClose: () => void;
  children: ReactNode;
  wide?: boolean;
}

const FOCUSABLE =
  'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

export function Sheet({ open, title, subtitle, onClose, children, wide }: SheetProps) {
  const titleId = useId();
  const dialogRef = useRef<HTMLElement>(null);

  useEffect(() => {
    if (!open) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const dialog = dialogRef.current;
    const focusTimer = window.setTimeout(() => dialog?.focus(), 30);

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.stopPropagation();
        onClose();
        return;
      }
      if (event.key !== "Tab" || !dialog) return;
      const focusable = Array.from(
        dialog.querySelectorAll<HTMLElement>(FOCUSABLE),
      ).filter((element) => element.offsetParent !== null || element === document.activeElement);
      if (focusable.length === 0) {
        event.preventDefault();
        dialog.focus();
        return;
      }
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.clearTimeout(focusTimer);
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div className="ct-sheet-layer">
      <div className="ct-sheet-backdrop" aria-hidden="true" onClick={onClose} />
      <section
        ref={dialogRef}
        className={`ct-sheet${wide ? " ct-sheet-wide" : ""}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
      >
        <div className="ct-sheet-grip" aria-hidden="true" />
        <header className="ct-sheet-head">
          <div>
            <h2 id={titleId} className="ct-sheet-title">
              {title}
            </h2>
            {subtitle ? <p className="ct-sheet-subtitle">{subtitle}</p> : null}
          </div>
          <button type="button" className="ct-icon-btn" onClick={onClose} aria-label="关闭面板">
            <IconX />
          </button>
        </header>
        <div className="ct-sheet-body">{children}</div>
      </section>
    </div>
  );
}
