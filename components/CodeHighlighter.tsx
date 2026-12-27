"use client";

import Prism from "prismjs";
import "prismjs/components/prism-c";
import "prismjs/components/prism-cpp";
import "prismjs/components/prism-typescript";
import "prismjs/components/prism-python";
import "prismjs/components/prism-go";
import "prismjs/components/prism-sql";
import "prismjs/components/prism-rust";
import "prismjs/components/prism-java";
import { Highlight, type PrismTheme } from "prism-react-renderer";
import { LANGUAGE_PRISM, type Language } from "@/lib/schema";

const ctTheme: PrismTheme = {
  plain: { color: "#e7f2f5", backgroundColor: "transparent" },
  styles: [
    { types: ["comment", "prolog", "doctype", "cdata"], style: { color: "#6f8a95" } },
    { types: ["punctuation"], style: { color: "#a7bcc4" } },
    { types: ["property", "tag", "constant", "symbol", "deleted"], style: { color: "#f2a65a" } },
    { types: ["boolean", "number"], style: { color: "#f7c873" } },
    {
      types: ["selector", "attr-name", "string", "char", "builtin", "inserted"],
      style: { color: "#7cf7dc" },
    },
    { types: ["operator", "entity", "url", "variable"], style: { color: "#d7e3e8" } },
    { types: ["atrule", "attr-value", "keyword"], style: { color: "#8fb8ff" } },
    { types: ["function", "class-name"], style: { color: "#ffd479" } },
    { types: ["regex", "important"], style: { color: "#ff9f8a" } },
  ],
};

export interface CodeHighlighterProps {
  code: string;
  language: Language;
}

export default function CodeHighlighter({ code, language }: CodeHighlighterProps) {
  const grammar = LANGUAGE_PRISM[language];
  const supported = Boolean(Prism.languages[grammar]);
  return (
    <Highlight
      prism={Prism}
      theme={ctTheme}
      code={code}
      language={supported ? grammar : "plaintext"}
    >
      {({ className, style, tokens, getLineProps, getTokenProps }) => (
        <pre
          className={`ct-code-pre ${className}`}
          style={{ ...style, background: "transparent" }}
          tabIndex={0}
          aria-label="代码片段"
        >
          {tokens.map((line, lineIndex) => {
            const lineProps = getLineProps({ line });
            return (
              <div
                {...lineProps}
                key={lineIndex}
                className={`ct-code-line ${lineProps.className ?? ""}`}
              >
                <span className="ct-code-ln" aria-hidden="true">
                  {lineIndex + 1}
                </span>
                <span className="ct-code-src">
                  {line.map((token, tokenIndex) => (
                    <span {...getTokenProps({ token })} key={tokenIndex} />
                  ))}
                </span>
              </div>
            );
          })}
        </pre>
      )}
    </Highlight>
  );
}
