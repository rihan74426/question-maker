import type { QuestionPaper } from '../types';
import {
  buildNormalizedPaperDocument,
  ExportDocumentMode,
  NormalizedPaperDocument,
} from '../domain/documentModel';

function esc(raw: string): string {
  return String(raw ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function downloadBlob(content: string, filename: string, mime: string) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

function safeSlug(raw: string): string {
  return (raw || 'exam-paper').replace(/[^\p{L}\p{N}\-_ ]+/gu, '').trim().replace(/\s+/g, '-').slice(0, 48) || 'exam-paper';
}

export function renderUnifiedDocumentHtml(doc: NormalizedPaperDocument): string {
  const dirAttr = `dir="${doc.dir}"`;
  const titleSuffix =
    doc.mode === 'answer-key'
      ? ' — Answer Key &amp; Marking Guide'
      : doc.mode === 'blueprint'
      ? ' — Exam Blueprint'
      : '';

  const marksLabel = doc.hasOptionalRules
    ? `Full Marks: ${doc.maxObtainableMarks} (Available: ${doc.totalAvailableMarks})`
    : `Full Marks: ${doc.totalAvailableMarks || doc.fullMarks}`;

  let bodyHtml = '';
  if (doc.mode === 'blueprint') {
    const bp = doc.blueprint;
    const rows = doc.sections
      .map(
        (sec) => `<tr>
          <td>${esc(sec.title || 'General Section')}</td>
          <td class="num">${sec.suppliedCount}</td>
          <td class="num">${sec.requiredCount ?? sec.suppliedCount}</td>
          <td class="num">${sec.availableMarks}</td>
          <td class="num">${sec.obtainableMarks}</td>
        </tr>`
      )
      .join('');

    bodyHtml = `
      <h2>Exam Blueprint Summary</h2>
      <div class="meta-grid">
        <div><strong>Class:</strong> ${esc(bp.className)}</div>
        <div><strong>Subject:</strong> ${esc(bp.subject)}</div>
        <div><strong>Language:</strong> ${esc(bp.paperLang.toUpperCase())}</div>
        <div><strong>Duration:</strong> ${esc(bp.duration)}</div>
        <div><strong>Target Full Marks:</strong> ${bp.fullMarks}</div>
        <div><strong>Difficulty Split:</strong> Easy ${bp.difficultySplit.easy}% · Std ${bp.difficultySplit.standard}% · Hard ${bp.difficultySplit.challenging}%</div>
      </div>
      <h3>Target Question Counts</h3>
      <table>
        <thead><tr><th>Type</th><th class="num">Target</th><th class="num">Marks / Q</th><th class="num">Subtotal</th></tr></thead>
        <tbody>
          ${(['mcq', 'short', 'fill', 'cq'] as const)
            .map(
              (k) => `<tr>
                <td>${k.toUpperCase()}</td>
                <td class="num">${bp.targetCounts[k]}</td>
                <td class="num">${bp.marksPerType[k]}</td>
                <td class="num">${bp.targetCounts[k] * bp.marksPerType[k]}</td>
              </tr>`
            )
            .join('')}
        </tbody>
      </table>
      <h3>Sections &amp; Optional Rules</h3>
      <table>
        <thead><tr><th>Section</th><th class="num">Supplied</th><th class="num">Required</th><th class="num">Available</th><th class="num">Obtainable</th></tr></thead>
        <tbody>${rows || '<tr><td colspan="5">No sections defined yet.</td></tr>'}</tbody>
      </table>
      ${
        bp.chapters.length > 0
          ? `<h3>Chapters / Topics</h3><p>${bp.chapters.map(esc).join(' · ')}</p>`
          : ''
      }
    `;
  } else {
    bodyHtml = doc.sections
      .map((sec) => {
        const secHead = sec.title
          ? `<div class="section-head">
              <h3>${esc(sec.title)}</h3>
              ${sec.subtitle ? `<p class="sub">${esc(sec.subtitle)}</p>` : ''}
              ${
                sec.requiredCount && sec.requiredCount < sec.suppliedCount
                  ? `<p class="rule">Answer any ${sec.requiredCount} of ${sec.suppliedCount} (${sec.obtainableMarks} marks obtainable / ${sec.availableMarks} available)</p>`
                  : ''
              }
            </div>`
          : '';
        const itemsHtml = sec.questions
          .map((q) => {
            if (q.kind === 'passage') {
              return `<div class="passage">
                ${q.passageTitle ? `<strong>${esc(q.passageTitle)}</strong>` : ''}
                ${q.text ? `<p>${esc(q.text)}</p>` : ''}
                ${q.passageBody ? `<p class="passage-body">${esc(q.passageBody)}</p>` : ''}
              </div>`;
            }
            const head = `<div class="q-row">
              ${q.displayNumber ? `<span class="q-num">${esc(q.displayNumber)}</span>` : ''}
              <span class="q-text">${esc(q.text)}</span>
              ${q.marks > 0 ? `<span class="q-marks">${q.marks}</span>` : ''}
            </div>`;
            const optsHtml =
              q.kind === 'mcq' && q.options
                ? `<div class="opts">${q.options
                    .map((opt, idx) => {
                      const isAns = doc.mode === 'answer-key' && q.correctIndex === idx;
                      return `<div class="opt ${isAns ? 'correct' : ''}">${String.fromCharCode(97 + idx)}) ${esc(opt)}${isAns ? ' ✓' : ''}</div>`;
                    })
                    .join('')}</div>`
                : '';
            const partsHtml =
              q.parts && q.parts.length > 0
                ? `<div class="parts">${q.parts
                    .map(
                      (p) => `<div class="part"><span>(${esc(p.label)}) ${esc(p.text)}</span><span class="q-marks">${p.marks}</span></div>`
                    )
                    .join('')}</div>`
                : '';
            const answerBlock =
              doc.mode === 'answer-key' && (q.correctLabel || q.answerText)
                ? `<div class="ans-box"><strong>Answer / Rubric:</strong> ${
                    q.correctLabel ? `Option ${esc(q.correctLabel)}` : ''
                  }${q.correctLabel && q.answerText ? ' — ' : ''}${esc(q.answerText ?? '')}</div>`
                : '';
            return `<div class="q-item">${head}${optsHtml}${partsHtml}${answerBlock}</div>`;
          })
          .join('');
        return `<section>${secHead}${itemsHtml}</section>`;
      })
      .join('');
  }

  return `<!doctype html>
<html lang="${doc.language}" ${dirAttr}>
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>${esc(doc.examTitle || doc.subject || 'Exam Paper')}${titleSuffix}</title>
<style>
  body { font-family: 'Hind Siliguri', 'Noto Naskh Arabic', 'Plus Jakarta Sans', system-ui, sans-serif; color: #111827; max-width: 820px; margin: 24px auto; padding: 0 20px; line-height: 1.55; }
  header { text-align: center; border-bottom: 1.5px solid #0F5E4D; padding-bottom: 12px; margin-bottom: 16px; }
  header h1 { margin: 0; font-size: 20px; }
  header p { margin: 3px 0; font-size: 13px; color: #374151; }
  .meta-bar { display: flex; justify-content: space-between; font-size: 12.5px; margin-top: 8px; padding-top: 6px; border-top: 1px dashed #cbd5e1; }
  .section-head { margin: 18px 0 10px; border-bottom: 1px solid #e2e8f0; padding-bottom: 4px; }
  .section-head h3 { margin: 0; font-size: 15px; }
  .sub, .rule { margin: 2px 0; font-size: 12px; color: #475569; }
  .q-item { margin-bottom: 12px; break-inside: avoid; }
  .q-row { display: flex; gap: 8px; align-items: baseline; }
  .q-num { font-weight: 700; min-width: 24px; }
  .q-text { flex: 1; }
  .q-marks { font-weight: 600; font-variant-numeric: tabular-nums; margin-inline-start: 8px; }
  .opts { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 4px 16px; margin: 6px 0 0 28px; font-size: 13.5px; }
  .opt.correct { color: #0F5E4D; font-weight: 700; }
  .parts { margin: 6px 0 0 28px; }
  .part { display: flex; justify-content: space-between; font-size: 13.5px; padding: 2px 0; }
  .ans-box { margin: 6px 0 0 28px; background: #F0FDF9; border: 1px solid #99F6E4; padding: 6px 10px; border-radius: 6px; font-size: 12.5px; color: #0F5E4D; }
  .passage { background: #f8fafc; border: 1px solid #e2e8f0; padding: 10px; border-radius: 6px; margin-bottom: 12px; }
  table { width: 100%; border-collapse: collapse; margin: 10px 0 18px; font-size: 13px; }
  th, td { border: 1px solid #cbd5e1; padding: 6px 10px; text-align: start; }
  .num { text-align: end; font-variant-numeric: tabular-nums; }
  .meta-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 6px 16px; font-size: 13px; margin-bottom: 12px; }
  @media print { body { margin: 0; padding: 0; max-width: none; } }
</style>
</head>
<body>
  <header>
    <h1>${esc(doc.schoolName || 'Examination')}</h1>
    ${doc.schoolAddress ? `<p>${esc(doc.schoolAddress)}</p>` : ''}
    <p><strong>${esc(doc.examTitle)}${titleSuffix}</strong></p>
    <p>${esc([doc.className, doc.subject].filter(Boolean).join(' · '))}</p>
    <div class="meta-bar">
      <span>Time: ${esc(doc.duration || '—')}</span>
      <span>${esc(marksLabel)}</span>
    </div>
  </header>
  ${doc.mode === 'student' && doc.instructions ? `<p style="font-size:12.5px;color:#334155;"><em>${esc(doc.instructions)}</em></p>` : ''}
  ${bodyHtml}
</body>
</html>`;
}

export function exportPaperByMode(paper: QuestionPaper, mode: ExportDocumentMode): void {
  const doc = buildNormalizedPaperDocument(paper, mode);
  const html = renderUnifiedDocumentHtml(doc);
  const base = safeSlug(`${paper.className}-${paper.subject}-${paper.examTitle}`);
  downloadBlob(html, `${base}-${mode}.html`, 'text/html;charset=utf-8');
}
