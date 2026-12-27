"use client";

import { useEffect, useState, type ComponentType } from "react";
import { languageLabel, type Language } from "@/lib/schema";
import type { CodeHighlighterProps } from "./CodeHighlighter";

function lineCount(code: string): number {
  return code.trim().split(/\r\n|\r|\n/).length;
}

function PlainCode({ code }: { code: string }) {
  return (
    <pre className="ct-code-pre" tabIndex={0} aria-label="代码片段">
      {code.split(/\r\n|\r|\n/).map((line, index) => (
        <div className="ct-code-line" key={index}>
          <span className="ct-code-ln" aria-hidden="true">
            {index + 1}
          </span>
          <span className="ct-code-src">{line || " "}</span>
        </div>
      ))}
    </pre>
  );
}

export function CodeBlock({ code, language }: { code: string; language: Language }) {
  const [Highlighter, setHighlighter] = useState<ComponentType<CodeHighlighterProps> | null>(
    null,
  );

  useEffect(() => {
    let active = true;
    // Highlighting is split into its own chunk so the first card paints fast.
    import("./CodeHighlighter")
      .then((module) => {
        if (active) setHighlighter(() => module.default);
      })
      .catch(() => {
        // Fall back to the plain <pre> already on screen.
      });
    return () => {
      active = false;
    };
  }, []);

  return (
    <div className="ct-code-block">
      <div className="ct-code-head">
        <span className="ct-code-lang">{languageLabel(language)}</span>
        <span className="ct-code-lines">{lineCount(code)} 行</span>
      </div>
      {Highlighter ? <Highlighter code={code} language={language} /> : <PlainCode code={code} />}
    </div>
  );
}
