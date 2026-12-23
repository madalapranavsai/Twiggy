"use client";

import { memo, Fragment, type ReactNode } from "react";

/**
 * Lightweight, XSS-safe markdown renderer tailored for Genie chat replies:
 * renders headings, bullet/numbered lists, bold, italic, inline code pills
 * (highlighting R001 / D0001 / CONF-* / ORD-*), and crisp ₹ price accents.
 */
function renderInline(text: string): ReactNode[] {
  const tokenRegex = /(\*\*[^*]+\*\*|`[^`]+`|\*[^*]+\*|₹[\d,]+(?:\.\d{1,2})?)/g;
  const parts = text.split(tokenRegex);

  return parts.map((part, idx) => {
    if (!part) return null;
    if (part.startsWith("**") && part.endsWith("**") && part.length > 4) {
      return (
        <strong key={idx} className="font-semibold text-[#1C1917]">
          {part.slice(2, -2)}
        </strong>
      );
    }
    if (part.startsWith("`") && part.endsWith("`") && part.length > 2) {
      return (
        <code
          key={idx}
          className="px-1.5 py-0.5 mx-0.5 rounded-md bg-[#F4EFE6] border border-[#E8E0D5] font-mono text-[12px] text-[#9A3412]"
        >
          {part.slice(1, -1)}
        </code>
      );
    }
    if (part.startsWith("*") && part.endsWith("*") && part.length > 2) {
      return (
        <em key={idx} className="italic text-[#44403C]">
          {part.slice(1, -1)}
        </em>
      );
    }
    if (part.startsWith("₹")) {
      return (
        <span
          key={idx}
          className="font-mono font-semibold text-[#C2410C] bg-orange-50 px-1 py-0.2 rounded"
        >
          {part}
        </span>
      );
    }
    return <Fragment key={idx}>{part}</Fragment>;
  });
}

export const MessageMarkdown = memo(function MessageMarkdown({
  content,
}: {
  content: string;
}) {
  const lines = content.split("\n");
  const blocks: ReactNode[] = [];
  let listItems: string[] = [];
  let ordered = false;

  const flushList = (keyPrefix: number) => {
    if (listItems.length === 0) return;
    const Tag = ordered ? "ol" : "ul";
    blocks.push(
      <Tag
        key={`list-${keyPrefix}`}
        className={`my-2 space-y-1.5 pl-4 ${
          ordered ? "list-decimal" : "list-disc marker:text-[#EA580C]"
        }`}
      >
        {listItems.map((item, idx) => (
          <li key={idx} className="text-[14px] leading-relaxed text-[#292524]">
            {renderInline(item)}
          </li>
        ))}
      </Tag>
    );
    listItems = [];
  };

  lines.forEach((rawLine, i) => {
    const line = rawLine.trimEnd();
    const bulletMatch = line.match(/^\s*[-*•]\s+(.*)$/);
    const numMatch = line.match(/^\s*\d+\.\s+(.*)$/);

    if (bulletMatch) {
      if (ordered && listItems.length > 0) flushList(i);
      ordered = false;
      listItems.push(bulletMatch[1]);
      return;
    }
    if (numMatch) {
      if (!ordered && listItems.length > 0) flushList(i);
      ordered = true;
      listItems.push(numMatch[1]);
      return;
    }

    flushList(i);

    if (!line.trim()) {
      blocks.push(<div key={`sp-${i}`} className="h-2" />);
      return;
    }

    const headingMatch = line.match(/^#{1,3}\s+(.*)$/);
    if (headingMatch) {
      blocks.push(
        <h4
          key={`h-${i}`}
          className="font-display font-semibold text-[15px] text-[#1C1917] mt-2.5 mb-1"
        >
          {renderInline(headingMatch[1])}
        </h4>
      );
      return;
    }

    blocks.push(
      <p key={`p-${i}`} className="text-[14px] leading-relaxed text-[#292524]">
        {renderInline(line)}
      </p>
    );
  });

  flushList(lines.length);

  return <div className="space-y-0.5">{blocks}</div>;
});
