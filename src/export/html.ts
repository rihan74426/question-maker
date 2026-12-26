import katex from 'katex';
import { PAPER_SIZES_MM, QuestionPaper } from '../types';
import {
  formatOptionLabel,
  formatQuestionNumber,
  toLocalDigits,
} from '../utils/numbering';
import {
  calculatePaperTotalMarks,
  calculateQuestionMarks,
  downloadBlob,
  safeFilename,
} from '../utils/storage';

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function renderTextWithMathHtml(input: string): string {
  if (!input) return '';
  const regex = /(\$\$[\s\S]+?\$\$|\$[^$\n]+?\$)/g;
  return input
    .split(regex)
    .map((part) => {
      if (!part) return '';
      if (
        (part.startsWith('$$') && part.endsWith('$$') && part.length > 4) ||
        (part.startsWith('$') && part.endsWith('$') && part.length > 2)
      ) {
        const displayMode = part.startsWith('$$');
        const expr = displayMode ? part.slice(2, -2).trim() : part.slice(1, -1).trim();
        return katex.renderToString(expr, {
          displayMode,
          throwOnError: false,
          trust: false,
          strict: 'ignore',
        });
      }
      return escapeHtml(part);
    })
    .join('');
}

export function exportPaperToHtml(paper: QuestionPaper): void {
  const lang = paper.settings.paperLang;
  const dir = lang === 'ar' ? 'rtl' : 'ltr';
  const sizeMeta = PAPER_SIZES_MM[paper.settings.size];
  const totalMarks = calculatePaperTotalMarks(paper);

  let qCounter = 0;
  const bodyHtml = paper.questions
    .map((q) => {
      if (q.kind === 'section') {
        return `<div class="section"><strong>${escapeHtml(q.text)}</strong>${
          q.subtitle ? ` <span class="sub">(${escapeHtml(q.subtitle)})</span>` : ''
        }</div>`;
      }
      qCounter += 1;
      const num = formatQuestionNumber(qCounter - 1, paper.settings.numberingStyle);
      const qMarks = calculateQuestionMarks(q);

      let extra = '';
      if (q.kind === 'mcq' && q.options) {
        const cols = q.mcqCols === 4 ? 4 : q.mcqCols === 1 ? 1 : 2;
        extra = `<div class="mcq-grid" style="grid-template-columns: repeat(${cols}, minmax(0, 1fr));">${q.options
          .map(
            (opt, idx) =>
              `<div><strong>${escapeHtml(formatOptionLabel(idx, lang))}</strong> ${renderTextWithMathHtml(
                opt
              )}</div>`
          )
          .join('')}</div>`;
      } else if (q.kind === 'cq' && q.parts) {
        extra = `<div class="cq-parts">${q.parts
          .map(
            (p) =>
              `<div class="cq-part"><span><strong>(${escapeHtml(
                p.label
              )})</strong> ${renderTextWithMathHtml(p.text)}</span><span>[${escapeHtml(
                toLocalDigits(p.marks, lang)
              )}]</span></div>`
          )
          .join('')}</div>`;
      } else if (q.kind === 'short' && q.lines && q.lines > 0) {
        extra = Array.from({ length: Math.min(q.lines, 5) })
          .map(() => `<div class="write-line"></div>`)
          .join('');
      } else if (q.kind === 'writing') {
        const cols = Math.max(2, Math.min(8, q.boxCount || 6));
        const rows = Math.max(1, Math.min(4, q.boxRows || 2));
        const trace = (q.traceText || '').trim().split(/\s+/).filter(Boolean);
        extra = `<div class="trace-grid" style="grid-template-columns: repeat(${cols}, 1fr);">${Array.from(
          { length: cols * rows }
        )
          .map((_, idx) => {
            const ch = idx < cols ? trace[idx] ?? '' : '';
            return `<div class="trace-cell">${escapeHtml(ch)}</div>`;
          })
          .join('')}</div>`;
      }

      return `<div class="q-item"><div class="q-head"><div><strong>${escapeHtml(
        num
      )}</strong> ${renderTextWithMathHtml(q.text)}</div><span class="marks">[${escapeHtml(
        toLocalDigits(qMarks, lang)
      )}]</span></div>${extra}</div>`;
    })
    .join('\n');

  const html = `<!doctype html>
<html lang="${escapeHtml(lang)}" dir="${dir}">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${escapeHtml(paper.title)}</title>
  <link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/katex@0.16.22/dist/katex.min.css" />
  <style>
    @page { size: ${sizeMeta.width}mm ${sizeMeta.height}mm; margin: ${paper.settings.marginMm}mm; }
    body { font-family: "Noto Serif Bengali", "Amiri", "Plus Jakarta Sans", serif; font-size: ${paper.settings.fontSizePt}pt; color: #111; margin: 0 auto; max-width: ${sizeMeta.width}mm; padding: ${paper.settings.marginMm}mm; line-height: 1.55; }
    .head { text-align: center; border-bottom: 1.5px solid #1e293b; padding-bottom: 8px; margin-bottom: 12px; }
    .head h1 { margin: 0; font-size: 1.4em; }
    .meta { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 8px; font-weight: 600; font-size: 0.92em; margin-top: 6px; padding-top: 6px; border-top: 1px solid #cbd5e1; }
    .inst { font-style: italic; font-size: 0.9em; color: #334155; margin: 8px 0 12px; }
    .questions { ${paper.settings.columns === 2 ? 'column-count: 2; column-gap: 7mm; column-rule: 0.5pt solid #cbd5e1;' : ''} }
    .section { border-bottom: 1px solid #94a3b8; margin: 12px 0 6px; padding-bottom: 2px; break-after: avoid; }
    .sub { font-size: 0.88em; color: #475569; font-weight: 400; }
    .q-item { break-inside: avoid; margin-bottom: 10px; }
    .q-head { display: flex; justify-content: space-between; gap: 10px; }
    .marks { white-space: nowrap; font-weight: 600; font-size: 0.9em; }
    .mcq-grid { display: grid; gap: 3px 10px; margin-top: 4px; padding-inline-start: 16px; font-size: 0.94em; }
    .cq-parts { margin-top: 4px; padding-inline-start: 16px; }
    .cq-part { display: flex; justify-content: space-between; gap: 8px; margin: 2px 0; }
    .write-line { border-bottom: 1px solid #94a3b8; height: 22px; }
    .trace-grid { display: grid; gap: 4px; margin-top: 6px; }
    .trace-cell { border: 1px solid #64748b; height: 38px; display: flex; align-items: center; justify-content: center; color: #94a3b8; font-size: 1.2em; }
    @media print { body { padding: 0; max-width: none; } }
  </style>
</head>
<body>
  <div class="head">
    <h1>${escapeHtml(paper.schoolName)}</h1>
    ${paper.schoolAddress ? `<div>${escapeHtml(paper.schoolAddress)}</div>` : ''}
    ${paper.examTitle ? `<div><strong>${escapeHtml(paper.examTitle)}</strong></div>` : ''}
    <div class="meta">
      <span>${escapeHtml(paper.className)}</span>
      <span>${escapeHtml(paper.subject)}</span>
      <span>${escapeHtml(paper.duration)}</span>
      <span>${escapeHtml(toLocalDigits(paper.fullMarks || totalMarks, lang))}</span>
    </div>
  </div>
  ${paper.instructions ? `<div class="inst">${escapeHtml(paper.instructions)}</div>` : ''}
  <div class="questions">${bodyHtml}</div>
</body>
</html>`;

  downloadBlob(
    new Blob([html], { type: 'text/html;charset=utf-8' }),
    safeFilename(paper.title, 'html')
  );
}

export function exportPaperToJson(paper: QuestionPaper): void {
  downloadBlob(
    new Blob([JSON.stringify(paper, null, 2)], { type: 'application/json;charset=utf-8' }),
    safeFilename(paper.title, 'json')
  );
}

export function parsePaperJson(raw: string): QuestionPaper {
  const parsed = JSON.parse(raw);
  if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.questions)) {
    throw new Error('Invalid question paper JSON file.');
  }
  return parsed as QuestionPaper;
}
