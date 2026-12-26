import { Fragment, useMemo } from 'react';
import katex from 'katex';

interface MathTextProps {
  text: string;
  className?: string;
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

export default function MathText({ text, className }: MathTextProps) {
  const segments = useMemo(() => parseMathSegments(text), [text]);

  return (
    <span className={className}>
      {segments.map((seg, idx) => {
        if (seg.kind === 'text') {
          return <Fragment key={idx}>{seg.value}</Fragment>;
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
            className={seg.kind === 'block-math' ? 'my-1.5 block text-center' : 'inline-block px-0.5 align-middle'}
            // Safe: KaTeX output with trust: false blocks HTML/URL injection; raw text stays as React text nodes
            dangerouslySetInnerHTML={{ __html: html }}
          />
        );
      })}
    </span>
  );
}
