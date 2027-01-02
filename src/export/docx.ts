import {
  AlignmentType,
  BorderStyle,
  Column,
  Document,
  Footer,
  ImageRun,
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
  SectionType,
  Table,
  TableCell,
  TableRow,
  TabStopType,
  TextRun,
  UnderlineType,
  WidthType,
} from 'docx';
import { PAPER_SIZES_MM, PaperQuestion, QuestionPaper, WordFontSettings } from '../types';
import { parseInlineFormat } from '../utils/inlineFormat';
import {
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
import { resolvePaperLayout } from '../domain/paperLayout';
import {
  computeColumnWidthsMm,
  getSheetGeometryMm,
  mmToTwips,
} from '../utils/layoutGeometry';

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

const ROMAN_LOWER = ['i', 'ii', 'iii', 'iv', 'v', 'vi'];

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
  const s = rawLatex
    .trim()
    .replace(/\^\s*\{\s*\\(?:circ|degree)\s*\}/g, '°')
    .replace(/\^\s*\\(?:circ|degree)\b/g, '°');
  const out: MathComponent[] = [];
  let i = 0;

  while (i < s.length) {
    if (s[i] === ' ') {
      i++;
      continue;
    }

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

    if (s[i] === '\\') {
      const match = s.slice(i).match(/^\\[a-zA-Z]+/);
      if (match) {
        const cmd = match[0];
        i += cmd.length;
        out.push(new MathRun(LATEX_SYMBOLS[cmd] ?? cmd.slice(1)));
        continue;
      }
    }

    if (s[i] === '^' || s[i] === '_') {
      const op = s[i];
      i++;
      const [script, next] = readBracedGroup(s, i);
      i = next;
      const scriptComp = latexToMathComponents(script);
      out.push(
        op === '^'
          ? new MathSuperScript({ children: [new MathRun('')], superScript: scriptComp })
          : new MathSubScript({ children: [new MathRun('')], subScript: scriptComp })
      );
      continue;
    }

    let token = '';
    if (s[i] === '{') {
      const [inner, next] = readBracedGroup(s, i);
      i = next;
      token = inner;
    } else {
      token = s[i];
      i++;
    }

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
      for (const sp of parseInlineFormat(part)) {
        children.push(
          new TextRun({
            text: sp.value,
            size: sizeHalfPt,
            font: fontSpec,
            bold: opts.bold || sp.kind === 'bold' || undefined,
            italics: opts.italics || sp.kind === 'italic' || undefined,
            underline: sp.kind === 'underline' ? { type: UnderlineType.SINGLE } : undefined,
            color: opts.color,
            rightToLeft: opts.rtl,
          })
        );
      }
    }
  }
  return children;
}

function borderNone() {
  return { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' };
}

function borderThin(color = '334155') {
  return { style: BorderStyle.SINGLE, size: 6, color };
}

function borderDashed(color = '64748B') {
  return { style: BorderStyle.DASHED, size: 6, color };
}

function allBorders(color = '334155') {
  const b = borderThin(color);
  return { top: b, bottom: b, left: b, right: b };
}

export function computeDocxPageSetup(paper: QuestionPaper) {
  const twoUp = Boolean(paper.settings.twoUpLandscape);
  const rawSize = twoUp ? PAPER_SIZES_MM.A4 : PAPER_SIZES_MM[paper.settings.size];
  const isLandscape = twoUp ? true : paper.settings.orientation === 'landscape';
  const widthMm = isLandscape ? rawSize.height : rawSize.width;
  const heightMm = isLandscape ? rawSize.width : rawSize.height;
  const marginMm = twoUp ? 6 : paper.settings.marginMm;
  const usableWidthMm = widthMm - 2 * marginMm;
  const halfSheetGapMm = 8;
  const halfSheetWidthMm = twoUp ? (usableWidthMm - halfSheetGapMm) / 2 : usableWidthMm;
  return {
    twoUp,
    rawSize,
    isLandscape,
    widthMm,
    heightMm,
    marginMm,
    usableWidthMm,
    halfSheetGapMm,
    halfSheetWidthMm,
  };
}

async function dataUrlToPngBytes(dataUrl: string): Promise<{ bytes: Uint8Array; width: number; height: number } | null> {
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = reject;
      el.src = dataUrl;
    });
    const maxDim = 220;
    const scale = Math.min(1, maxDim / Math.max(img.width || 1, img.height || 1));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(img.width * scale));
    canvas.height = Math.max(1, Math.round(img.height * scale));
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    const pngUrl = canvas.toDataURL('image/png');
    const b64 = pngUrl.split(',')[1];
    if (!b64) return null;
    const binary = atob(b64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    const displaySize = 54;
    const dispScale = displaySize / Math.max(canvas.width, canvas.height);
    return {
      bytes,
      width: Math.max(16, Math.round(canvas.width * dispScale)),
      height: Math.max(16, Math.round(canvas.height * dispScale)),
    };
  } catch {
    return null;
  }
}

export async function exportPaperToDocx(
  paper: QuestionPaper,
  wordFonts: WordFontSettings,
  logoDataUrl?: string
): Promise<void> {
  const setup = computeDocxPageSetup(paper);
  const { twoUp, rawSize, isLandscape } = setup;
  const sizeMeta = { ...rawSize, width: setup.widthMm, height: setup.heightMm };
  const fontSpec = buildFontSpec(paper, wordFonts);
  const arFontSpec = {
    ascii: wordFonts.enFont,
    hAnsi: wordFonts.enFont,
    cs: wordFonts.arFont,
    eastAsia: wordFonts.arFont,
  };
  const isRtl = paper.settings.paperLang === 'ar';
  const useBrackets = Boolean(paper.settings.marksBrackets);
  const useLocal =
    paper.settings.useLocalDigits !== undefined
      ? paper.settings.useLocalDigits
      : paper.settings.paperLang !== 'ar';
  const rawBasePt = paper.settings.fontSizePt || 11;
  const basePt = twoUp ? Math.max(8.5, rawBasePt - 1) : rawBasePt;
  const halfPt = Math.round(basePt * 2);
  const totalMarks = calculatePaperTotalMarks(paper);
  const lang = paper.settings.paperLang;
  const layout = resolvePaperLayout(paper);
  const activeRegion = layout.regions[0];
  const isTwoCol = !twoUp && paper.settings.columns === 2 && activeRegion.columns.length === 2;
  const isIndependent2Col = isTwoCol && activeRegion.mode === 'independent';
  const geom = getSheetGeometryMm(
    twoUp ? 'A4' : paper.settings.size,
    twoUp ? 'landscape' : paper.settings.orientation,
    setup.marginMm
  );
  const colGapMm = isTwoCol ? activeRegion.gapMm : 7;
  const colGapTwip = mmToTwips(colGapMm);
  const colWidthsMm = isTwoCol
    ? computeColumnWidthsMm(geom.usableWidthMm, activeRegion.columns, colGapMm)
    : [geom.usableWidthMm];
  const marginTwip = mmToTwip(setup.marginMm);
  const contentWidthTwip = mmToTwip(sizeMeta.width) - 2 * marginTwip;
  const twoUpHalfInnerTwip = mmToTwip(setup.halfSheetWidthMm);
  const twoUpGapHalfTwip = mmToTwip(setup.halfSheetGapMm / 2);
  const col0WidthTwip = mmToTwips(colWidthsMm[0] ?? geom.usableWidthMm);
  const col1WidthTwip = mmToTwips(colWidthsMm[1] ?? geom.usableWidthMm);
  const hasCustomWeights =
    isTwoCol && Math.abs(col0WidthTwip - col1WidthTwip) > Math.max(40, contentWidthTwip * 0.02);
  let activeTabPos = twoUp ? twoUpHalfInnerTwip : isTwoCol ? col0WidthTwip : contentWidthTwip;

  const logoInfo =
    paper.settings.showLogo && logoDataUrl ? await dataUrlToPngBytes(logoDataUrl) : null;

  const buildHeaderChildren = (): (Paragraph | Table)[] => {
    const headerChildren: (Paragraph | Table)[] = [];

    if (logoInfo) {
      headerChildren.push(
        new Paragraph({
          alignment: AlignmentType.CENTER,
          spacing: { after: 40 },
          children: [
            new ImageRun({
              type: 'png',
              data: logoInfo.bytes,
              transformation: { width: logoInfo.width, height: logoInfo.height },
            }),
          ],
        })
      );
    }

  if (paper.schoolName.trim()) {
    headerChildren.push(
      new Paragraph({
        alignment: AlignmentType.CENTER,
        bidirectional: isRtl,
        spacing: { after: 30 },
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
  if (paper.schoolNameAlt?.trim()) {
    headerChildren.push(
      new Paragraph({
        alignment: AlignmentType.CENTER,
        bidirectional: true,
        spacing: { after: 30 },
        children: [
          new TextRun({
            text: paper.schoolNameAlt,
            bold: true,
            size: halfPt + 4,
            font: { ...fontSpec, cs: wordFonts.arFont, eastAsia: wordFonts.arFont },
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
        spacing: { after: 30 },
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
        spacing: { after: 60 },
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
      lang,
      useLocal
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

  if (paper.settings.showStudentBox) {
    const cells: TableCell[] = [
      new TableCell({
        width: { size: 45, type: WidthType.PERCENTAGE },
        borders: allBorders('334155'),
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
          borders: allBorders('334155'),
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
          borders: allBorders('334155'),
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
  return headerChildren;
  };

  const headerChildren = twoUp ? [] : buildHeaderChildren();

  let questionChildren: (Paragraph | Table)[] = [];
  let qCounter = 0;

  const addQuestionToDoc = (q: PaperQuestion) => {
    if (q.kind === 'section') {
      if (paper.settings.restartNumbering) qCounter = 0;
      questionChildren.push(
        new Paragraph({
          alignment: isRtl ? AlignmentType.RIGHT : AlignmentType.LEFT,
          bidirectional: isRtl,
          keepNext: true,
          spacing: { before: 160, after: 40 },
          border: { bottom: borderThin('475569') },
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

    if (q.kind === 'passage') {
      if (q.passageTitle?.trim()) {
        questionChildren.push(
          new Paragraph({
            alignment: AlignmentType.CENTER,
            bidirectional: isRtl,
            keepNext: true,
            spacing: { before: 120, after: 40 },
            children: [
              new TextRun({
                text: q.passageTitle,
                bold: true,
                size: halfPt + 1,
                font: fontSpec,
                rightToLeft: isRtl,
              }),
            ],
          })
        );
      }
      if (q.text.trim()) {
        questionChildren.push(
          new Paragraph({
            alignment: isRtl ? AlignmentType.RIGHT : AlignmentType.LEFT,
            bidirectional: isRtl,
            spacing: { before: 40, after: 40 },
            children: textWithEquationsToChildren(q.text, halfPt, fontSpec, {
              bold: true,
              rtl: isRtl,
            }),
          })
        );
      }
      if (q.passageBody?.trim()) {
        questionChildren.push(
          new Table({
            width: { size: 100, type: WidthType.PERCENTAGE },
            rows: [
              new TableRow({
                children: [
                  new TableCell({
                    borders: allBorders('94A3B8'),
                    children: q.passageBody.split('\n').map(
                      (line) =>
                        new Paragraph({
                          bidirectional: isRtl,
                          spacing: { before: 30, after: 30 },
                          children: textWithEquationsToChildren(line, halfPt - 1, fontSpec, {
                            rtl: isRtl,
                          }),
                        })
                    ),
                  }),
                ],
              }),
            ],
          })
        );
      }
      return;
    }

    qCounter += 1;
    const qLang = q.lang || lang;
    const qRtl = qLang === 'ar';
    const qFontSpec = qLang === 'ar' ? arFontSpec : fontSpec;
    const numLabel = formatQuestionNumber(qCounter - 1, paper.settings.numberingStyle, useLocal);
    const qMarks = calculateQuestionMarks(q);
    const markText = formatMarksBadge(qMarks, lang, useBrackets, useLocal);
    const subStyle =
      q.subStyle ?? (qLang === 'bn' ? 'bn-paren' : qLang === 'ar' ? 'ar-alpha' : 'en-paren');

    if (q.kind === 'mcq' && q.stem?.trim()) {
      questionChildren.push(
        new Paragraph({
          alignment: qRtl ? AlignmentType.RIGHT : AlignmentType.LEFT,
          bidirectional: qRtl,
          spacing: { before: 80, after: 30 },
          border: allBorders('CBD5E1'),
          children: textWithEquationsToChildren(q.stem, halfPt - 1, qFontSpec, { rtl: qRtl }),
        })
      );
    }

    questionChildren.push(
      new Paragraph({
        alignment: qRtl ? AlignmentType.RIGHT : AlignmentType.LEFT,
        bidirectional: qRtl,
        indent: { left: 380, hanging: 380 },
        spacing: { before: 100, after: 40 },
        tabStops: [{ type: TabStopType.RIGHT, position: activeTabPos }],
        keepNext: q.kind === 'mcq' || q.kind === 'cq' || q.kind === 'grid' || q.kind === 'table',
        children: [
          ...(numLabel
            ? [
                new TextRun({
                  text: `${numLabel} `,
                  bold: true,
                  size: halfPt,
                  font: qFontSpec,
                  rightToLeft: qRtl,
                }),
              ]
            : []),
          ...textWithEquationsToChildren(q.text, halfPt, qFontSpec, { rtl: qRtl }),
          ...(q.choiceNote?.trim()
            ? [
                new TextRun({
                  text: ` ${q.choiceNote}`,
                  size: halfPt - 1,
                  font: qFontSpec,
                  color: '334155',
                  rightToLeft: qRtl,
                }),
              ]
            : []),
          ...(qMarks > 0 && q.kind !== 'cq'
            ? [
                new TextRun({
                  text: `\t${markText}`,
                  bold: true,
                  size: halfPt - 1,
                  font: fontSpec,
                  color: '111827',
                }),
              ]
            : []),
        ],
      })
    );

    // Bordered Word Bank / Preposition Count Box (parity with PaperPreview & HTML export)
    if (Array.isArray(q.wordBank) && q.wordBank.length > 0) {
      const cleanWords = q.wordBank.map((w) => w.trim()).filter(Boolean);
      if (cleanWords.length > 0) {
        const wbCols = cleanWords.length <= 5 ? cleanWords.length : cleanWords.length <= 10 ? 5 : 6;
        const wbRows: TableRow[] = [];
        for (let r = 0; r < cleanWords.length; r += wbCols) {
          const slice = cleanWords.slice(r, r + wbCols);
          while (slice.length < wbCols) slice.push('');
          wbRows.push(
            new TableRow({
              children: slice.map(
                (word) =>
                  new TableCell({
                    borders: allBorders('1E293B'),
                    margins: { top: 45, bottom: 45, left: 60, right: 60 },
                    children: [
                      new Paragraph({
                        alignment: AlignmentType.CENTER,
                        bidirectional: isRtl,
                        spacing: { before: 0, after: 0 },
                        children: [
                          new TextRun({
                            text: word,
                            size: Math.max(14, halfPt - 2),
                            font: fontSpec,
                            rightToLeft: isRtl,
                            color: '0F172A',
                          }),
                        ],
                      }),
                    ],
                  })
              ),
            })
          );
        }
        questionChildren.push(
          new Table({
            width: { size: 100, type: WidthType.PERCENTAGE },
            rows: wbRows,
          })
        );
      }
    }

    // MCQ multi-statements
    if (q.kind === 'mcq' && q.statements && q.statements.length > 0) {
      q.statements.forEach((st, idx) => {
        questionChildren.push(
          new Paragraph({
            alignment: isRtl ? AlignmentType.RIGHT : AlignmentType.LEFT,
            bidirectional: isRtl,
            indent: { left: 320 },
            spacing: { before: 10, after: 10 },
            children: [
              new TextRun({
                text: `${ROMAN_LOWER[idx] ?? idx + 1}) `,
                bold: true,
                size: halfPt - 1,
                font: fontSpec,
                rightToLeft: isRtl,
              }),
              ...textWithEquationsToChildren(st, halfPt - 1, fontSpec, { rtl: isRtl }),
            ],
          })
        );
      });
      if (q.statementPrompt?.trim()) {
        questionChildren.push(
          new Paragraph({
            alignment: isRtl ? AlignmentType.RIGHT : AlignmentType.LEFT,
            bidirectional: isRtl,
            indent: { left: 320 },
            spacing: { before: 10, after: 20 },
            children: [
              new TextRun({
                text: q.statementPrompt,
                bold: true,
                size: halfPt - 1,
                font: fontSpec,
                rightToLeft: isRtl,
              }),
            ],
          })
        );
      }
    }

    if (q.kind === 'mcq' && q.options && q.options.length > 0) {
      const cols = resolveMcqCols(
        q.options,
        q.mcqCols,
        paper.settings.mcqColsDefault,
        paper.settings.columns
      );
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
                    bidirectional: qRtl,
                    spacing: { before: 15, after: 15 },
                    children: opt
                      ? [
                          new TextRun({
                            text: `${formatOptionLabel(actualIdx, qLang)} `,
                            bold: true,
                            size: halfPt - 1,
                            font: qFontSpec,
                            rightToLeft: qRtl,
                          }),
                          ...textWithEquationsToChildren(opt, halfPt - 1, qFontSpec, {
                            rtl: qRtl,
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
          indent: { size: 380, type: WidthType.DXA },
          rows,
        })
      );
    }

    if (q.kind === 'group') {
      if (q.wordList?.trim()) {
        const p = new Paragraph({
          alignment: q.wordListBoxed ? AlignmentType.CENTER : isRtl ? AlignmentType.RIGHT : AlignmentType.LEFT,
          bidirectional: isRtl,
          spacing: { before: 40, after: 60 },
          indent: q.wordListBoxed ? undefined : { left: 320 },
          children: [
            new TextRun({
              text: q.wordList,
              size: halfPt - 1,
              font: fontSpec,
              rightToLeft: isRtl,
            }),
          ],
        });
        if (q.wordListBoxed) {
          questionChildren.push(
            new Table({
              width: { size: 100, type: WidthType.PERCENTAGE },
              rows: [
                new TableRow({
                  children: [
                    new TableCell({
                      borders: allBorders('1E293B'),
                      children: [p],
                    }),
                  ],
                }),
              ],
            })
          );
        } else {
          questionChildren.push(p);
        }
      }

      if (q.subItems && q.subItems.length > 0) {
        const cols = q.subCols === 3 ? 3 : q.subCols === 2 ? 2 : 1;
        if (cols === 1) {
          q.subItems.forEach((item, idx) => {
            questionChildren.push(
              new Paragraph({
                alignment: isRtl ? AlignmentType.RIGHT : AlignmentType.LEFT,
                bidirectional: isRtl,
                indent: { left: 320 },
                spacing: { before: 15, after: 15 },
                children: [
                  new TextRun({
                    text: `${formatSubItemLabel(idx, subStyle)} `,
                    bold: true,
                    size: halfPt - 1,
                    font: fontSpec,
                    rightToLeft: isRtl,
                  }),
                  ...textWithEquationsToChildren(item.text, halfPt - 1, fontSpec, { rtl: isRtl }),
                  ...(item.marks && item.marks > 0
                    ? [
                        new TextRun({
                          text: `   ${formatMarksBadge(item.marks, lang, useBrackets, useLocal)}`,
                          size: halfPt - 2,
                          font: fontSpec,
                          color: '334155',
                        }),
                      ]
                    : []),
                ],
              })
            );
          });
        } else {
          const rows: TableRow[] = [];
          for (let i = 0; i < q.subItems.length; i += cols) {
            const slice = q.subItems.slice(i, i + cols);
            rows.push(
              new TableRow({
                children: Array.from({ length: cols }).map((_, cIdx) => {
                  const item = slice[cIdx];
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
                        children: item
                          ? [
                              new TextRun({
                                text: `${formatSubItemLabel(actualIdx, subStyle)} `,
                                bold: true,
                                size: halfPt - 1,
                                font: fontSpec,
                                rightToLeft: isRtl,
                              }),
                              ...textWithEquationsToChildren(item.text, halfPt - 1, fontSpec, {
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
      }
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
                text: `   ${formatMarksBadge(part.marks, lang, useBrackets, useLocal)}`,
                size: halfPt - 2,
                font: fontSpec,
                color: '334155',
              }),
            ],
          })
        );
      }
    }

    if (q.kind === 'grid') {
      const mode = q.gridMode || 'empty';
      const cols = Math.max(1, Math.min(10, q.gridCols || 5));
      const rowsCount = Math.max(1, Math.min(6, q.gridRows || 1));
      const cells = q.gridCells || [];
      if (mode === 'arrange' && q.gridArrangeText?.trim()) {
        questionChildren.push(
          new Paragraph({
            alignment: AlignmentType.CENTER,
            spacing: { before: 60, after: 60 },
            children: [
              new TextRun({
                text: q.gridArrangeText,
                bold: true,
                size: halfPt + 2,
                font: fontSpec,
              }),
            ],
          })
        );
      }
      const totalCells =
        mode === 'fill' || mode === 'label-eq'
          ? Math.max(cols * rowsCount, cells.length)
          : cols * rowsCount;
      const actualRows = Math.ceil(totalCells / cols);
      const tRows: TableRow[] = [];
      for (let r = 0; r < actualRows; r++) {
        tRows.push(
          new TableRow({
            children: Array.from({ length: cols }).map((_, c) => {
              const idx = r * cols + c;
              const txt =
                mode === 'empty' || mode === 'arrange' ? ' ' : cells[idx] ?? ' ';
              return new TableCell({
                width: { size: Math.floor(100 / cols), type: WidthType.PERCENTAGE },
                borders: allBorders('111827'),
                children: [
                  new Paragraph({
                    alignment: mode === 'label-eq' ? AlignmentType.LEFT : AlignmentType.CENTER,
                    spacing: { before: 160, after: 160 },
                    children: [
                      new TextRun({
                        text: txt || ' ',
                        size: halfPt + 2,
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
          rows: tRows,
        })
      );
    }

    if (q.kind === 'table') {
      const tRows: TableRow[] = [];
      if (q.tableHeaders && q.tableHeaders.some((h) => h.trim())) {
        tRows.push(
          new TableRow({
            children: q.tableHeaders.map(
              (h) =>
                new TableCell({
                  borders: allBorders('1E293B'),
                  children: [
                    new Paragraph({
                      alignment: AlignmentType.CENTER,
                      spacing: { before: 40, after: 40 },
                      children: [
                        new TextRun({
                          text: h,
                          bold: true,
                          size: halfPt - 1,
                          font: fontSpec,
                        }),
                      ],
                    }),
                  ],
                })
            ),
          })
        );
      }
      (q.tableRows || []).forEach((row) => {
        tRows.push(
          new TableRow({
            children: row.map(
              (cell) =>
                new TableCell({
                  borders: allBorders('1E293B'),
                  children: [
                    new Paragraph({
                      alignment: q.tableCompact ? AlignmentType.CENTER : AlignmentType.LEFT,
                      spacing: { before: 30, after: 30 },
                      children: textWithEquationsToChildren(cell, halfPt - 1, fontSpec, {
                        rtl: isRtl,
                      }),
                    }),
                  ],
                })
            ),
          })
        );
      });
      if (tRows.length > 0) {
        questionChildren.push(
          new Table({
            width: { size: 100, type: WidthType.PERCENTAGE },
            rows: tRows,
          })
        );
      }
    }

    if (q.kind === 'drawing' && q.drawings && q.drawings.length > 0) {
      const rows: TableRow[] = [];
      for (let i = 0; i < q.drawings.length; i += 2) {
        const pair = [q.drawings[i], q.drawings[i + 1]];
        rows.push(
          new TableRow({
            children: pair.map((item, cIdx) => {
              const actualIdx = i + cIdx;
              return new TableCell({
                width: { size: 50, type: WidthType.PERCENTAGE },
                borders: item ? allBorders('94A3B8') : { top: borderNone(), bottom: borderNone(), left: borderNone(), right: borderNone() },
                children: item
                  ? [
                      new Paragraph({
                        alignment: AlignmentType.LEFT,
                        spacing: { before: 40, after: 200 },
                        children: [
                          new TextRun({
                            text: `${formatSubItemLabel(actualIdx, subStyle)} [${item.shape}]`,
                            size: halfPt - 2,
                            color: '64748B',
                            font: fontSpec,
                          }),
                        ],
                      }),
                      new Paragraph({
                        alignment: AlignmentType.CENTER,
                        spacing: { before: 180, after: 60 },
                        children: [
                          new TextRun({
                            text: item.caption,
                            bold: true,
                            size: halfPt - 1,
                            font: fontSpec,
                          }),
                        ],
                      }),
                    ]
                  : [new Paragraph({ children: [] })],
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

    if (paper.settings.paperPurpose === 'write-on-sheet' && q.kind === 'short' && q.lines && q.lines > 0) {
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
                borders: allBorders('64748B'),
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

  const separateRule = isTwoCol ? activeRegion.rule : paper.settings.columnRule !== false;
  let bodyChildren: (Paragraph | Table)[] = [];
  if (twoUp) {
    const buildCopy = (): (Paragraph | Table)[] => {
      const copyHeader = buildHeaderChildren();
      const copyQs: (Paragraph | Table)[] = [];
      questionChildren = copyQs;
      qCounter = 0;
      activeTabPos = twoUpHalfInnerTwip;
      paper.questions.forEach(addQuestionToDoc);
      const combined = [...copyHeader, ...copyQs];
      return combined.length > 0 ? combined : [new Paragraph({ children: [] })];
    };
    const leftCellTwip = Math.round(contentWidthTwip / 2);
    const rightCellTwip = Math.max(200, contentWidthTwip - leftCellTwip);
    const noBorders = {
      top: borderNone(),
      bottom: borderNone(),
      left: borderNone(),
      right: borderNone(),
    };
    bodyChildren = [
      new Table({
        width: { size: contentWidthTwip, type: WidthType.DXA },
        columnWidths: [leftCellTwip, rightCellTwip],
        borders: {
          top: borderNone(),
          bottom: borderNone(),
          left: borderNone(),
          right: borderNone(),
          insideHorizontal: borderNone(),
          insideVertical: borderNone(),
        },
        rows: [
          new TableRow({
            children: [
              new TableCell({
                width: { size: leftCellTwip, type: WidthType.DXA },
                borders: { ...noBorders, right: borderDashed('64748B') },
                margins: { top: 0, bottom: 0, left: 0, right: twoUpGapHalfTwip },
                children: buildCopy(),
              }),
              new TableCell({
                width: { size: rightCellTwip, type: WidthType.DXA },
                borders: noBorders,
                margins: { top: 0, bottom: 0, left: twoUpGapHalfTwip, right: 0 },
                children: buildCopy(),
              }),
            ],
          }),
        ],
      }),
    ];
  } else if (isIndependent2Col) {
    const qMap = new Map(paper.questions.map((q) => [q.id, q]));
    const col0Items: (Paragraph | Table)[] = [];
    const col1Items: (Paragraph | Table)[] = [];

    // Col 0
    if (paper.settings.columnScope === 'page') {
      col0Items.push(...headerChildren);
    }
    questionChildren = col0Items;
    activeTabPos = col0WidthTwip;
    activeRegion.columns[0].questionIds.forEach((qid) => {
      const q = qMap.get(qid);
      if (q) addQuestionToDoc(q);
    });
    if (col0Items.length === 0) {
      col0Items.push(new Paragraph({ children: [] }));
    }

    // Col 1
    questionChildren = col1Items;
    activeTabPos = col1WidthTwip;
    activeRegion.columns[1].questionIds.forEach((qid) => {
      const q = qMap.get(qid);
      if (q) addQuestionToDoc(q);
    });
    if (col1Items.length === 0) {
      col1Items.push(new Paragraph({ children: [] }));
    }

    const spacerHalf = Math.max(0, Math.round(colGapTwip / 2));
    const col0CellTwip = col0WidthTwip + spacerHalf;
    const col1CellTwip = Math.max(200, contentWidthTwip - col0CellTwip);
    const noBorders = {
      top: borderNone(),
      bottom: borderNone(),
      left: borderNone(),
      right: borderNone(),
    };
    const cells: TableCell[] = [
      new TableCell({
        width: { size: col0CellTwip, type: WidthType.DXA },
        borders: {
          ...noBorders,
          ...(separateRule ? { right: borderThin('94A3B8') } : {}),
        },
        margins: { top: 0, bottom: 0, left: 0, right: spacerHalf },
        children: col0Items,
      }),
      new TableCell({
        width: { size: col1CellTwip, type: WidthType.DXA },
        borders: noBorders,
        margins: { top: 0, bottom: 0, left: spacerHalf, right: 0 },
        children: col1Items,
      }),
    ];
    const layoutTable = new Table({
      width: { size: contentWidthTwip, type: WidthType.DXA },
      columnWidths: [col0CellTwip, col1CellTwip],
      borders: {
        top: borderNone(),
        bottom: borderNone(),
        left: borderNone(),
        right: borderNone(),
        insideHorizontal: borderNone(),
        insideVertical: borderNone(),
      },
      rows: [new TableRow({ children: cells })],
    });
    bodyChildren = [layoutTable];
  } else {
    questionChildren = bodyChildren;
    paper.questions.forEach(addQuestionToDoc);
  }

  // Optional Answer Key section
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
      if (q.kind === 'section' || q.kind === 'passage') continue;
      idx += 1;
      if (q.kind === 'mcq') {
        const hasAns =
          typeof q.answerIndex === 'number' &&
          q.answerIndex >= 0 &&
          q.answerIndex < (q.options?.length ?? 0);
        const ansIdx = hasAns ? q.answerIndex! : -1;
        const optText = hasAns ? (q.options?.[ansIdx] ?? '') : '—';
        answerKeyChildren.push(
          new Paragraph({
            bidirectional: isRtl,
            spacing: { after: 40 },
            children: [
              new TextRun({
                text: `${formatQuestionNumber(idx - 1, paper.settings.numberingStyle, useLocal)} ${
                  hasAns ? `${formatOptionLabel(ansIdx, lang)} ` : ''
                }`,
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
    width: mmToTwip(rawSize.width),
    height: mmToTwip(rawSize.height),
    orientation: isLandscape ? PageOrientation.LANDSCAPE : PageOrientation.PORTRAIT,
  };
  const margins = {
    top: marginTwip,
    right: marginTwip,
    bottom: marginTwip,
    left: marginTwip,
  };
  const colSpec = isTwoCol
    ? hasCustomWeights
      ? {
          count: 2,
          equalWidth: false,
          children: [
            new Column({ width: col0WidthTwip, space: colGapTwip }),
            new Column({ width: col1WidthTwip, space: 0 }),
          ],
          separate: separateRule,
        }
      : { count: 2, space: colGapTwip, separate: separateRule }
    : undefined;

  const docFooter = new Footer({
    children: [
      new Paragraph({
        alignment: AlignmentType.RIGHT,
        children: [
          new TextRun({
            text: 'Prepared by thy teacher',
            italics: true,
            size: 16,
            color: '64748B',
            font: wordFonts.enFont,
          }),
        ],
      }),
    ],
  });

  const doc = new Document({
    sections: twoUp
      ? [
          {
            properties: {
              page: { size: pageSize, margin: { ...margins, footer: mmToTwip(3) } },
            },
            footers: { default: docFooter },
            children: [...bodyChildren, ...answerKeyChildren],
          },
        ]
      : isIndependent2Col
      ? [
          {
            properties: {
              page: { size: pageSize, margin: { ...margins, footer: mmToTwip(4) } },
            },
            footers: { default: docFooter },
            children:
              paper.settings.columnScope === 'questions'
                ? [...headerChildren, ...bodyChildren, ...answerKeyChildren]
                : [...bodyChildren, ...answerKeyChildren],
          },
        ]
      : isTwoCol && paper.settings.columnScope === 'questions'
      ? [
          {
            properties: {
              page: { size: pageSize, margin: { ...margins, footer: mmToTwip(4) } },
            },
            footers: { default: docFooter },
            children: headerChildren,
          },
          {
            properties: {
              type: SectionType.CONTINUOUS,
              page: { size: pageSize, margin: { ...margins, footer: mmToTwip(4) } },
              column: colSpec,
            },
            children: bodyChildren,
          },
          ...(answerKeyChildren.length > 0
            ? [
                {
                  properties: {
                    page: { size: pageSize, margin: { ...margins, footer: mmToTwip(4) } },
                  },
                  footers: { default: docFooter },
                  children: answerKeyChildren,
                },
              ]
            : []),
        ]
      : [
          {
            properties: {
              page: { size: pageSize, margin: { ...margins, footer: mmToTwip(4) } },
              ...(colSpec ? { column: colSpec } : {}),
            },
            footers: { default: docFooter },
            children: [...headerChildren, ...bodyChildren, ...answerKeyChildren],
          },
        ],
  });

  const blob = await Packer.toBlob(doc);
  downloadBlob(blob, safeFilename(paper.title, 'docx'));
}
