export type InlineFormatKind = 'text' | 'bold' | 'italic' | 'underline';

export interface InlineFormatSegment {
  kind: InlineFormatKind;
  value: string;
}

/**
 * Splits a plain-text segment (outside $...$ math) into safe inline formatting spans:
 * - **bold**
 * - __underline__
 * - *italic*
 * Unmatched markers stay untouched as literal characters so math/notes never break.
 */
export function parseInlineFormat(input: string): InlineFormatSegment[] {
  if (!input) return [];
  if (!input.includes('*') && !input.includes('__')) {
    return [{ kind: 'text', value: input }];
  }

  const regex = /(\*\*[^*\n]+?\*\*|__[^_\n]+?__|(?<!\*)\*[^*\n]+?\*(?!\*))/g;
  const parts = input.split(regex);
  const out: InlineFormatSegment[] = [];

  for (const part of parts) {
    if (!part) continue;
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      out.push({ kind: 'bold', value: part.slice(2, -2) });
    } else if (part.startsWith('__') && part.endsWith('__') && part.length > 4) {
      out.push({ kind: 'underline', value: part.slice(2, -2) });
    } else if (part.startsWith('*') && part.endsWith('*') && part.length > 2) {
      out.push({ kind: 'italic', value: part.slice(1, -1) });
    } else {
      out.push({ kind: 'text', value: part });
    }
  }
  return out;
}

export function stripInlineFormat(input: string): string {
  return input
    .replace(/\*\*([^*\n]+?)\*\*/g, '$1')
    .replace(/__([^_\n]+?)__/g, '$1')
    .replace(/(?<!\*)\*([^*\n]+?)\*(?!\*)/g, '$1')
    .replace(/^\$\$([\s\S]+?)\$\$$/, '$1')
    .replace(/^\$([^$\n]+?)\$$/, '$1');
}
