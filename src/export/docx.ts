import {
  AlignmentType,
  BorderStyle,
  Document,
  Math as DocxMath,
  MathComponent,
  MathFraction,
  MathRadical,
  MathRun,
  MathSubScript,
  MathSuperScript,
  Packer,
  PageOrientation,
  Paragraph,
  Table,
  TableCell,
  TableRow,
  TextRun,
  WidthType,
} from 'docx';
import { PAPER_SIZES_MM, PaperQuestion, QuestionPaper, WordFontSettings } from '../types';
import {
  formatOptionLabel,
  formatQuestionNumber,
  toLocalDigits,
} from '../utils/numbering';
import { calculatePaperTotalMarks, calculateQuestionMarks, downloadBlob, safeFilename } from '../utils/storage';

const LATEX_SYMBOLS: Record<string, string> = {
  '\\times': '×',
  '\\cdot': '·',
  '\\div': '÷',
  '\\pm': '±',
  '\\mp': '∓',
  '\\leq': '≤',
  '\\le': '≤',
  '\\geq': '≥',
  '\\ge': '≥',
  '\\neq': '≠',
  '\\ne': '≠',
  '\\approx': '≈',
  '\\equiv': '≡',
  '\\pi': 'π',
  '\\theta': 'θ',
  '\\alpha': 'α',
  '\\beta': 'β',
  '\\gamma': 'γ',
  '\\delta': 'δ',
  '\\Delta': 'Δ',
  '\\circ': '°',
  '\\degree': '°',
  '\\angle': '∠',
  '\\triangle': '△',
  '\\perp': '⊥',
  '\\parallel': '∥',
  '\\infty': '∞',
  '\\sum': '∑',
  '\\int': '∫',
  '\\rightarrow': '→',
  '\\Rightarrow': '⇒',
  '\\in': '∈',
  '\\notin': '∉',
  '\\subset': '⊂',
  '\\cup': '∪',
  '\\cap': '∩',
  '\\therefore': '∴',
  '\\because': '∵',
};

function mmToTwip(mm: number): number {
  return Math.round((mm / 25.4) * 1440);
}

function readBracedGroup(src: string, start: number): [string, number] {
  if (src[start] === '{') {
    let depth = 1;
    let i = start + 1;
    while (i < src.length && depth > 0) {
      if (src[i] === '{') depth++;
      else if (src[i] === '}') depth--;
      i++;
    }
    return [src.slice(start + 1, i - 1), i];
  }
  return [src[start] ?? '', start + 1];
}

function latexToMathComponents(rawLatex: string): MathComponent[] {
  const s = rawLatex.trim();
  const out: MathComponent[] = [];
  let i = 0;

  while (i < s.length) {
    if (s[i] === ' ') {
      i++;
      continue;
    }

    // \frac{num}{den}
    if (s.startsWith('\\frac', i)) {
      i += 5;
      while (s[i] === ' ') i++;
      const [num, next1] = readBracedGroup(s, i);
      i = next1;
      while (s[i] === ' ') i++;
      const [den, next2] = readBracedGroup(s, i);
      i = next2;
      out.push(
        new MathFraction({
          numerator: latexToMathComponents(num),
          denominator: latexToMathComponents(den),
        })
      );
      continue;
    }

    // \sqrt{rad}
    if (s.startsWith('\\sqrt', i)) {
      i += 5;
      while (s[i] === ' ') i++;
      const [inner, next] = readBracedGroup(s, i);
      i = next;
      out.push(
        new MathRadical({
          children: latexToMathComponents(inner),
        })
      );
      continue;
    }

    // Named symbols
    if (s[i] === '\\') {
      const match = s.slice(i).match(/^\\[a-zA-Z]+/);
      if (match) {
        const cmd = match[0];
        i += cmd.length;
        out.push(new MathRun(LATEX_SYMBOLS[cmd] ?? cmd.slice(1)));
        continue;
      }
    }

    // Token (single char or braced group)
    let token = '';
    if (s[i] === '{') {
      const [inner, next] = readBracedGroup(s, i);
      i = next;
      token = inner;
    } else {
      token = s[i];
      i++;
    }

    // Check superscript / subscript directly attached
    if (s[i] === '^') {
      i++;
      const [sup, next] = readBracedGroup(s, i);
      i = next;
      out.push(
        new MathSuperScript({
          children: latexToMathComponents(token),
          superScript: latexToMathComponents(sup),
        })
      );
      continue;
    }

    if (s[i] === '_') {
      i++;
      const [sub, next] = readBracedGroup(s, i);
      i = next;
      out.push(
        new MathSubScript({
          children: latexToMathComponents(token),
          subScript: latexToMathComponents(sub),
        })
      );
      continue;
    }

    out.push(new MathRun(token));
  }

  return out.length > 0 ? out : [new MathRun('')];
}

function buildFontSpec(paper: QuestionPaper, fonts: WordFontSettings) {
  if (paper.settings.paperLang === 'bn') {
    return {
      ascii: fonts.enFont,
      hAnsi: fonts.enFont,
      cs: fonts.bnFont,
      eastAsia: fonts.bnFont,
    };
  }
  if (paper.settings.paperLang === 'ar') {
    return {
      ascii: fonts.enFont,
      hAnsi: fonts.enFont,
      cs: fonts.arFont,
      eastAsia: fonts.arFont,
    };
  }
  return {
    ascii: fonts.enFont,
    hAnsi: fonts.enFont,
    cs: fonts.bnFont,
  };
}

function textWithEquationsToChildren(
  input: string,
  sizeHalfPt: number,
  fontSpec: ReturnType<typeof buildFontSpec>,
  opts: { bold?: boolean; italics?: boolean; color?: string; rtl?: boolean } = {}
): (TextRun | DocxMath)[] {
  if (!input) return [];
  const regex = /(\$\$[\s\S]+?\$\$|\$[^$\n]+?\$)/g;
  const parts = input.split(regex);
  const children: (TextRun | DocxMath)[] = [];

  for (const part of parts) {
    if (!part) continue;
    if ((part.startsWith('$$') && part.endsWith('$$')) || (part.startsWith('$') && part.endsWith('$'))) {
      const expr = part.startsWith('$$') ? part.slice(2, -2) : part.slice(1, -1);
      children.push(
        new DocxMath({
          children: latexToMathComponents(expr),
        })
      );
    } else {
      children.push(
        new TextRun({
          text: part,
          size: sizeHalfPt,
          font: fontSpec,
          bold: opts.bold,
          italics: opts.italics,
          color: opts.color,
          rightToLeft: opts.rtl,
        })
      );
    }
  }
  return children;
}

function borderNone() {
  return { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' };
}

function borderThin(color = '475569') {
  return { style: BorderStyle.SINGLE, size: 6, color };
}

export async function exportPaperToDocx(
  paper: QuestionPaper,
  wordFonts: WordFontSettings
): Promise<void> {
  const sizeMeta = PAPER_SIZES_MM[paper.settings.size];
  const fontSpec = buildFontSpec(paper, wordFonts);
  const isRtl = paper.settings.paperLang === 'ar';
  const basePt = paper.settings.fontSizePt || 11;
  const halfPt = Math.round(basePt * 2);
  const totalMarks = calculatePaperTotalMarks(paper);
  const lang = paper.settings.paperLang;

  const headerChildren: (Paragraph | Table)[] = [];

  // Header block
  if (paper.schoolName.trim()) {
    headerChildren.push(
      new Paragraph({
        alignment: AlignmentType.CENTER,
        bidirectional: isRtl,
        spacing: { after: 40 },
        children: [
          new TextRun({
            text: paper.schoolName,
            bold: true,
            size: halfPt + 10,
            font: fontSpec,
            rightToLeft: isRtl,
          }),
        ],
      })
    );
  }
  if (paper.schoolAddress.trim()) {
    headerChildren.push(
      new Paragraph({
        alignment: AlignmentType.CENTER,
        bidirectional: isRtl,
        spacing: { after: 40 },
        children: [
          new TextRun({
            text: paper.schoolAddress,
            size: halfPt - 2,
            font: fontSpec,
            color: '374151',
            rightToLeft: isRtl,
          }),
        ],
      })
    );
  }
  if (paper.examTitle.trim()) {
    headerChildren.push(
      new Paragraph({
        alignment: AlignmentType.CENTER,
        bidirectional: isRtl,
        spacing: { after: 80 },
        children: [
          new TextRun({
            text: paper.examTitle,
            bold: true,
            size: halfPt + 2,
            font: fontSpec,
            rightToLeft: isRtl,
          }),
        ],
      })
    );
  }

  // Meta row (Class / Subject / Time / Full marks)
  const metaParts = [
    paper.className
      ? `${lang === 'bn' ? 'শ্রেণি' : lang === 'ar' ? 'الصف' : 'Class'}: ${paper.className}`
      : '',
    paper.subject
      ? `${lang === 'bn' ? 'বিষয়' : lang === 'ar' ? 'المادة' : 'Subject'}: ${paper.subject}`
      : '',
    paper.paperCode
      ? `${lang === 'bn' ? 'সেট' : lang === 'ar' ? 'النموذج' : 'Set'}: ${paper.paperCode}`
      : '',
    paper.duration
      ? `${lang === 'bn' ? 'সময়' : lang === 'ar' ? 'الوقت' : 'Time'}: ${paper.duration}`
      : '',
    `${lang === 'bn' ? 'পূর্ণমান' : lang === 'ar' ? 'الدرجة' : 'Full Marks'}: ${toLocalDigits(
      paper.fullMarks || totalMarks,
      lang
    )}`,
  ].filter(Boolean);

  headerChildren.push(
    new Paragraph({
      alignment: AlignmentType.CENTER,
      bidirectional: isRtl,
      spacing: { after: 80 },
      border: {
        top: borderThin('334155'),
        bottom: borderThin('334155'),
      },
      children: [
        new TextRun({
          text: metaParts.join('   |   '),
          bold: true,
          size: halfPt - 1,
          font: fontSpec,
          rightToLeft: isRtl,
        }),
      ],
    })
  );

  // Student info boxes
  if (paper.settings.showStudentBox) {
    const cells: TableCell[] = [
      new TableCell({
        width: { size: 45, type: WidthType.PERCENTAGE },
        borders: { top: borderThin('94A3B8'), bottom: borderThin('94A3B8'), left: borderThin('94A3B8'), right: borderThin('94A3B8') },
        children: [
          new Paragraph({
            bidirectional: isRtl,
            children: [
              new TextRun({
                text: `${lang === 'bn' ? 'নাম' : lang === 'ar' ? 'الاسم' : 'Name'}: `,
                bold: true,
                size: halfPt - 2,
                font: fontSpec,
                rightToLeft: isRtl,
              }),
            ],
          }),
        ],
      }),
    ];
    if (paper.settings.showRollBox) {
      cells.push(
        new TableCell({
          width: { size: 25, type: WidthType.PERCENTAGE },
          borders: { top: borderThin('94A3B8'), bottom: borderThin('94A3B8'), left: borderThin('94A3B8'), right: borderThin('94A3B8') },
          children: [
            new Paragraph({
              bidirectional: isRtl,
              children: [
                new TextRun({
                  text: `${lang === 'bn' ? 'রোল' : lang === 'ar' ? 'الرقم' : 'Roll'}: `,
                  bold: true,
                  size: halfPt - 2,
                  font: fontSpec,
                  rightToLeft: isRtl,
                }),
              ],
            }),
          ],
        })
      );
    }
    if (paper.settings.showMarksBox) {
      cells.push(
        new TableCell({
          width: { size: 30, type: WidthType.PERCENTAGE },
          borders: { top: borderThin('94A3B8'), bottom: borderThin('94A3B8'), left: borderThin('94A3B8'), right: borderThin('94A3B8') },
          children: [
            new Paragraph({
              bidirectional: isRtl,
              children: [
                new TextRun({
                  text: `${lang === 'bn' ? 'প্রাপ্ত নম্বর' : lang === 'ar' ? 'الدرجة' : 'Marks'}: `,
                  bold: true,
                  size: halfPt - 2,
                  font: fontSpec,
                  rightToLeft: isRtl,
                }),
              ],
            }),
          ],
        })
      );
    }
    headerChildren.push(
      new Table({
        width: { size: 100, type: WidthType.PERCENTAGE },
        rows: [new TableRow({ children: cells })],
      })
    );
  }

  if (paper.instructions.trim()) {
    headerChildren.push(
      new Paragraph({
        alignment: isRtl ? AlignmentType.RIGHT : AlignmentType.LEFT,
        bidirectional: isRtl,
        spacing: { before: 80, after: 120 },
        children: [
          new TextRun({
            text: paper.instructions,
            italics: true,
            size: halfPt - 2,
            font: fontSpec,
            color: '374151',
            rightToLeft: isRtl,
          }),
        ],
      })
    );
  }

  const questionChildren: (Paragraph | Table)[] = [];
  let qCounter = 0;

  const addQuestionToDoc = (q: PaperQuestion) => {
    if (q.kind === 'section') {
      questionChildren.push(
        new Paragraph({
          alignment: isRtl ? AlignmentType.RIGHT : AlignmentType.LEFT,
          bidirectional: isRtl,
          keepNext: true,
          spacing: { before: 160, after: 40 },
          border: { bottom: borderThin('CBD5E1') },
          children: [
            new TextRun({
              text: q.text,
              bold: true,
              size: halfPt + 1,
              font: fontSpec,
              rightToLeft: isRtl,
            }),
            ...(q.subtitle
              ? [
                  new TextRun({
                    text: `   (${q.subtitle})`,
                    italics: true,
                    size: halfPt - 2,
                    font: fontSpec,
                    color: '4B5563',
                    rightToLeft: isRtl,
                  }),
                ]
              : []),
          ],
        })
      );
      return;
    }

    qCounter += 1;
    const numLabel = formatQuestionNumber(qCounter - 1, paper.settings.numberingStyle);
    const qMarks = calculateQuestionMarks(q);

    questionChildren.push(
      new Paragraph({
        alignment: isRtl ? AlignmentType.RIGHT : AlignmentType.LEFT,
        bidirectional: isRtl,
        spacing: { before: 100, after: 40 },
        children: [
          new TextRun({
            text: `${numLabel} `,
            bold: true,
            size: halfPt,
            font: fontSpec,
            rightToLeft: isRtl,
          }),
          ...textWithEquationsToChildren(q.text, halfPt, fontSpec, { rtl: isRtl }),
          ...(qMarks > 0
            ? [
                new TextRun({
                  text: `  [${toLocalDigits(qMarks, lang)}]`,
                  bold: true,
                  size: halfPt - 2,
                  font: fontSpec,
                  color: '475569',
                  rightToLeft: isRtl,
                }),
              ]
            : []),
        ],
      })
    );

    if (q.kind === 'mcq' && q.options && q.options.length > 0) {
      const cols = q.mcqCols === 4 ? 4 : q.mcqCols === 1 ? 1 : 2;
      const rows: TableRow[] = [];
      for (let i = 0; i < q.options.length; i += cols) {
        const slice = q.options.slice(i, i + cols);
        while (slice.length < cols) slice.push('');
        rows.push(
          new TableRow({
            children: slice.map((opt, cIdx) => {
              const actualIdx = i + cIdx;
              return new TableCell({
                width: { size: Math.floor(100 / cols), type: WidthType.PERCENTAGE },
                borders: {
                  top: borderNone(),
                  bottom: borderNone(),
                  left: borderNone(),
                  right: borderNone(),
                },
                children: [
                  new Paragraph({
                    bidirectional: isRtl,
                    spacing: { before: 15, after: 15 },
                    children: opt
                      ? [
                          new TextRun({
                            text: `${formatOptionLabel(actualIdx, lang)} `,
                            bold: true,
                            size: halfPt - 1,
                            font: fontSpec,
                            rightToLeft: isRtl,
                          }),
                          ...textWithEquationsToChildren(opt, halfPt - 1, fontSpec, {
                            rtl: isRtl,
                          }),
                        ]
                      : [],
                  }),
                ],
              });
            }),
          })
        );
      }
      questionChildren.push(
        new Table({
          width: { size: 100, type: WidthType.PERCENTAGE },
          rows,
        })
      );
    }

    if (q.kind === 'cq' && q.parts && q.parts.length > 0) {
      for (const part of q.parts) {
        questionChildren.push(
          new Paragraph({
            alignment: isRtl ? AlignmentType.RIGHT : AlignmentType.LEFT,
            bidirectional: isRtl,
            indent: { left: 320 },
            spacing: { before: 20, after: 20 },
            children: [
              new TextRun({
                text: `(${part.label}) `,
                bold: true,
                size: halfPt - 1,
                font: fontSpec,
                rightToLeft: isRtl,
              }),
              ...textWithEquationsToChildren(part.text || '...', halfPt - 1, fontSpec, {
                rtl: isRtl,
              }),
              new TextRun({
                text: `  [${toLocalDigits(part.marks, lang)}]`,
                size: halfPt - 2,
                font: fontSpec,
                color: '475569',
              }),
            ],
          })
        );
      }
    }

    if (q.kind === 'short' && q.lines && q.lines > 0) {
      for (let l = 0; l < Math.min(q.lines, 5); l++) {
        questionChildren.push(
          new Paragraph({
            spacing: { before: 140, after: 40 },
            border: { bottom: borderThin('CBD5E1') },
            children: [new TextRun({ text: ' ', size: halfPt - 4 })],
          })
        );
      }
    }

    if (q.kind === 'writing') {
      const cols = Math.max(2, Math.min(8, q.boxCount || 6));
      const rowsCount = Math.max(1, Math.min(4, q.boxRows || 2));
      const traceChars = (q.traceText || '').trim().split(/\s+/).filter(Boolean);
      const tableRows: TableRow[] = [];
      for (let r = 0; r < rowsCount; r++) {
        tableRows.push(
          new TableRow({
            children: Array.from({ length: cols }).map((_, c) => {
              const showTrace = r === 0 && traceChars[c];
              return new TableCell({
                width: { size: Math.floor(100 / cols), type: WidthType.PERCENTAGE },
                borders: {
                  top: borderThin('64748B'),
                  bottom: borderThin('64748B'),
                  left: borderThin('64748B'),
                  right: borderThin('64748B'),
                },
                children: [
                  new Paragraph({
                    alignment: AlignmentType.CENTER,
                    spacing: { before: 120, after: 120 },
                    children: [
                      new TextRun({
                        text: showTrace || ' ',
                        size: halfPt + 4,
                        color: showTrace ? '94A3B8' : 'FFFFFF',
                        font: fontSpec,
                      }),
                    ],
                  }),
                ],
              });
            }),
          })
        );
      }
      questionChildren.push(
        new Table({
          width: { size: 100, type: WidthType.PERCENTAGE },
          rows: tableRows,
        })
      );
    }
  };

  paper.questions.forEach(addQuestionToDoc);

  // Optional Answer Key section on next page
  const mcqItems = paper.questions.filter((q) => q.kind === 'mcq');
  const answerKeyChildren: Paragraph[] = [];
  if (paper.settings.showAnswerKeyPage && mcqItems.length > 0) {
    answerKeyChildren.push(
      new Paragraph({
        pageBreakBefore: true,
        alignment: AlignmentType.CENTER,
        spacing: { after: 120 },
        children: [
          new TextRun({
            text:
              lang === 'bn'
                ? 'উত্তরমালা (শিক্ষক কপি)'
                : lang === 'ar'
                ? 'نموذج الإجابة (نسخة المعلم)'
                : 'Answer Key (Teacher Copy)',
            bold: true,
            size: halfPt + 4,
            font: fontSpec,
          }),
        ],
      })
    );
    let idx = 0;
    for (const q of paper.questions) {
      if (q.kind === 'section') continue;
      idx += 1;
      if (q.kind === 'mcq') {
        const ansIdx = q.answerIndex ?? 0;
        const optText = q.options?.[ansIdx] ?? '';
        answerKeyChildren.push(
          new Paragraph({
            bidirectional: isRtl,
            spacing: { after: 40 },
            children: [
              new TextRun({
                text: `${formatQuestionNumber(idx - 1, paper.settings.numberingStyle)} ${formatOptionLabel(
                  ansIdx,
                  lang
                )} `,
                bold: true,
                size: halfPt - 1,
                font: fontSpec,
                rightToLeft: isRtl,
              }),
              ...textWithEquationsToChildren(optText, halfPt - 1, fontSpec, { rtl: isRtl }),
            ],
          })
        );
      }
    }
  }

  const pageSize = {
    width: mmToTwip(sizeMeta.width),
    height: mmToTwip(sizeMeta.height),
    orientation: PageOrientation.PORTRAIT,
  };
  const margins = {
    top: mmToTwip(paper.settings.marginMm),
    right: mmToTwip(paper.settings.marginMm),
    bottom: mmToTwip(paper.settings.marginMm),
    left: mmToTwip(paper.settings.marginMm),
  };

  const doc = new Document({
    sections:
      paper.settings.columns === 2 && paper.settings.columnScope === 'questions'
        ? [
            {
              properties: { page: { size: pageSize, margin: margins } },
              children: headerChildren,
            },
            {
              properties: {
                page: { size: pageSize, margin: margins },
                column: { count: 2, space: mmToTwip(7), separate: true },
              },
              children: questionChildren,
            },
            ...(answerKeyChildren.length > 0
              ? [
                  {
                    properties: { page: { size: pageSize, margin: margins } },
                    children: answerKeyChildren,
                  },
                ]
              : []),
          ]
        : [
            {
              properties: {
                page: { size: pageSize, margin: margins },
                ...(paper.settings.columns === 2
                  ? { column: { count: 2, space: mmToTwip(7), separate: true } }
                  : {}),
              },
              children: [...headerChildren, ...questionChildren, ...answerKeyChildren],
            },
          ],
  });

  const blob = await Packer.toBlob(doc);
  downloadBlob(blob, safeFilename(paper.title, 'docx'));
}
