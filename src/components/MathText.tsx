import { Fragment, useMemo } from 'react';
import katex from 'katex';
import { parseInlineFormat } from '../utils/inlineFormat';

interface MathTextProps {
  text: string;
  className?: string;
  isRtlContext?: boolean;
}

interface Segment {
  kind: 'text' | 'inline-math' | 'block-math';
  value: string;
}

/**
 * Splits text containing $$block$$ and $inline$ LaTeX expressions into safe React segments.
 */
export function parseMathSegments(input: string): Segment[] {
  if (!input) return [];
  const regex = /(\$\$[\s\S]+?\$\$|\$[^$\n]+?\$)/g;
  const parts = input.split(regex);
  const out: Segment[] = [];

  for (const part of parts) {
    if (!part) continue;
    if (part.startsWith('$$') && part.endsWith('$$') && part.length > 4) {
      out.push({ kind: 'block-math', value: part.slice(2, -2).trim() });
    } else if (part.startsWith('$') && part.endsWith('$') && part.length > 2) {
      out.push({ kind: 'inline-math', value: part.slice(1, -1).trim() });
    } else {
      out.push({ kind: 'text', value: part });
    }
  }
  return out;
}

function renderMixedText(value: string, isRtlContext: boolean) {
  if (!isRtlContext) return value;
  // Isolate contiguous Latin/ASCII names, formulas, or Western numbers inside RTL paragraphs
  const parts = value.split(/([A-Za-z][A-Za-z0-9\s.'-]*|\d+(?:[.,:/-]\d+)*)/g);
  return parts.map((chunk, i) => {
    if (!chunk) return null;
    if (/^[A-Za-z0-9]/.test(chunk)) {
      return (
        <bdi key={i} dir="ltr" className="[unicode-bidi:isolate]">
          {chunk}
        </bdi>
      );
    }
    return <Fragment key={i}>{chunk}</Fragment>;
  });
}

function renderFormattedText(value: string, isRtlContext: boolean) {
  const spans = parseInlineFormat(value);
  return spans.map((sp, i) => {
    const content = renderMixedText(sp.value, isRtlContext);
    if (sp.kind === 'bold') return <strong key={i} className="font-bold">{content}</strong>;
    if (sp.kind === 'italic') return <em key={i} className="italic">{content}</em>;
    if (sp.kind === 'underline') return <u key={i} className="underline underline-offset-2">{content}</u>;
    return <Fragment key={i}>{content}</Fragment>;
  });
}

export default function MathText({ text, className, isRtlContext = false }: MathTextProps) {
  const segments = useMemo(() => parseMathSegments(text), [text]);

  return (
    <span className={className}>
      {segments.map((seg, idx) => {
        if (seg.kind === 'text') {
          return <Fragment key={idx}>{renderFormattedText(seg.value, isRtlContext)}</Fragment>;
        }
        const html = katex.renderToString(seg.value, {
          displayMode: seg.kind === 'block-math',
          throwOnError: false,
          trust: false,
          strict: 'ignore',
        });
        return (
          <span
            key={idx}
            dir="ltr"
            className={
              seg.kind === 'block-math'
                ? 'my-1.5 block text-center [unicode-bidi:isolate]'
                : 'inline-block px-0.5 align-middle [unicode-bidi:isolate]'
            }
            // Safe: KaTeX output with trust: false blocks HTML/URL injection; raw text stays as React text nodes
            dangerouslySetInnerHTML={{ __html: html }}
          />
        );
      })}
    </span>
  );
}
