import type { ExamStyle, PaperLang, PaperPurpose } from '../types';

export type ContractQuestionType = 'mcq' | 'short' | 'fill' | 'cq';
export type DifficultyLevel = 'easy' | 'standard' | 'challenging';

export interface GeneratePaperRequest {
  subject: string;
  class: string;
  topic?: string;
  language: PaperLang;
  questionTypes: ContractQuestionType[];
  difficulty: DifficultyLevel;
  counts: Record<ContractQuestionType, number>;
  marksPerQuestion: Record<ContractQuestionType, number>;
  paperPurpose?: PaperPurpose;
  examStyle?: ExamStyle;
  presetDirective?: string;
}

export interface ContractQuestion {
  id: string;
  type: ContractQuestionType;
  text: string;
  options?: string[];
  correctIndex?: number;
  wordBank?: string[];
  marks: number;
  explanation?: string;
}

export interface GeneratePaperResponse {
  paper: {
    language: PaperLang;
    questions: ContractQuestion[];
  };
  meta: {
    model: string;
    repaired: boolean;
    latencyMs: number;
  };
}

export interface VisionResponse {
  text: string;
  blurry: boolean;
  meta: {
    model: string;
    latencyMs: number;
  };
}

export const CONTRACT_TYPES: ContractQuestionType[] = ['mcq', 'short', 'fill', 'cq'];
export const CONTRACT_DIFFICULTIES: DifficultyLevel[] = ['easy', 'standard', 'challenging'];
export const CONTRACT_LANGS: PaperLang[] = ['bn', 'en', 'ar'];
export const CONTRACT_PURPOSES: PaperPurpose[] = ['question-paper', 'write-on-sheet'];
export const CONTRACT_EXAM_STYLES: ExamStyle[] = [
  'institution',
  'nctb-board',
  'madrasa',
  'coaching-mcq',
  'coaching-cq',
  'kindergarten',
];

function isMathSubject(subject: string): boolean {
  return /(গণিত|math|geometry|algebra|জ্যামিতি|বীজগণিত|الرياضيات|حساب)/i.test(subject);
}

function isIslamicOrArabicSubject(subject: string): boolean {
  return /(ইসলাম|কুরআন|হাদিস|আকাইদ|ফিকহ|তাজবীদ|আরবি|arabic|quran|hadith|fiqh|islam|القرآن|الحديث|الفقه|العربية)/i.test(
    subject
  );
}

export const ALLOWED_OCR_MIMES = new Set(['image/jpeg', 'image/png', 'image/webp']);
export const MAX_OCR_BYTES = 5 * 1024 * 1024;
export const MAX_OCR_EDGE_PX = 2000;

export function validateGenerateRequest(
  raw: unknown
): { ok: true; value: GeneratePaperRequest } | { ok: false; error: string } {
  if (!raw || typeof raw !== 'object') {
    return { ok: false, error: 'Request body must be a JSON object.' };
  }
  const obj = raw as Record<string, unknown>;

  const subject = typeof obj.subject === 'string' ? obj.subject.trim() : '';
  if (!subject || subject.length > 64) {
    return { ok: false, error: 'subject is required and must be 1–64 characters.' };
  }

  const className = typeof obj.class === 'string' ? obj.class.trim() : '';
  if (!className || className.length > 32) {
    return { ok: false, error: 'class is required and must be 1–32 characters.' };
  }

  const topicRaw = typeof obj.topic === 'string' ? obj.topic.replace(/[\r\n]+/g, ' ').trim() : '';
  if (topicRaw.length > 4000) {
    return { ok: false, error: 'topic must be at most 4000 characters.' };
  }

  const language = obj.language as PaperLang;
  if (!CONTRACT_LANGS.includes(language)) {
    return { ok: false, error: 'language must be one of bn, en, or ar.' };
  }

  const difficulty = obj.difficulty as DifficultyLevel;
  if (!CONTRACT_DIFFICULTIES.includes(difficulty)) {
    return { ok: false, error: 'difficulty must be easy, standard, or challenging.' };
  }

  if (!Array.isArray(obj.questionTypes) || obj.questionTypes.length === 0) {
    return { ok: false, error: 'Select at least one question type.' };
  }
  const seenTypes = new Set<ContractQuestionType>();
  for (const t of obj.questionTypes) {
    if (typeof t === 'string' && (CONTRACT_TYPES as string[]).includes(t)) {
      seenTypes.add(t as ContractQuestionType);
    }
  }
  if (seenTypes.size === 0) {
    return { ok: false, error: 'questionTypes must include mcq, short, fill, or cq.' };
  }

  const rawCounts = (obj.counts && typeof obj.counts === 'object' ? obj.counts : {}) as Record<
    string,
    unknown
  >;
  const rawMarks = (
    obj.marksPerQuestion && typeof obj.marksPerQuestion === 'object' ? obj.marksPerQuestion : {}
  ) as Record<string, unknown>;

  const counts: Record<ContractQuestionType, number> = { mcq: 0, short: 0, fill: 0, cq: 0 };
  const marksPerQuestion: Record<ContractQuestionType, number> = {
    mcq: 1,
    short: 2,
    fill: 1,
    cq: 10,
  };

  let sumCounts = 0;
  for (const t of CONTRACT_TYPES) {
    const c = Number(rawCounts[t] ?? 0);
    const clampedCount = seenTypes.has(t) && Number.isFinite(c) ? Math.max(0, Math.min(25, Math.round(c))) : 0;
    counts[t] = clampedCount;
    sumCounts += clampedCount;

    const m = Number(rawMarks[t] ?? marksPerQuestion[t]);
    marksPerQuestion[t] =
      Number.isFinite(m) && m >= 1 ? Math.max(1, Math.min(20, Math.round(m))) : marksPerQuestion[t];
  }

  if (sumCounts < 1 || sumCounts > 30) {
    return { ok: false, error: 'Total question count must be between 1 and 30.' };
  }

  const paperPurpose: PaperPurpose =
    typeof obj.paperPurpose === 'string' && (CONTRACT_PURPOSES as string[]).includes(obj.paperPurpose)
      ? (obj.paperPurpose as PaperPurpose)
      : 'question-paper';

  const examStyle: ExamStyle =
    typeof obj.examStyle === 'string' && (CONTRACT_EXAM_STYLES as string[]).includes(obj.examStyle)
      ? (obj.examStyle as ExamStyle)
      : paperPurpose === 'write-on-sheet'
      ? 'kindergarten'
      : 'institution';

  const presetDirectiveRaw =
    typeof obj.presetDirective === 'string'
      ? obj.presetDirective.replace(/[\r\n]+/g, ' ').trim().slice(0, 1500)
      : '';

  return {
    ok: true,
    value: {
      subject,
      class: className,
      topic: topicRaw || undefined,
      language,
      questionTypes: Array.from(seenTypes),
      difficulty,
      counts,
      marksPerQuestion,
      paperPurpose,
      examStyle,
      ...(presetDirectiveRaw ? { presetDirective: presetDirectiveRaw } : {}),
    },
  };
}

export function buildGeneratePrompts(req: GeneratePaperRequest): {
  system: string;
  user: string;
} {
  const langLabel =
    req.language === 'bn'
      ? 'Bangla (বাংলা)'
      : req.language === 'ar'
      ? 'Arabic (العربية)'
      : 'English';
  const paperPurpose: PaperPurpose = req.paperPurpose ?? 'question-paper';
  const examStyle: ExamStyle =
    req.examStyle ?? (paperPurpose === 'write-on-sheet' ? 'kindergarten' : 'institution');
  const mathSubject = isMathSubject(req.subject);
  const madrasaSubject = examStyle === 'madrasa' || isIslamicOrArabicSubject(req.subject);

  const bdStyleNotes: string[] = [];
  if (paperPurpose === 'write-on-sheet' || examStyle === 'kindergarten') {
    bdStyleNotes.push(
      'Kindergarten / Write-on Worksheet mode: Students write directly on the printed paper. Keep wording very short, concrete, warm, and age-appropriate for young children.'
    );
  } else {
    bdStyleNotes.push(
      'Question Paper mode (Bangladesh standard): Students write answers on a separate answer script (খাতা) or OMR sheet — NOT on this printed paper. Do NOT add instructions telling students to write in boxes or blank lines on this sheet.'
    );
  }

  if (examStyle === 'nctb-board') {
    bdStyleNotes.push(
      'Follow authentic Bangladesh NCTB Board exam conventions (SSC/HSC/JSC/Class 3–10).'
    );
  } else if (examStyle === 'madrasa') {
    bdStyleNotes.push(
      'Follow Bangladesh Madrasa Education Board (Ebtedayee / Dakhil / Alim) conventions.'
    );
  } else if (examStyle === 'coaching-mcq') {
    bdStyleNotes.push(
      'Follow Bangladesh Coaching Centre MCQ Model Test standards (concise, crisp, exam-sharp, OMR-ready stems mixing recall, application, and tricky distractors).'
    );
  } else if (examStyle === 'coaching-cq') {
    bdStyleNotes.push(
      'Follow Bangladesh Coaching Centre CQ (সৃজনশীল) Practice Sheet standards with realistic, original uddipok stems.'
    );
  } else if (examStyle === 'institution') {
    bdStyleNotes.push(
      'Follow Bangladeshi school and madrasa internal terminal exam conventions.'
    );
  }

  if (madrasaSubject) {
    bdStyleNotes.push(
      'For Islamic / Arabic topics, maintain respectful, accurate terminology (and clear harakat on Arabic grammar/vocabulary where helpful).'
    );
  }

  if (req.presetDirective) {
    bdStyleNotes.push(`Selected Exam Format Preset Rules: ${req.presetDirective}`);
  }

  const system = [
    `You are an experienced Bangladeshi exam setter for ${req.class} ${req.subject} in ${langLabel}.`,
    ...bdStyleNotes,
    'Return JSON only, no prose, no markdown fences.',
    'Follow this exact JSON schema:',
    '{',
    `  "language": "${req.language}",`,
    '  "questions": [',
    '    {',
    '      "id": "q_1",',
    '      "type": "mcq | short | fill | cq",',
    '      "text": "string",',
    '      "options": ["opt1", "opt2", "opt3", "opt4"], // ONLY for mcq',
    '      "correctIndex": 0, // integer 0-3, ONLY for mcq',
    '      "wordBank": ["word1", "word2"], // OPTIONAL for fill/cloze when a word box or preposition box is used',
    '      "marks": 1, // positive integer <= 20',
    '      "explanation": "optional short string"',
    '    }',
    '  ]',
    '}',
    'Strict validation rules:',
    '- mcq: exactly 4 non-empty, unique options; correctIndex integer 0-3; stem >= 4 chars.',
    '- short: text only (no options property); length 10-300 chars.',
    '- fill: text must contain EXACTLY ONE "___" blank token (no options property). If the prompt mentions a word box / clues box / preposition box, ALWAYS populate "wordBank" with the short words/counts (e.g. ["2 × in", "of × 3", "on", "from"]).',
    '- cq: text length 40-800 chars; include sub-part markers like (ক)/(খ)/(গ)/(ঘ) or (a)/(b)/(c)/(d) as plain text inside "text", NOT nested JSON; no options property.',
    '- NEVER repeat duplicate instructions in the same question (e.g. do NOT write both "Fill in each blank with a suitable word from the box" AND "Choose the correct word from the box").',
    '- NEVER repeat label prefixes like "Class: Class 5" or "Subject: Subject English".',
    '- Every marks value must be a positive integer <= 20.',
    '- Use $LaTeX$ only for math expressions when relevant.',
  ].join('\n');

  const blocks: string[] = [];
  if (req.counts.mcq > 0) {
    const mcqFormatGuide =
      paperPurpose === 'write-on-sheet' || examStyle === 'kindergarten'
        ? 'Keep every MCQ direct and child-friendly.'
        : examStyle === 'coaching-mcq' || examStyle === 'nctb-board' || examStyle === 'madrasa'
        ? req.counts.mcq >= 3
          ? req.language === 'bn'
            ? 'Mix authentic Bangladeshi MCQ types: (1) direct recall, (2) short উদ্দীপক stem-based, and at least one (3) multi-statement (বহুপদী সমাপ্তিসূচক) question using i. ..., ii. ..., iii. ... নিচের কোনটি সঠিক? with options "i ও ii", "i ও iii", "ii ও iii", "i, ii ও iii".'
            : 'Mix direct recall, short stimulus-based, and at least one multi-statement (i, ii, iii) MCQ with combination options like "i and ii", "i and iii", "ii and iii", "i, ii and iii".'
          : 'Use crisp, board-standard Bangladeshi MCQ stems and plausible distractors.'
        : 'Use clear school/madrasa-standard MCQs with realistic distractors.';
    blocks.push(
      `- Create exactly ${req.counts.mcq} "mcq" questions, each worth ${req.marksPerQuestion.mcq} mark(s). ${mcqFormatGuide}`
    );
  }
  if (req.counts.short > 0) {
    const shortGuide =
      paperPurpose === 'write-on-sheet'
        ? 'Keep answers short enough to fit on 1–2 lines on the worksheet.'
        : 'Questions should be answered on a separate answer script (খাতা).';
    blocks.push(
      `- Create exactly ${req.counts.short} "short" questions, each worth ${req.marksPerQuestion.short} mark(s). ${shortGuide}`
    );
  }
  if (req.counts.fill > 0) {
    blocks.push(
      `- Create exactly ${req.counts.fill} "fill" questions (each with exactly one "___" blank), each worth ${req.marksPerQuestion.fill} mark(s).`
    );
  }
  if (req.counts.cq > 0) {
    const cqMarks = Math.max(2, Math.round(req.marksPerQuestion.cq || 10));
    const buildCqDistribution = (total: number, isMath: boolean): number[] => {
      if (total === 10) return isMath ? [2, 4, 4] : [1, 2, 3, 4];
      if (total >= 8) {
        const base = isMath ? [2, 4, 4] : [1, 2, 3, 4];
        const sum = base.reduce((a, b) => a + b, 0);
        let rem = total;
        return base.map((w, i) => {
          const m = i === base.length - 1 ? Math.max(1, rem) : Math.max(1, Math.round((total * w) / sum));
          rem -= m;
          return m;
        });
      }
      if (total >= 4) {
        const first = Math.max(1, Math.round(total * 0.4));
        return [first, Math.max(1, total - first)];
      }
      return [total];
    };
    const weights = buildCqDistribution(cqMarks, mathSubject);
    const bnLabels = ['ক', 'খ', 'গ', 'ঘ'];
    const enLabels = ['a', 'b', 'c', 'd'];
    const arLabels = ['أ', 'ب', 'ج', 'د'];
    const partLabels = req.language === 'bn' ? bnLabels : req.language === 'ar' ? arLabels : enLabels;
    const partsDesc = weights
      .map((m, idx) => `(${partLabels[idx] ?? idx + 1}) [${m}]`)
      .join(', ');
    const cqGuide =
      weights.length === 1
        ? `Start with a concise stimulus/scenario and ask a single structured question worth ${cqMarks} marks.`
        : req.language === 'bn'
        ? `Start with an original উদ্দীপক then exactly ${weights.length} plain-text parts summing to ${cqMarks} marks: ${partsDesc} (total ${cqMarks} marks).`
        : `Start with an original scenario/stimulus then exactly ${weights.length} plain-text parts summing to ${cqMarks} marks: ${partsDesc} (total ${cqMarks} marks).`;
    blocks.push(
      `- Create exactly ${req.counts.cq} "cq" creative/structured questions (40-800 chars with plain-text sub-parts), each worth EXACTLY ${cqMarks} mark(s). ${cqGuide}`
    );
  }

  const sanitizedTopic = req.topic
    ? req.topic.replace(/[\r\n]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 4000)
    : '';

  const user = [
    `Subject: ${req.subject}`,
    `Class: ${req.class}`,
    `Paper Type: ${paperPurpose === 'write-on-sheet' ? 'Write-on Worksheet (Kindergarten)' : 'Question Paper (separate answer script / OMR)'}`,
    `Exam Style: ${examStyle}`,
    `Difficulty: ${req.difficulty}`,
    sanitizedTopic ? `[Topic: ${sanitizedTopic}]` : '[Topic: general syllabus]',
    '',
    'Required questions:',
    ...blocks,
    '',
    'Self-check before emitting: verify the total question count matches, every fill question has exactly one "___", every non-mcq omits "options", every MCQ correctIndex (0-3) maps to the genuinely correct option, and multi-statement options match the truly correct combination.',
  ].join('\n');

  return { system, user };
}

function repairJsonText(raw: string): string {
  // Remove trailing commas before closing braces/brackets
  let text = raw.replace(/,\s*([}\]])/g, '$1');
  // Escape lone backslashes inside string literals (common with LaTeX like \frac, \times, \sqrt, \div, \angle)
  let out = '';
  let inString = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (!inString) {
      if (ch === '"') inString = true;
      out += ch;
      continue;
    }
    if (ch === '"') {
      inString = false;
      out += ch;
      continue;
    }
    if (ch === '\n') {
      out += '\\n';
      continue;
    }
    if (ch === '\r') {
      continue;
    }
    if (ch === '\t') {
      out += '\\t';
      continue;
    }
    if (ch === '\\') {
      const next = text[i + 1];
      if (next === undefined) {
        out += '\\\\';
        continue;
      }
      // Common LaTeX commands starting with valid JSON escape letters (e.g. \frac, \neq, \times, \to, \right, \begin)
      if (/[fbrtn]/.test(next) && /^[a-zA-Z]{2,}/.test(text.slice(i + 1, i + 12))) {
        const word = text.slice(i + 1, i + 14).match(/^[a-zA-Z]+/)?.[0] ?? '';
        const isLatex =
          /^(frac|forall|floor|begin|beta|binom|bar|boxed|times|theta|tan|text|tilde|triangle|top|to|tau|right|rho|rangle|real|rightarrow|Rightarrow|neq|ne|nu|nabla|notin|natural|nmid|not)$/.test(
            word
          );
        if (isLatex) {
          out += '\\\\';
          continue;
        }
      }
      if (next === '\\' || next === '"' || next === '/' || next === 'b' || next === 'f' || next === 'n' || next === 'r' || next === 't') {
        out += ch + next;
        i += 1;
        continue;
      }
      if (next === 'u' && /^[0-9a-fA-F]{4}$/.test(text.slice(i + 2, i + 6))) {
        out += text.slice(i, i + 6);
        i += 5;
        continue;
      }
      // Any other backslash (e.g. \sqrt, \div, \pi, \angle, \cdot, \pm, \leq, \geq, \neq) -> double-escape it
      out += '\\\\';
      continue;
    }
    out += ch;
  }
  return out;
}

function tryParseJsonCandidate(candidate: string): unknown {
  const cleaned = candidate.trim();
  try {
    return JSON.parse(cleaned);
  } catch {
    return JSON.parse(repairJsonText(cleaned));
  }
}

export function extractJsonObjectFromText(raw: string): unknown {
  // Strip <think>...</think> reasoning blocks some models emit
  const withoutThink = raw.replace(/<think>[\s\S]*?<\/think>/gi, '').trim();

  // Check fenced JSON blocks first (pick the last one if multiple exist)
  const fencedMatches = [...withoutThink.matchAll(/```(?:json)?\s*([\s\S]*?)```/gi)];
  for (let i = fencedMatches.length - 1; i >= 0; i--) {
    const body = fencedMatches[i][1].trim();
    const start = body.indexOf('{');
    const end = body.lastIndexOf('}');
    if (start !== -1 && end > start) {
      try {
        return tryParseJsonCandidate(body.slice(start, end + 1));
      } catch {
        // Keep trying
      }
    }
  }

  // Try the widest {...} span first
  const firstBrace = withoutThink.indexOf('{');
  const lastBrace = withoutThink.lastIndexOf('}');
  if (firstBrace !== -1 && lastBrace > firstBrace) {
    try {
      return tryParseJsonCandidate(withoutThink.slice(firstBrace, lastBrace + 1));
    } catch {
      // Fall through to scanning balanced braces
    }
  }

  // Scan for a balanced JSON object containing "questions" (handles prose with stray braces)
  let bestErr: unknown = null;
  for (let start = withoutThink.indexOf('{'); start !== -1; start = withoutThink.indexOf('{', start + 1)) {
    let depth = 0;
    let inStr = false;
    let escaped = false;
    for (let i = start; i < withoutThink.length; i++) {
      const ch = withoutThink[i];
      if (inStr) {
        if (escaped) {
          escaped = false;
        } else if (ch === '\\') {
          escaped = true;
        } else if (ch === '"') {
          inStr = false;
        }
        continue;
      }
      if (ch === '"') {
        inStr = true;
      } else if (ch === '{') {
        depth += 1;
      } else if (ch === '}') {
        depth -= 1;
        if (depth === 0) {
          const slice = withoutThink.slice(start, i + 1);
          if (slice.includes('"questions"')) {
            try {
              return tryParseJsonCandidate(slice);
            } catch (err) {
              bestErr = err;
            }
          }
          break;
        }
      }
    }
  }

  // Salvage complete question items from a slightly truncated JSON stream
  const qKeyIdx = withoutThink.indexOf('"questions"');
  if (qKeyIdx !== -1) {
    const arrStart = withoutThink.indexOf('[', qKeyIdx);
    if (arrStart !== -1) {
      const items: unknown[] = [];
      let i = arrStart + 1;
      while (i < withoutThink.length) {
        const objStart = withoutThink.indexOf('{', i);
        if (objStart === -1) break;
        let depth = 0;
        let inStr = false;
        let escaped = false;
        let objEnd = -1;
        for (let j = objStart; j < withoutThink.length; j++) {
          const ch = withoutThink[j];
          if (inStr) {
            if (escaped) escaped = false;
            else if (ch === '\\') escaped = true;
            else if (ch === '"') inStr = false;
            continue;
          }
          if (ch === '"') inStr = true;
          else if (ch === '{') depth += 1;
          else if (ch === '}') {
            depth -= 1;
            if (depth === 0) {
              objEnd = j;
              break;
            }
          }
        }
        if (objEnd === -1) break;
        try {
          items.push(tryParseJsonCandidate(withoutThink.slice(objStart, objEnd + 1)));
        } catch {
          // skip corrupt trailing element
        }
        i = objEnd + 1;
      }
      if (items.length > 0) {
        return { questions: items };
      }
    }
  }

  if (bestErr) throw bestErr;
  return tryParseJsonCandidate(withoutThink);
}

export function mentionsWordBox(text: string): boolean {
  return /(?:from the box|in the box|word\s*box|clues?\s*box|preposition.*box|বক্স\s*থেকে|ঘর\s*থেকে|শব্দগুচ্ছ\s*থেকে|من\s*الصندوق|من\s*الجدول)/i.test(
    text
  );
}

/** Remove redundant repeated instruction sentences such as "Fill in each blank with a suitable word from the box. Choose the correct word from the box and fill in the blanks." */
export function deduplicateInstructions(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return trimmed;
  // Fast path: duplicate fill-in-from-box phrasing emitted back-to-back
  const cleaned = trimmed
    .replace(
      /(fill\s+in\s+(?:each|the)\s+(?:blank|blanks|gap|gaps)\s+with\s+(?:a\s+)?(?:suitable|correct|appropriate)\s+words?\s+from\s+the\s+box\.?)\s+(?:choose|select|pick)\s+the\s+(?:correct|suitable|right)\s+words?\s+from\s+the\s+box(?:\s+and\s+fill\s+in\s+the\s+(?:blanks?|gaps?))?\.?/gi,
      '$1'
    )
    .replace(
      /(choose\s+the\s+(?:correct|suitable|right)\s+words?\s+from\s+the\s+box(?:\s+and\s+fill\s+in\s+the\s+(?:blanks?|gaps?))?\.?)\s+fill\s+in\s+(?:each|the)\s+(?:blank|blanks|gap|gaps)\s+with\s+(?:a\s+)?(?:suitable|correct|appropriate)\s+words?\s+from\s+the\s+box\.?/gi,
      '$1'
    );

  // Deduplicate exact repeated adjacent sentences separated by ., !, ?, । or newline
  const parts = cleaned.split(/(?<=[.!?।])\s+/);
  if (parts.length <= 1) return cleaned;
  const out: string[] = [];
  let prevNorm = '';
  for (const part of parts) {
    const norm = part.toLowerCase().replace(/[^a-z0-9\u0980-\u09FF\u0600-\u06FF]+/g, ' ').trim();
    if (norm && norm === prevNorm) continue;
    out.push(part);
    prevNorm = norm;
  }
  return out.join(' ').trim();
}

export function isPlaceholderMcqOption(raw: string): boolean {
  const s = raw.trim();
  if (!s) return true;
  if (/^(?:option|opt|choice|alternative|answer|sample)\s*[a-d1-4]?$/i.test(s)) return true;
  if (/^(?:বিকল্প|অপশন|উত্তর)\s*[ক-ঘ1-4০-৪]?$/i.test(s)) return true;
  if (/^(?:خيار|بديل|إجابة|اجابة)\s*[أ-د1-4٠-٩]?$/i.test(s)) return true;
  if (/^(?:\.{2,}|-{2,}|_+|\?+|n\/?a|tbd|todo|placeholder|lorem\s*ipsum)$/i.test(s)) return true;
  return false;
}

function hasScriptMismatch(text: string, expectedLang: PaperLang): boolean {
  // Reject unexpected cross-script leaks (e.g. Korean/Chinese/Japanese/Cyrillic
  // tokens observed from smaller free models inside Bangla/English/Arabic exams)
  if (/[\u1100-\u11FF\u3040-\u30FF\u3400-\u4DBF\u4E00-\u9FFF\uAC00-\uD7AF\u0400-\u04FF]/.test(text)) {
    return true;
  }
  // Reject corrupted in-word script splices (e.g. "একletterful^") while keeping
  // spaced English terms/acronyms and single-letter variables like "x-এর" valid.
  if (
    expectedLang === 'bn' &&
    /[\u0980-\u09FF][A-Za-z]{2,}|[A-Za-z]{2,}[\u0980-\u09FF]/.test(text)
  ) {
    return true;
  }
  if (
    expectedLang === 'ar' &&
    /[\u0600-\u06FF][A-Za-z]{2,}|[A-Za-z]{2,}[\u0600-\u06FF]/.test(text)
  ) {
    return true;
  }
  const bnCount = (text.match(/[\u0980-\u09FF]/g) ?? []).length;
  const arCount = (text.match(/[\u0600-\u06FF]/g) ?? []).length;
  const latinCount = (text.match(/[A-Za-z]/g) ?? []).length;
  const totalLetters = bnCount + arCount + latinCount;
  // Ignore very short or pure-math/number items
  if (totalLetters < 6) return false;

  if (expectedLang === 'en') {
    // Reject English requests dominated by Bangla or Arabic prose
    return (bnCount + arCount) / totalLetters > 0.35;
  }
  if (expectedLang === 'bn') {
    // Reject Bangla requests that contain no Bangla characters at all when prose is present
    return bnCount === 0 && (latinCount >= 12 || arCount >= 8);
  }
  // expectedLang === 'ar'
  return arCount === 0 && (latinCount >= 12 || bnCount >= 8);
}

export function validateGeneratedPaper(
  parsed: unknown,
  req: GeneratePaperRequest
):
  | { ok: true; paper: { language: PaperLang; questions: ContractQuestion[] } }
  | { ok: false; errors: string[] } {
  const errors: string[] = [];

  if (!parsed || typeof parsed !== 'object') {
    return { ok: false, errors: ['Output must be a JSON object.'] };
  }

  const obj = parsed as Record<string, unknown>;
  const rawQuestions = Array.isArray(obj.questions)
    ? obj.questions
    : obj.paper && typeof obj.paper === 'object' && Array.isArray((obj.paper as Record<string, unknown>).questions)
    ? ((obj.paper as Record<string, unknown>).questions as unknown[])
    : null;

  if (!rawQuestions) {
    return { ok: false, errors: ['Missing "questions" array.'] };
  }

  const expectedTotal = CONTRACT_TYPES.reduce((s, t) => s + req.counts[t], 0);
  if (rawQuestions.length !== expectedTotal) {
    errors.push(`Expected exactly ${expectedTotal} question(s), received ${rawQuestions.length}.`);
  }

  const actualCounts: Record<ContractQuestionType, number> = {
    mcq: 0,
    short: 0,
    fill: 0,
    cq: 0,
  };

  const normalized: ContractQuestion[] = [];
  rawQuestions.forEach((entry, idx) => {
    const label = `q_${idx + 1}`;
    if (!entry || typeof entry !== 'object') {
      errors.push(`${label}: item must be an object.`);
      return;
    }
    const q = entry as Record<string, unknown>;
    const rawType = typeof q.type === 'string' ? q.type : typeof q.kind === 'string' ? q.kind : '';
    const type = rawType.trim().toLowerCase();
    if (!(CONTRACT_TYPES as string[]).includes(type)) {
      errors.push(`${label}: invalid type "${type}". Allowed: mcq, short, fill, cq.`);
      return;
    }
    const qType = type as ContractQuestionType;
    if (req.counts[qType] <= 0) {
      errors.push(`${label}: unexpected question type "${qType}" (requested 0).`);
      return;
    }

    let text = typeof q.text === 'string' ? deduplicateInstructions(q.text.trim()) : '';

    // Flatten structured CQ parts into plain text if the model returned a parts array
    if (qType === 'cq' && Array.isArray(q.parts) && q.parts.length > 0) {
      const partLines = q.parts
        .map((p) => {
          if (!p || typeof p !== 'object') return '';
          const pr = p as Record<string, unknown>;
          const lbl = typeof pr.label === 'string' ? pr.label.trim() : '';
          const body = typeof pr.text === 'string' ? pr.text.trim() : '';
          const m = Number(pr.marks);
          const markTag = Number.isInteger(m) && m >= 1 && m <= 20 ? ` [${m}]` : '';
          return body ? `${lbl ? `(${lbl}) ` : ''}${body}${markTag}` : '';
        })
        .filter(Boolean);
      if (partLines.length > 0 && !partLines.every((pl) => text.includes(pl))) {
        text = [text, ...partLines].filter(Boolean).join('\n');
      }
    }

    if (!text) {
      errors.push(`${label} (${qType}): text must be non-empty.`);
      return;
    }

    if (hasScriptMismatch(text, req.language)) {
      errors.push(`${label} (${qType}): text language does not match requested language "${req.language}".`);
      return;
    }

    const expectedMarks = req.marksPerQuestion[qType];
    const hasMarksProp = q.marks !== undefined && q.marks !== null && q.marks !== '';
    const rawMarks = hasMarksProp ? Number(q.marks) : expectedMarks;
    if (
      !Number.isInteger(rawMarks) ||
      rawMarks < 1 ||
      rawMarks > 20 ||
      (expectedMarks > 0 && rawMarks !== expectedMarks)
    ) {
      errors.push(
        `${label} (${qType}): marks must equal ${expectedMarks} (got ${String(q.marks)}).`
      );
      return;
    }
    const marksVal = rawMarks;

    const hasOptionsProp = q.options !== undefined && q.options !== null;

    if (qType === 'mcq') {
      if (text.length < 4) {
        errors.push(`${label} (mcq): stem must be at least 4 characters.`);
        return;
      }
      if (!Array.isArray(q.options) || q.options.length !== 4) {
        errors.push(`${label} (mcq): must have exactly 4 options.`);
        return;
      }
      const opts = q.options.map((o) => (typeof o === 'string' ? o.trim() : String(o ?? '').trim()));
      if (opts.some((o) => o.length === 0)) {
        errors.push(`${label} (mcq): all 4 options must be non-empty strings.`);
        return;
      }
      if (opts.some((o) => isPlaceholderMcqOption(o))) {
        errors.push(`${label} (mcq): options must not contain placeholder labels like "Option A".`);
        return;
      }
      const unique = new Set(opts.map((o) => o.toLowerCase()));
      if (unique.size !== 4) {
        errors.push(`${label} (mcq): options must not contain duplicates.`);
        return;
      }
      const rawIdx = q.correctIndex ?? q.answerIndex;
      let cIdx = NaN;
      if (typeof rawIdx === 'number' && Number.isInteger(rawIdx)) {
        cIdx = rawIdx;
      } else if (typeof rawIdx === 'string' && /^[0-3]$/.test(rawIdx.trim())) {
        cIdx = Number(rawIdx.trim());
      }
      // Never guess or coerce a missing/invalid answer key: skip and send the paper back for repair
      if (!Number.isInteger(cIdx) || cIdx < 0 || cIdx > 3) {
        errors.push(`${label} (mcq): correctIndex must be an integer from 0 to 3.`);
        return;
      }
      actualCounts.mcq += 1;
      normalized.push({
        id: typeof q.id === 'string' && q.id.trim() ? q.id.trim().slice(0, 32) : label,
        type: 'mcq',
        text,
        options: opts,
        correctIndex: cIdx,
        marks: marksVal,
        explanation:
          typeof q.explanation === 'string' && q.explanation.trim()
            ? q.explanation.trim().slice(0, 300)
            : typeof q.answerText === 'string' && q.answerText.trim()
            ? q.answerText.trim().slice(0, 300)
            : undefined,
      });
      return;
    }

    if (qType === 'short') {
      if (hasOptionsProp && Array.isArray(q.options) && q.options.length > 0) {
        errors.push(`${label} (short): must not include options.`);
        return;
      }
      if (text.length < 6 || text.length > 500) {
        errors.push(`${label} (short): text length must be 6-500 chars (got ${text.length}).`);
        return;
      }
      actualCounts.short += 1;
      normalized.push({
        id: typeof q.id === 'string' && q.id.trim() ? q.id.trim().slice(0, 32) : label,
        type: 'short',
        text,
        marks: marksVal,
        explanation:
          typeof q.explanation === 'string' && q.explanation.trim()
            ? q.explanation.trim().slice(0, 300)
            : typeof q.answerText === 'string' && q.answerText.trim()
            ? q.answerText.trim().slice(0, 300)
            : undefined,
      });
      return;
    }

    if (qType === 'fill') {
      // Standardize existing blank markers only — NEVER fabricate or alter academic meaning
      text = text.replace(/_{2,}|\.{4,}/g, '___');
      const blanks = text.match(/___/g) ?? [];
      if (blanks.length !== 1) {
        errors.push(
          `${label} (fill): must contain exactly one "___" blank marker (found ${blanks.length}).`
        );
        return;
      }
      actualCounts.fill += 1;
      const wordBank = Array.isArray(q.wordBank)
        ? q.wordBank
            .map((w) => (typeof w === 'string' ? w.trim().slice(0, 60) : String(w ?? '').trim().slice(0, 60)))
            .filter(Boolean)
            .slice(0, 30)
        : undefined;
      normalized.push({
        id: typeof q.id === 'string' && q.id.trim() ? q.id.trim().slice(0, 32) : label,
        type: 'fill',
        text,
        ...(wordBank && wordBank.length > 0 ? { wordBank } : {}),
        marks: marksVal,
        explanation:
          typeof q.explanation === 'string' && q.explanation.trim()
            ? q.explanation.trim().slice(0, 300)
            : typeof q.answerText === 'string' && q.answerText.trim()
            ? q.answerText.trim().slice(0, 300)
            : undefined,
      });
      return;
    }

    if (qType === 'cq') {
      if (hasOptionsProp && Array.isArray(q.options) && q.options.length > 0) {
        errors.push(`${label} (cq): must not include options.`);
        return;
      }
      if (text.length < 15 || text.length > 2400) {
        errors.push(`${label} (cq): text length must be 15-2400 chars (got ${text.length}).`);
        return;
      }
      actualCounts.cq += 1;
      normalized.push({
        id: typeof q.id === 'string' && q.id.trim() ? q.id.trim().slice(0, 32) : label,
        type: 'cq',
        text,
        marks: marksVal,
        explanation:
          typeof q.explanation === 'string' && q.explanation.trim()
            ? q.explanation.trim().slice(0, 300)
            : typeof q.answerText === 'string' && q.answerText.trim()
            ? q.answerText.trim().slice(0, 300)
            : undefined,
      });
    }
  });

  // Enforce exact per-type counts so an MCQ request cannot silently return Short or fewer items
  for (const t of CONTRACT_TYPES) {
    if (actualCounts[t] !== req.counts[t]) {
      errors.push(`Expected ${req.counts[t]} "${t}" question(s), received ${actualCounts[t]}.`);
    }
  }

  if (errors.length > 0 || normalized.length !== expectedTotal) {
    return { ok: false, errors: errors.length > 0 ? errors : ['Output did not match requested question counts.'] };
  }

  return {
    ok: true,
    paper: {
      language: req.language,
      questions: normalized,
    },
  };
}

export function buildRepairPrompt(previousOutput: string, errors: string[]): string {
  return [
    'Your previous JSON output failed validation. Fix ONLY the issues listed below and return valid JSON matching the exact schema (no prose, no markdown fences).',
    '',
    'Validation errors:',
    ...errors.slice(0, 12).map((e) => `- ${e}`),
    '',
    'Your previous output:',
    previousOutput.slice(0, 6000),
  ].join('\n');
}

export function isBlurryOCRText(text: string): boolean {
  const nonSpace = text.replace(/\s+/g, '');
  if (nonSpace.length < 40) return true;
  const wordChars = nonSpace.match(/[\p{L}\p{N}]/gu)?.length ?? 0;
  return wordChars / nonSpace.length < 0.45;
}
