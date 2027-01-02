import katex from 'katex';
import type { ExamBlueprint } from '../domain/examBlueprint';
import {
  DrawingShapeId,
  ExamStyle,
  LayoutRegion,
  McqColsOption,
  PAPER_SIZES_MM,
  PaperLayout,
  PaperQuestion,
  PreviewHeaderField,
  QuestionKind,
  QuestionPaper,
  SubItemStyle,
  TextAlignOption,
} from '../types';
import {
  createId,
  formatMarksBadge,
  formatOptionLabel,
  formatQuestionNumber,
  formatSubItemLabel,
  resolveMcqCols,
  toLocalDigits,
} from '../utils/numbering';
import {
  calculatePaperTotalMarks,
  calculateQuestionMarks,
  downloadBlob,
  safeFilename,
} from '../utils/storage';
import { parseInlineFormat } from '../utils/inlineFormat';

const ROMAN_LOWER = ['i', 'ii', 'iii', 'iv', 'v', 'vi'];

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
      return parseInlineFormat(part)
        .map((sp) => {
          const safe = escapeHtml(sp.value);
          if (sp.kind === 'bold') return `<strong>${safe}</strong>`;
          if (sp.kind === 'italic') return `<em>${safe}</em>`;
          if (sp.kind === 'underline') return `<u>${safe}</u>`;
          return safe;
        })
        .join('');
    })
    .join('');
}

function getDrawingSvgHtml(shape: DrawingShapeId): string {
  const s = 'fill="none" stroke="#111827" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"';
  const body: Record<DrawingShapeId, string> = {
    rectangle: `<rect x="20" y="20" width="120" height="80" ${s}/>`,
    circle: `<circle cx="80" cy="60" r="42" ${s}/>`,
    triangle: `<polygon points="80,14 134,104 26,104" ${s}/>`,
    balloon: `<g ${s}><path d="M80 12 C48 12, 34 38, 42 64 C48 84, 70 92, 80 94 C90 92, 112 84, 118 64 C126 38, 112 12, 80 12 Z"/><polygon points="75,95 85,95 80,101"/><path d="M80 101 C72 108, 92 110, 82 117"/></g>`,
    flower: `<g ${s}><ellipse cx="80" cy="30" rx="16" ry="20"/><ellipse cx="110" cy="54" rx="20" ry="16"/><ellipse cx="98" cy="88" rx="16" ry="20" transform="rotate(-35 98 88)"/><ellipse cx="62" cy="88" rx="16" ry="20" transform="rotate(35 62 88)"/><ellipse cx="50" cy="54" rx="20" ry="16"/><circle cx="80" cy="60" r="14" fill="#ffffff"/></g>`,
    kite: `<g ${s}><polygon points="80,10 124,48 80,108 36,48"/><line x1="80" y1="10" x2="80" y2="108" stroke-width="1.2"/><line x1="36" y1="48" x2="124" y2="48" stroke-width="1.2"/></g>`,
    mango: `<g ${s}><path d="M78 24 C106 16, 130 40, 122 72 C116 96, 94 108, 72 104 C50 100, 38 78, 44 54 C48 36, 62 28, 78 24 Z"/><path d="M78 24 C78 14, 72 10, 68 8"/><path d="M72 22 C54 14, 34 26, 28 46 C46 44, 62 34, 72 22 Z"/></g>`,
    star: `<polygon points="80,12 95,46 132,49 104,73 112,108 80,89 48,108 56,73 28,49 65,46" ${s}/>`,
    house: `<g ${s}><polygon points="80,16 128,54 32,54"/><rect x="40" y="54" width="80" height="54"/><rect x="70" y="76" width="20" height="32"/><rect x="48" y="66" width="16" height="16"/><rect x="96" y="66" width="16" height="16"/></g>`,
    fish: `<g ${s}><path d="M26 60 C46 28, 96 28, 118 60 C96 92, 46 92, 26 60 Z"/><polygon points="116,60 142,38 142,82"/><circle cx="48" cy="54" r="3"/><path d="M64 42 C58 54, 58 66, 64 78" stroke-width="1.3"/></g>`,
    tree: `<g ${s}><path d="M72 108 L72 72 L88 72 L88 108 Z"/><path d="M48 72 C32 68, 30 46, 48 40 C50 20, 74 14, 88 22 C106 16, 124 30, 118 46 C132 52, 128 72, 108 72 Z"/></g>`,
  };
  return `<svg viewBox="0 0 160 120" class="draw-svg">${body[shape] ?? body.rectangle}</svg>`;
}

export function exportPaperToHtml(paper: QuestionPaper, logoDataUrl?: string): void {
  const lang = paper.settings.paperLang;
  const dir = lang === 'ar' ? 'rtl' : 'ltr';
  const useBrackets = Boolean(paper.settings.marksBrackets);
  const useLocal =
    paper.settings.useLocalDigits !== undefined
      ? paper.settings.useLocalDigits
      : lang !== 'ar';
  const twoUp = Boolean(paper.settings.twoUpLandscape);
  const isLandscape = paper.settings.orientation === 'landscape';
  const rawSize = PAPER_SIZES_MM[paper.settings.size];
  const sizeMeta = isLandscape
    ? { ...rawSize, width: rawSize.height, height: rawSize.width }
    : rawSize;
  const totalMarks = calculatePaperTotalMarks(paper);
  const lineHeightVal =
    typeof paper.settings.lineSpacing === 'number' && Number.isFinite(paper.settings.lineSpacing)
      ? Math.max(1.2, Math.min(2.6, paper.settings.lineSpacing))
      : 1.72;
  const questionGapVal =
    typeof paper.settings.questionGapPx === 'number' && Number.isFinite(paper.settings.questionGapPx)
      ? Math.max(4, Math.min(48, paper.settings.questionGapPx))
      : 16;
  const subRowGap = Math.max(4, Math.round(questionGapVal * 0.45));
  const cqPartGap = Math.max(3, Math.round(questionGapVal * 0.35));

  let qCounter = 0;
  const bodyBlocks: string[] = paper.questions.map((q) => {
      if (q.kind === 'section') {
        if (paper.settings.restartNumbering) qCounter = 0;
        return `<div class="section"><strong>${escapeHtml(q.text)}</strong>${
          q.subtitle ? ` <span class="sub">(${escapeHtml(q.subtitle)})</span>` : ''
        }</div>`;
      }

      if (q.kind === 'passage') {
        return `<div class="q-item">${
          q.passageTitle ? `<h3 class="passage-title">${escapeHtml(q.passageTitle)}</h3>` : ''
        }${q.text ? `<div class="passage-prompt">${renderTextWithMathHtml(q.text)}</div>` : ''}${
          q.passageBody
            ? `<div class="passage-body">${renderTextWithMathHtml(q.passageBody).replace(
                /\n/g,
                '<br/>'
              )}</div>`
            : ''
        }</div>`;
      }

      qCounter += 1;
      const qLang = q.lang || lang;
      const qDir = qLang === 'ar' ? 'rtl' : 'ltr';
      const num = formatQuestionNumber(qCounter - 1, paper.settings.numberingStyle, useLocal);
      const qMarks = calculateQuestionMarks(q);
      const marksText = formatMarksBadge(qMarks, lang, useBrackets, useLocal);
      const subStyle =
        q.subStyle ?? (qLang === 'bn' ? 'bn-paren' : qLang === 'ar' ? 'ar-alpha' : 'en-paren');

      let stemHtml = '';
      if (q.kind === 'mcq' && q.stem?.trim()) {
        stemHtml = `<div class="stem">${renderTextWithMathHtml(q.stem)}</div>`;
      }

      let extra = '';
      if (Array.isArray(q.wordBank) && q.wordBank.length > 0) {
        const cleanWords = q.wordBank.map((w) => w.trim()).filter(Boolean);
        if (cleanWords.length > 0) {
          const wCols = cleanWords.length <= 5 ? cleanWords.length : cleanWords.length <= 10 ? 5 : 6;
          extra += `<div class="word-bank-grid" style="grid-template-columns: repeat(${wCols}, minmax(0, 1fr));">${cleanWords
            .map((w) => `<div>${escapeHtml(w)}</div>`)
            .join('')}</div>`;
        }
      }
      if (q.kind === 'mcq') {
        if (q.statements && q.statements.length > 0) {
          extra += `<div class="statements">${q.statements
            .map((st, idx) => `<div><strong>${ROMAN_LOWER[idx] ?? idx + 1})</strong> ${renderTextWithMathHtml(st)}</div>`)
            .join('')}${
            q.statementPrompt
              ? `<div class="st-prompt">${escapeHtml(q.statementPrompt)}</div>`
              : ''
          }</div>`;
        }
        if (q.options) {
          const cols = resolveMcqCols(
            q.options,
            q.mcqCols,
            paper.settings.mcqColsDefault,
            paper.settings.columns
          );
          extra += `<div class="mcq-grid" style="grid-template-columns: repeat(${cols}, minmax(0, 1fr));">${q.options
            .map(
              (opt, idx) =>
                `<div><strong>${escapeHtml(formatOptionLabel(idx, qLang))}</strong> ${renderTextWithMathHtml(
                  opt
                )}</div>`
            )
            .join('')}</div>`;
        }
      } else if (q.kind === 'group') {
        if (q.wordList?.trim()) {
          extra += `<div class="${q.wordListBoxed ? 'word-box' : 'word-list'}">${escapeHtml(
            q.wordList
          )}</div>`;
        }
        if (q.subItems && q.subItems.length > 0) {
          const cols = q.subCols === 3 ? 3 : q.subCols === 2 ? 2 : 1;
          extra += `<div class="sub-grid" style="grid-template-columns: repeat(${cols}, minmax(0, 1fr));">${q.subItems
            .map(
              (item, idx) =>
                `<div class="sub-item"><span><strong>${escapeHtml(
                  formatSubItemLabel(idx, subStyle)
                )}</strong> ${renderTextWithMathHtml(item.text)}</span>${
                  item.marks && item.marks > 0
                    ? `<span class="marks">${escapeHtml(
                        formatMarksBadge(item.marks, lang, useBrackets, useLocal)
                      )}</span>`
                    : ''
                }</div>`
            )
            .join('')}</div>`;
        }
      } else if (q.kind === 'cq' && q.parts) {
        extra = `<div class="cq-parts">${q.parts
          .map(
            (p) =>
              `<div class="cq-part"><span><strong>(${escapeHtml(
                p.label
              )})</strong> ${renderTextWithMathHtml(p.text)}</span><span>${escapeHtml(
                formatMarksBadge(p.marks, lang, useBrackets, useLocal)
              )}</span></div>`
          )
          .join('')}</div>`;
      } else if (q.kind === 'grid') {
        const mode = q.gridMode || 'empty';
        const cols = Math.max(1, Math.min(10, q.gridCols || 5));
        const rows = Math.max(1, Math.min(6, q.gridRows || 1));
        const cells = q.gridCells || [];
        const total =
          mode === 'fill' || mode === 'label-eq'
            ? Math.max(cols * rows, cells.length)
            : cols * rows;
        if (mode === 'arrange' && q.gridArrangeText?.trim()) {
          extra += `<div class="arrange-line">${escapeHtml(q.gridArrangeText)}</div>`;
        }
        extra += `<div class="smart-grid" style="grid-template-columns: repeat(${cols}, minmax(0, 1fr));">${Array.from(
          { length: total }
        )
          .map((_, idx) => {
            const val = mode === 'empty' || mode === 'arrange' ? '' : cells[idx] ?? '';
            return `<div class="smart-cell${mode === 'label-eq' ? ' left' : ''}">${escapeHtml(
              val
            )}</div>`;
          })
          .join('')}</div>`;
      } else if (q.kind === 'table') {
        const thead =
          q.tableHeaders && q.tableHeaders.some((h) => h.trim())
            ? `<thead><tr>${q.tableHeaders
                .map((h) => `<th>${renderTextWithMathHtml(h)}</th>`)
                .join('')}</tr></thead>`
            : '';
        const tbody = `<tbody>${(q.tableRows || [])
          .map(
            (row) =>
              `<tr>${row
                .map(
                  (cell) =>
                    `<td${q.tableCompact ? ' class="center"' : ''}>${renderTextWithMathHtml(
                      cell
                    )}</td>`
                )
                .join('')}</tr>`
          )
          .join('')}</tbody>`;
        extra = `<table class="data-table">${thead}${tbody}</table>`;
      } else if (q.kind === 'drawing' && q.drawings && q.drawings.length > 0) {
        extra = `<div class="draw-grid">${q.drawings
          .map(
            (d, idx) =>
              `<div class="draw-item"><span class="draw-lbl">${escapeHtml(
                formatSubItemLabel(idx, subStyle)
              )}</span><div class="draw-body">${getDrawingSvgHtml(d.shape)}<div class="draw-cap">${escapeHtml(
                d.caption
              )}</div></div></div>`
          )
          .join('')}</div>`;
      } else if (paper.settings.paperPurpose === 'write-on-sheet' && q.kind === 'short' && q.lines && q.lines > 0) {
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

      return `<div class="q-item${qLang === 'ar' ? ' q-ar' : ''}" dir="${qDir}">${stemHtml}<div class="q-head"><div>${
        num ? `<strong>${escapeHtml(num)}</strong> ` : ''
      }${renderTextWithMathHtml(q.text)}${
        q.choiceNote ? ` <span class="choice">${escapeHtml(q.choiceNote)}</span>` : ''
      }</div>${
        qMarks > 0 && q.kind !== 'cq'
          ? `<span class="marks">${escapeHtml(marksText)}</span>`
          : ''
      }</div>${extra}</div>`;
    });
  const bodyHtml = bodyBlocks.join('\n');

  const safeLogoUrl =
    paper.settings.showLogo &&
    logoDataUrl &&
    /^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/=\s]+$/.test(logoDataUrl)
      ? logoDataUrl
      : '';

  const activeRegion = paper.layout?.regions?.[0];
  const exportGapMm = activeRegion ? activeRegion.gapMm : 7;
  const exportColWeights =
    activeRegion?.columns.length === 2
      ? activeRegion.columns.map((c) => (Number.isFinite(c.widthWeight) && c.widthWeight > 0 ? c.widthWeight : 1))
      : [1, 1];
  const isExportIndep2Col =
    paper.settings.columns === 2 &&
    activeRegion?.mode === 'independent' &&
    activeRegion.columns.length === 2;

  let questionsContainerHtml = `<div class="questions">${bodyHtml}</div>`;
  if (isExportIndep2Col && activeRegion) {
    const col0Set = new Set(activeRegion.columns[0].questionIds);
    const col1Set = new Set(activeRegion.columns[1].questionIds);
    const c0: string[] = [];
    const c1: string[] = [];
    paper.questions.forEach((q, idx) => {
      const chunk = bodyBlocks[idx] ?? '';
      if (col0Set.has(q.id)) c0.push(chunk);
      else if (col1Set.has(q.id)) c1.push(chunk);
    });
    questionsContainerHtml = `<div class="questions questions-indep"><div class="q-col">${c0.join('\n')}</div><div class="q-col">${c1.join('\n')}</div></div>`;
  }

  const sheetInner = `
  <div class="head">
    ${safeLogoUrl ? `<img class="school-logo" src="${safeLogoUrl}" alt="" />` : ''}
    <h1>${escapeHtml(paper.schoolName)}</h1>
    ${paper.schoolNameAlt ? `<div class="alt-name" dir="auto">${escapeHtml(paper.schoolNameAlt)}</div>` : ''}
    ${paper.schoolAddress ? `<div>${escapeHtml(paper.schoolAddress)}</div>` : ''}
    ${paper.examTitle ? `<div><strong>${escapeHtml(paper.examTitle)}</strong></div>` : ''}
    <div class="meta">
      <span>${escapeHtml(paper.className)}</span>
      <span>${escapeHtml(paper.subject)}</span>
      <span>${escapeHtml(paper.duration)}</span>
      <span>${escapeHtml(toLocalDigits(paper.fullMarks || totalMarks, lang, useLocal))}</span>
    </div>
  </div>
  ${paper.instructions ? `<div class="inst">${escapeHtml(paper.instructions)}</div>` : ''}
  ${questionsContainerHtml}`;

  let answerKeyHtml = '';
  if (paper.settings.showAnswerKeyPage) {
    let ansCounter = 0;
    const rows: string[] = [];
    for (const q of paper.questions) {
      if (q.kind === 'section' || q.kind === 'passage') continue;
      ansCounter += 1;
      if (q.kind === 'mcq') {
        const hasAns = typeof q.answerIndex === 'number' && q.answerIndex >= 0 && q.answerIndex < (q.options?.length ?? 0);
        const label = formatQuestionNumber(ansCounter - 1, paper.settings.numberingStyle, useLocal);
        const ansVal = hasAns
          ? `${escapeHtml(formatOptionLabel(q.answerIndex!, q.lang || lang))} ${renderTextWithMathHtml(q.options?.[q.answerIndex!] ?? '')}`
          : '—';
        rows.push(`<div class="ans-item"><strong>${escapeHtml(label)}</strong> ${ansVal}</div>`);
      } else if (q.answerText?.trim()) {
        const label = formatQuestionNumber(ansCounter - 1, paper.settings.numberingStyle, useLocal);
        rows.push(`<div class="ans-item"><strong>${escapeHtml(label)}</strong> ${renderTextWithMathHtml(q.answerText)}</div>`);
      }
    }
    if (rows.length > 0) {
      const heading =
        lang === 'bn'
          ? 'উত্তরমালা (শিক্ষক কপি)'
          : lang === 'ar'
          ? 'نموذج الإجابة (نسخة المعلم)'
          : 'Answer Key (Teacher Copy)';
      answerKeyHtml = `<div class="answer-key"><h2>${escapeHtml(heading)}</h2>${rows.join('')}</div>`;
    }
  }

  const colRuleCss =
    paper.settings.columnRule === false ? 'column-rule: none;' : 'column-rule: 0.5pt solid #cbd5e1;';
  const html = `<!doctype html>
<html lang="${escapeHtml(lang)}" dir="${dir}">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${escapeHtml(paper.title)}</title>
  <link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/katex@0.16.22/dist/katex.min.css" />
  <style>
    @page { size: ${twoUp ? 'A4 landscape' : `${sizeMeta.width}mm ${sizeMeta.height}mm`}; margin: 0; }
    * { box-sizing: border-box; }
    body { font-family: "Noto Serif Bengali", "Amiri", "Plus Jakarta Sans", serif; font-size: ${twoUp ? Math.max(8.5, paper.settings.fontSizePt - 1) : paper.settings.fontSizePt}pt; color: #111; margin: 0 auto; max-width: ${twoUp ? '297mm' : `${sizeMeta.width}mm`}; padding: ${twoUp ? '6mm 6mm 12mm' : `${paper.settings.marginMm}mm ${paper.settings.marginMm}mm ${paper.settings.marginMm + 6}mm`}; line-height: ${lineHeightVal}; }
    .q-ar { font-family: "Noto Naskh Arabic", "Amiri", serif; font-size: 1.08em; }
    .two-up { display: grid; grid-template-columns: 1fr 1fr; gap: 10mm; }
    .two-up > div:first-child { border-inline-end: 1px dashed #64748b; padding-inline-end: 5mm; }
    .head { text-align: center; border-bottom: 1.5px solid #1e293b; padding-bottom: 8px; margin-bottom: 14px; }
    .head h1 { margin: 0; font-size: 1.4em; }
    .alt-name { font-size: 1.06em; font-weight: 600; margin-top: 2px; }
    .meta { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 8px; font-weight: 600; font-size: 0.92em; margin-top: 6px; padding-top: 6px; border-top: 1px solid #cbd5e1; }
    .inst { font-style: italic; font-size: 0.9em; color: #334155; margin: 8px 0 12px; }
    .questions { ${
      isExportIndep2Col
        ? `display: grid; grid-template-columns: ${exportColWeights[0]}fr ${exportColWeights[1]}fr; column-gap: ${exportGapMm}mm; align-items: start;`
        : paper.settings.columns === 2
        ? `column-count: 2; column-gap: ${exportGapMm}mm; column-fill: auto; ${colRuleCss}`
        : ''
    } }
    .questions-indep > .q-col:first-child { ${paper.settings.columnRule === false ? '' : `border-inline-end: 0.5pt solid #cbd5e1; padding-inline-end: ${Math.max(1, exportGapMm / 2)}mm;`} }
    .section { text-align: center; border-bottom: 1px solid #475569; margin: ${Math.max(12, Math.round(questionGapVal * 1.1))}px 0 ${Math.max(8, Math.round(questionGapVal * 0.65))}px; padding-bottom: 4px; break-after: avoid; }
    .sub { display: block; font-size: 0.86em; color: #475569; font-weight: 400; font-style: italic; margin-top: 2px; }
    .q-item { break-inside: avoid; margin-bottom: ${questionGapVal}px; }
    .q-head { display: flex; justify-content: space-between; gap: 8px; }
    .choice { color: #334155; font-size: 0.93em; }
    .marks { white-space: nowrap; font-weight: 600; font-size: 0.92em; }
    .stem { border: 1px solid #cbd5e1; background: #fafafa; padding: 6px 8px; margin-bottom: 6px; font-size: 0.94em; }
    .statements { padding-inline-start: 16px; margin-top: 5px; font-size: 0.93em; }
    .st-prompt { font-weight: 600; margin-top: 3px; }
    .mcq-grid { display: grid; gap: ${subRowGap}px 14px; margin-top: ${subRowGap}px; padding-inline-start: 16px; font-size: 0.94em; }
    .word-list { padding-inline-start: 16px; margin: 5px 0 7px; font-size: 0.94em; }
    .word-box { margin: 5px 0 7px 16px; border: 1px solid #1e293b; padding: 6px 10px; text-align: center; font-size: 0.94em; }
    .word-bank-grid { display: grid; margin: 6px 0 8px 16px; border-top: 1px solid #1e293b; border-inline-start: 1px solid #1e293b; text-align: center; font-size: 0.9em; font-weight: 500; }
    .word-bank-grid > div { border-bottom: 1px solid #1e293b; border-inline-end: 1px solid #1e293b; padding: 3px 5px; }
    .sub-grid { display: grid; gap: ${Math.max(4, Math.round(questionGapVal * 0.4))}px 16px; padding-inline-start: 16px; margin-top: 6px; font-size: 0.94em; }
    .sub-item { display: flex; justify-content: space-between; gap: 8px; }
    .cq-parts { margin-top: ${Math.max(5, Math.round(questionGapVal * 0.4))}px; padding-inline-start: 16px; }
    .cq-part { display: flex; justify-content: space-between; gap: 8px; margin: ${cqPartGap}px 0; }
    .passage-title { text-align: center; margin: 8px 0 4px; font-size: 1.05em; }
    .passage-prompt { font-weight: 600; margin-bottom: 4px; }
    .passage-body { border: 1px solid #cbd5e1; padding: 7px 10px; font-size: 0.93em; }
    .arrange-line { text-align: center; font-weight: 600; font-size: 1.12em; margin: 4px 0 6px; }
    .smart-grid { display: grid; margin-top: 6px; margin-inline-start: 16px; border-top: 1px solid #111827; border-inline-start: 1px solid #111827; }
    .smart-cell { border-bottom: 1px solid #111827; border-inline-end: 1px solid #111827; min-height: 46px; display: flex; align-items: center; justify-content: center; font-size: 1.1em; padding: 4px 6px; }
    .smart-cell.left { justify-content: flex-start; }
    .data-table { width: calc(100% - 16px); margin-top: 6px; margin-inline-start: 16px; border-collapse: collapse; font-size: 0.92em; }
    .data-table th, .data-table td { border: 1px solid #1e293b; padding: 4px 7px; }
    .data-table th { background: #f8fafc; font-weight: 600; }
    .data-table td.center { text-align: center; padding: 3px 5px; }
    .draw-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 14px 24px; margin-top: 8px; padding-inline-start: 16px; }
    .draw-item { display: flex; gap: 6px; align-items: flex-start; break-inside: avoid; }
    .draw-lbl { font-weight: 600; }
    .draw-body { flex: 1; text-align: center; }
    .draw-svg { width: 100%; max-width: 170px; height: 115px; display: block; margin: 0 auto; }
    .draw-cap { font-weight: 500; margin-top: 4px; font-size: 0.92em; }
    .write-line { border-bottom: 1px solid #94a3b8; height: 22px; }
    .trace-grid { display: grid; gap: 4px; margin-top: 6px; }
    .trace-cell { border: 1px solid #1e293b; height: 38px; display: flex; align-items: center; justify-content: center; color: #94a3b8; font-size: 1.2em; }
    .school-logo { display: block; max-height: 54px; max-width: 120px; margin: 0 auto 6px; object-fit: contain; }
    .answer-key { page-break-before: always; break-before: page; margin-top: 24px; padding-top: 12px; border-top: 1.5px dashed #64748b; }
    .answer-key h2 { text-align: center; margin: 0 0 12px; font-size: 1.2em; }
    .ans-item { margin: 4px 0; }
    .sheet-footer { margin-top: 18px; text-align: right; font-size: 8.5pt; font-style: italic; color: #475569; }
    @media print {
      body { max-width: none; padding: ${twoUp ? '6mm 6mm 12mm' : `${paper.settings.marginMm}mm ${paper.settings.marginMm}mm ${paper.settings.marginMm + 6}mm`}; }
      .sheet-footer { position: fixed; right: ${twoUp ? '6mm' : `${paper.settings.marginMm}mm`}; bottom: ${twoUp ? '4mm' : `${Math.max(4, paper.settings.marginMm - 4)}mm`}; margin: 0; }
      ${paper.settings.columns === 2 ? `.questions { column-fill: auto !important; }` : ''}
    }
  </style>
</head>
<body>
  ${twoUp ? `<div class="two-up"><div>${sheetInner}</div><div>${sheetInner}</div></div>` : sheetInner}
  ${answerKeyHtml}
  <div class="sheet-footer" dir="ltr">Prepared by thy teacher</div>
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

const VALID_KINDS = new Set<QuestionKind>([
  'section',
  'mcq',
  'group',
  'cq',
  'passage',
  'grid',
  'table',
  'drawing',
  'short',
  'fill',
  'writing',
]);

const VALID_SIZES = new Set(['A4', 'A5', 'B5', 'Legal', 'Letter']);
const VALID_HEADERS = new Set(['madrasa', 'classic', 'boxed', 'minimal']);
const VALID_LANGS = new Set(['bn', 'en', 'ar']);
const VALID_NUM_STYLES = new Set(['bn', 'en', 'bn-alpha', 'en-alpha', 'ar', 'ar-alpha', 'bullet', 'none']);
const VALID_ALIGNS = new Set<TextAlignOption>(['start', 'center', 'end', 'justify']);
const VALID_BREAK_BEFORE = new Set<'none' | 'column' | 'page'>(['none', 'column', 'page']);
const VALID_SUB_STYLES = new Set<SubItemStyle>(['bn-paren', 'en-paren', 'roman', 'bn-num', 'ar-num', 'ar-alpha']);
const VALID_EXAM_STYLES = new Set<ExamStyle>([
  'institution',
  'nctb-board',
  'madrasa',
  'coaching-mcq',
  'coaching-cq',
  'kindergarten',
]);
const VALID_DIFFICULTIES = new Set<'easy' | 'standard' | 'challenging'>(['easy', 'standard', 'challenging']);
const VALID_SOURCES = new Set<'manual' | 'ai'>(['manual', 'ai']);
const VALID_HEADER_FIELDS = new Set<PreviewHeaderField>([
  'schoolName',
  'schoolNameAlt',
  'schoolAddress',
  'examTitle',
  'className',
  'subject',
  'paperCode',
  'duration',
  'fullMarks',
  'instructions',
]);

function isMcqCols(v: unknown): v is McqColsOption {
  return v === 'auto' || v === 1 || v === 2 || v === 4;
}

function sanitizeLineAligns(raw: unknown): Record<string, TextAlignOption> | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const out: Record<string, TextAlignOption> = {};
  let count = 0;
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (count >= 120) break;
    if (k && k.length <= 80 && typeof v === 'string' && VALID_ALIGNS.has(v as TextAlignOption)) {
      out[k] = v as TextAlignOption;
      count += 1;
    }
  }
  return count > 0 ? out : undefined;
}

function sanitizeHeaderAligns(
  raw: unknown
): Partial<Record<PreviewHeaderField, TextAlignOption>> | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const out: Partial<Record<PreviewHeaderField, TextAlignOption>> = {};
  let count = 0;
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (
      VALID_HEADER_FIELDS.has(k as PreviewHeaderField) &&
      typeof v === 'string' &&
      VALID_ALIGNS.has(v as TextAlignOption)
    ) {
      out[k as PreviewHeaderField] = v as TextAlignOption;
      count += 1;
    }
  }
  return count > 0 ? out : undefined;
}

function sanitizeBlueprint(raw: unknown): ExamBlueprint | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const b = raw as Record<string, unknown>;
  const targetRaw = (b.targetCounts && typeof b.targetCounts === 'object' ? b.targetCounts : {}) as Record<string, unknown>;
  const marksRaw = (b.marksPerType && typeof b.marksPerType === 'object' ? b.marksPerType : {}) as Record<string, unknown>;
  const diffRaw = (b.difficultySplit && typeof b.difficultySplit === 'object' ? b.difficultySplit : {}) as Record<string, unknown>;
  const paperLang = VALID_LANGS.has(String(b.paperLang)) ? (b.paperLang as ExamBlueprint['paperLang']) : 'bn';
  const examStyle = VALID_EXAM_STYLES.has(String(b.examStyle) as ExamStyle)
    ? (b.examStyle as ExamStyle)
    : 'institution';
  const paperPurpose = b.paperPurpose === 'write-on-sheet' ? 'write-on-sheet' : 'question-paper';

  const sectionRules = Array.isArray(b.sectionRules)
    ? b.sectionRules
        .slice(0, 40)
        .filter((r): r is Record<string, unknown> => Boolean(r && typeof r === 'object' && !Array.isArray(r)))
        .map((r) => ({
          id: strOr(r.id, '', 80) || createId('rule'),
          title: strOr(r.title, '', 300),
          ...(r.requiredCount !== undefined ? { requiredCount: numOr(r.requiredCount, 0, 0, 200) } : {}),
          ...(r.compulsoryCount !== undefined ? { compulsoryCount: numOr(r.compulsoryCount, 0, 0, 200) } : {}),
          ...(r.targetMarks !== undefined ? { targetMarks: numOr(r.targetMarks, 0, 0, 1000) } : {}),
        }))
    : [];

  return {
    className: strOr(b.className, '', 120),
    subject: strOr(b.subject, '', 120),
    examStyle,
    paperLang,
    paperPurpose,
    chapters: Array.isArray(b.chapters) ? b.chapters.slice(0, 40).map((c) => strOr(c, '', 160)) : [],
    fullMarks: numOr(b.fullMarks, 0, 0, 1000),
    duration: strOr(b.duration, '', 80),
    targetCounts: {
      mcq: numOr(targetRaw.mcq, 0, 0, 200),
      short: numOr(targetRaw.short, 0, 0, 200),
      fill: numOr(targetRaw.fill, 0, 0, 200),
      cq: numOr(targetRaw.cq, 0, 0, 200),
    },
    marksPerType: {
      mcq: numOr(marksRaw.mcq, 1, 0, 100),
      short: numOr(marksRaw.short, 2, 0, 100),
      fill: numOr(marksRaw.fill, 1, 0, 100),
      cq: numOr(marksRaw.cq, 10, 0, 100),
    },
    difficultySplit: {
      easy: numOr(diffRaw.easy, 30, 0, 100),
      standard: numOr(diffRaw.standard, 50, 0, 100),
      challenging: numOr(diffRaw.challenging, 20, 0, 100),
    },
    sectionRules,
  };
}

function sanitizePaperLayout(
  raw: unknown,
  questionIdMap: Map<string, string>,
  validIds: Set<string>,
  preserveIds: boolean
): PaperLayout | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const obj = raw as Record<string, unknown>;
  if (!Array.isArray(obj.regions) || obj.regions.length === 0) return undefined;

  const seenReg = new Set<string>();
  const seenCol = new Set<string>();
  const seenQ = new Set<string>();

  const remapQId = (id: unknown): string | null => {
    if (typeof id !== 'string' || !id) return null;
    const mapped = questionIdMap.get(id) ?? id;
    if (!validIds.has(mapped) || seenQ.has(mapped)) return null;
    seenQ.add(mapped);
    return mapped;
  };

  const regions: LayoutRegion[] = obj.regions
    .slice(0, 20)
    .filter((r): r is Record<string, unknown> => Boolean(r && typeof r === 'object' && !Array.isArray(r)))
    .map((r) => {
      const rawRegId = strOr(r.id, '', 80);
      const regId = preserveIds && rawRegId && !seenReg.has(rawRegId) ? rawRegId : createId('reg');
      seenReg.add(regId);

      const mode: 'continuous' | 'independent' = r.mode === 'independent' ? 'independent' : 'continuous';
      const scope = r.scope === 'page' ? 'page' : 'questions';
      const gapMm = numOr(r.gapMm, 7, 0, 25);
      const rule = r.rule !== false;
      const breakBefore = r.breakBefore === 'page' ? 'page' : 'auto';

      const rawCols = Array.isArray(r.columns) ? r.columns.slice(0, 2) : [];
      const columns = (rawCols.length > 0 ? rawCols : [{ widthWeight: 1, questionIds: [] }]).map((c) => {
        const co = (c && typeof c === 'object' ? c : {}) as Record<string, unknown>;
        const rawColId = strOr(co.id, '', 80);
        const colId = preserveIds && rawColId && !seenCol.has(rawColId) ? rawColId : createId('col');
        seenCol.add(colId);
        const qIds =
          mode === 'independent' && Array.isArray(co.questionIds)
            ? co.questionIds.map(remapQId).filter((id): id is string => id !== null)
            : [];
        return {
          id: colId,
          widthWeight: numOr(co.widthWeight, 1, 0.25, 10),
          questionIds: qIds,
        };
      });

      const continuousQuestionIds =
        mode === 'continuous' && Array.isArray(r.continuousQuestionIds)
          ? r.continuousQuestionIds.map(remapQId).filter((id): id is string => id !== null)
          : undefined;

      return {
        id: regId,
        mode,
        scope,
        gapMm,
        rule,
        columns,
        breakBefore,
        ...(mode === 'continuous' ? { continuousQuestionIds: continuousQuestionIds ?? [] } : {}),
      };
    });

  if (regions.length === 0) return undefined;

  // Ensure every question is owned exactly once (attach any missing IDs to the last region/column)
  for (const qid of validIds) {
    if (!seenQ.has(qid)) {
      const last = regions[regions.length - 1];
      if (last.mode === 'continuous') {
        last.continuousQuestionIds = [...(last.continuousQuestionIds ?? []), qid];
      } else {
        last.columns[last.columns.length - 1].questionIds.push(qid);
      }
      seenQ.add(qid);
    }
  }

  return { version: 1, regions };
}

function strOr(v: unknown, fallback = '', max = 4000): string {
  return typeof v === 'string' ? v.slice(0, max) : fallback;
}

function numOr(v: unknown, fallback: number, min = 0, max = 1000): number {
  const n = Number(v);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

export interface ParsePaperJsonOptions {
  /**
   * 'copy' (default): generates fresh unique IDs and timestamp so importing a paper
   * never collides with existing papers in the workspace.
   * 'restore': preserves original paper/question/nested IDs and updatedAt for lossless backups.
   */
  mode?: 'copy' | 'restore';
}

export function parsePaperJson(raw: string, options: ParsePaperJsonOptions = {}): QuestionPaper {
  const mode = options.mode === 'restore' ? 'restore' : 'copy';
  const preserveIds = mode === 'restore';

  if (raw.length > 2_000_000) {
    throw new Error('JSON file is too large (max 2 MB).');
  }
  const parsed = JSON.parse(raw) as unknown;
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('Invalid question paper JSON file.');
  }
  const obj = parsed as Record<string, unknown>;
  if (!Array.isArray(obj.questions)) {
    throw new Error('Invalid question paper JSON file: missing questions array.');
  }

  const rawSettings = (obj.settings && typeof obj.settings === 'object' ? obj.settings : {}) as Record<string, unknown>;
  const paperLang = VALID_LANGS.has(String(rawSettings.paperLang)) ? (rawSettings.paperLang as QuestionPaper['settings']['paperLang']) : 'bn';
  const numberingStyle = VALID_NUM_STYLES.has(String(rawSettings.numberingStyle))
    ? (rawSettings.numberingStyle as QuestionPaper['settings']['numberingStyle'])
    : paperLang === 'bn'
    ? 'bn'
    : paperLang === 'ar'
    ? 'ar'
    : 'en';

  const seenQIds = new Set<string>();
  const questionIdMap = new Map<string, string>();
  const questions: PaperQuestion[] = obj.questions.slice(0, 200).map((item) => {
    if (!item || typeof item !== 'object' || Array.isArray(item)) {
      throw new Error('Invalid question entry in JSON file.');
    }
    const q = item as Record<string, unknown>;
    const kind = VALID_KINDS.has(String(q.kind) as QuestionKind) ? (q.kind as QuestionKind) : null;
    if (!kind) {
      throw new Error('Unsupported question kind in JSON file.');
    }
    const rawId = strOr(q.id, '', 80);
    const idPrefix = kind === 'section' ? 'sec' : kind === 'passage' ? 'psg' : 'q';
    const id = preserveIds && rawId && !seenQIds.has(rawId) ? rawId : createId(idPrefix);
    seenQIds.add(id);
    if (rawId) questionIdMap.set(rawId, id);

    const out: PaperQuestion = {
      id,
      kind,
      text: strOr(q.text, '', 6000),
      marks: numOr(q.marks, kind === 'section' || kind === 'passage' ? 0 : 1, 0, 100),
    };

    if (typeof q.subtitle === 'string') out.subtitle = strOr(q.subtitle, '', 400);
    if (typeof q.choiceNote === 'string') out.choiceNote = strOr(q.choiceNote, '', 300);
    if (typeof q.answerText === 'string') out.answerText = strOr(q.answerText, '', 4000);
    if (typeof q.stem === 'string') out.stem = strOr(q.stem, '', 2000);
    if (typeof q.passageTitle === 'string') out.passageTitle = strOr(q.passageTitle, '', 400);
    if (typeof q.passageBody === 'string') out.passageBody = strOr(q.passageBody, '', 8000);
    if (typeof q.wordList === 'string') out.wordList = strOr(q.wordList, '', 1000);
    if (typeof q.wordListBoxed === 'boolean') out.wordListBoxed = q.wordListBoxed;
    if (Array.isArray(q.wordBank)) out.wordBank = q.wordBank.slice(0, 60).map((w) => strOr(w, '', 120));
    if (VALID_LANGS.has(String(q.lang))) out.lang = q.lang as QuestionPaper['settings']['paperLang'];
    if (isMcqCols(q.mcqCols)) out.mcqCols = q.mcqCols;
    if (q.subCols === 1 || q.subCols === 2 || q.subCols === 3) out.subCols = q.subCols;
    if (typeof q.subStyle === 'string' && VALID_SUB_STYLES.has(q.subStyle as SubItemStyle)) {
      out.subStyle = q.subStyle as SubItemStyle;
    }
    if (typeof q.requiredCount === 'number' && Number.isFinite(q.requiredCount)) {
      out.requiredCount = Math.floor(numOr(q.requiredCount, 0, 0, 200));
    }
    if (typeof q.compulsoryCount === 'number' && Number.isFinite(q.compulsoryCount)) {
      out.compulsoryCount = Math.floor(numOr(q.compulsoryCount, 0, 0, 200));
    }
    if (typeof q.lines === 'number') out.lines = numOr(q.lines, 0, 0, 10);
    if (typeof q.boxCount === 'number') out.boxCount = numOr(q.boxCount, 6, 1, 12);
    if (typeof q.boxRows === 'number') out.boxRows = numOr(q.boxRows, 2, 1, 8);
    if (typeof q.traceText === 'string') out.traceText = strOr(q.traceText, '', 500);
    if (Array.isArray(q.statements)) out.statements = q.statements.slice(0, 6).map((s) => strOr(s, '', 500));
    if (typeof q.statementPrompt === 'string') out.statementPrompt = strOr(q.statementPrompt, '', 300);

    // Layout controls & metadata
    if (typeof q.breakBefore === 'string' && VALID_BREAK_BEFORE.has(q.breakBefore as 'none' | 'column' | 'page')) {
      out.breakBefore = q.breakBefore as 'none' | 'column' | 'page';
    }
    if (typeof q.align === 'string' && VALID_ALIGNS.has(q.align as TextAlignOption)) {
      out.align = q.align as TextAlignOption;
    }
    const lineAligns = sanitizeLineAligns(q.lineAligns);
    if (lineAligns) out.lineAligns = lineAligns;
    if (typeof q.topic === 'string') out.topic = strOr(q.topic, '', 200);
    if (typeof q.difficulty === 'string' && VALID_DIFFICULTIES.has(q.difficulty as 'easy' | 'standard' | 'challenging')) {
      out.difficulty = q.difficulty as 'easy' | 'standard' | 'challenging';
    }
    if (typeof q.source === 'string' && VALID_SOURCES.has(q.source as 'manual' | 'ai')) {
      out.source = q.source as 'manual' | 'ai';
    }

    if (kind === 'mcq') {
      const opts = Array.isArray(q.options) ? q.options.slice(0, 6).map((o) => strOr(o, '', 500)) : ['', '', '', ''];
      while (opts.length < 4) opts.push('');
      out.options = opts;
      if (typeof q.answerIndex === 'number' && Number.isInteger(q.answerIndex) && q.answerIndex >= 0 && q.answerIndex < opts.length) {
        out.answerIndex = q.answerIndex;
      }
    }

    if (Array.isArray(q.parts)) {
      const seenPartIds = new Set<string>();
      out.parts = q.parts.slice(0, 10).map((p, idx) => {
        const po = (p && typeof p === 'object' ? p : {}) as Record<string, unknown>;
        const rawPartId = strOr(po.id, '', 80);
        const partId = preserveIds && rawPartId && !seenPartIds.has(rawPartId) ? rawPartId : createId('p');
        seenPartIds.add(partId);
        return {
          id: partId,
          label: strOr(po.label, String(idx + 1), 16),
          text: strOr(po.text, '', 2000),
          marks: numOr(po.marks, 1, 0, 50),
        };
      });
    }

    if (Array.isArray(q.subItems)) {
      const seenSubIds = new Set<string>();
      out.subItems = q.subItems.slice(0, 40).map((si) => {
        const so = (si && typeof si === 'object' ? si : {}) as Record<string, unknown>;
        const rawSubId = strOr(so.id, '', 80);
        const subId = preserveIds && rawSubId && !seenSubIds.has(rawSubId) ? rawSubId : createId('si');
        seenSubIds.add(subId);
        return {
          id: subId,
          text: strOr(so.text, '', 1000),
          marks: so.marks !== undefined ? numOr(so.marks, 0, 0, 50) : undefined,
        };
      });
    }

    if (Array.isArray(q.tableHeaders)) out.tableHeaders = q.tableHeaders.slice(0, 12).map((h) => strOr(h, '', 200));
    if (Array.isArray(q.tableRows)) {
      out.tableRows = q.tableRows
        .slice(0, 40)
        .filter((r): r is unknown[] => Array.isArray(r))
        .map((r) => r.slice(0, 12).map((c) => strOr(c, '', 500)));
    }
    if (typeof q.tableCompact === 'boolean') out.tableCompact = q.tableCompact;

    if (q.gridMode === 'empty' || q.gridMode === 'fill' || q.gridMode === 'arrange' || q.gridMode === 'label-eq') {
      out.gridMode = q.gridMode;
    }
    if (typeof q.gridCols === 'number') out.gridCols = numOr(q.gridCols, 5, 1, 10);
    if (typeof q.gridRows === 'number') out.gridRows = numOr(q.gridRows, 1, 1, 8);
    if (Array.isArray(q.gridCells)) out.gridCells = q.gridCells.slice(0, 80).map((c) => strOr(c, '', 120));
    if (typeof q.gridArrangeText === 'string') out.gridArrangeText = strOr(q.gridArrangeText, '', 400);

    if (Array.isArray(q.drawings)) {
      const seenDrIds = new Set<string>();
      out.drawings = q.drawings.slice(0, 12).map((d) => {
        const dobj = (d && typeof d === 'object' ? d : {}) as Record<string, unknown>;
        const rawDrId = strOr(dobj.id, '', 80);
        const drId = preserveIds && rawDrId && !seenDrIds.has(rawDrId) ? rawDrId : createId('dr');
        seenDrIds.add(drId);
        return {
          id: drId,
          shape: strOr(dobj.shape, 'rectangle', 40) as DrawingShapeId,
          caption: strOr(dobj.caption, '', 200),
        };
      });
    }

    return out;
  });

  const rawPaperId = strOr(obj.id, '', 80);
  const paperId = preserveIds && rawPaperId ? rawPaperId : createId('paper');
  const rawUpdatedAt = strOr(obj.updatedAt, '', 64);
  const updatedAt =
    preserveIds && rawUpdatedAt && !Number.isNaN(Date.parse(rawUpdatedAt))
      ? rawUpdatedAt
      : new Date().toISOString();

  const headerAligns = sanitizeHeaderAligns(obj.headerAligns);
  const blueprint = sanitizeBlueprint(obj.blueprint);
  const layout = sanitizePaperLayout(obj.layout, questionIdMap, seenQIds, preserveIds);
  const rawSize = String(rawSettings.size);
  const normalizedSize = rawSize === 'Letter' ? 'A4' : rawSize;

  return {
    id: paperId,
    title: strOr(obj.title, 'Imported Question Paper', 200),
    schoolName: strOr(obj.schoolName, '', 240),
    schoolNameAlt: strOr(obj.schoolNameAlt, '', 240),
    schoolAddress: strOr(obj.schoolAddress, '', 300),
    examTitle: strOr(obj.examTitle, '', 200),
    className: strOr(obj.className, '', 120),
    subject: strOr(obj.subject, '', 120),
    paperCode: strOr(obj.paperCode, '', 60),
    duration: strOr(obj.duration, '', 80),
    fullMarks: numOr(obj.fullMarks, 0, 0, 1000),
    dateText: strOr(obj.dateText, '', 80),
    instructions: strOr(obj.instructions, '', 2000),
    ...(typeof obj.patternId === 'string' ? { patternId: strOr(obj.patternId, '', 80) } : {}),
    ...(typeof obj.schemaVersion === 'number' && Number.isFinite(obj.schemaVersion)
      ? { schemaVersion: Math.floor(numOr(obj.schemaVersion, 1, 1, 100)) }
      : {}),
    ...(typeof obj.revisionId === 'number' && Number.isFinite(obj.revisionId)
      ? { revisionId: Math.floor(numOr(obj.revisionId, 1, 0, 1_000_000)) }
      : {}),
    ...(blueprint ? { blueprint } : {}),
    ...(headerAligns ? { headerAligns } : {}),
    ...(layout ? { layout } : {}),
    ...(typeof obj.aiGenerated === 'boolean' ? { aiGenerated: obj.aiGenerated } : {}),
    updatedAt,
    settings: {
      size: (VALID_SIZES.has(rawSize) ? normalizedSize : 'A4') as QuestionPaper['settings']['size'],
      orientation: rawSettings.orientation === 'landscape' ? 'landscape' : 'portrait',
      marginMm: numOr(rawSettings.marginMm, 12, 4, 35),
      fontSizePt: numOr(rawSettings.fontSizePt, 10.5, 7, 18),
      ...(rawSettings.lineSpacing !== undefined
        ? { lineSpacing: numOr(rawSettings.lineSpacing, 1.72, 1.2, 2.6) }
        : {}),
      ...(rawSettings.questionGapPx !== undefined
        ? { questionGapPx: numOr(rawSettings.questionGapPx, 16, 4, 48) }
        : {}),
      headerTemplate: (VALID_HEADERS.has(String(rawSettings.headerTemplate))
        ? rawSettings.headerTemplate
        : 'classic') as QuestionPaper['settings']['headerTemplate'],
      columns: rawSettings.columns === 2 ? 2 : 1,
      columnScope: rawSettings.columnScope === 'page' ? 'page' : 'questions',
      columnRule: rawSettings.columnRule !== false,
      ...(typeof rawSettings.restartNumbering === 'boolean'
        ? { restartNumbering: rawSettings.restartNumbering }
        : {}),
      ...(isMcqCols(rawSettings.mcqColsDefault) ? { mcqColsDefault: rawSettings.mcqColsDefault } : {}),
      ...(typeof rawSettings.examStyle === 'string' && VALID_EXAM_STYLES.has(rawSettings.examStyle as ExamStyle)
        ? { examStyle: rawSettings.examStyle as ExamStyle }
        : {}),
      twoUpLandscape: Boolean(rawSettings.twoUpLandscape),
      showStudentBox: Boolean(rawSettings.showStudentBox),
      showMarksBox: Boolean(rawSettings.showMarksBox),
      showRollBox: Boolean(rawSettings.showRollBox),
      showDateBox: Boolean(rawSettings.showDateBox),
      showLogo: rawSettings.showLogo !== false,
      showAnswerKeyPage: Boolean(rawSettings.showAnswerKeyPage),
      marksBrackets: Boolean(rawSettings.marksBrackets),
      paperLang,
      numberingStyle,
      useLocalDigits: rawSettings.useLocalDigits !== false,
      paperPurpose: rawSettings.paperPurpose === 'write-on-sheet' ? 'write-on-sheet' : 'question-paper',
    },
    questions,
  };
}
