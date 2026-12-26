import type { PaperLang } from '../types';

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
}

export interface ContractQuestion {
  id: string;
  type: ContractQuestionType;
  text: string;
  options?: string[];
  correctIndex?: number;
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
  if (topicRaw.length > 200) {
    return { ok: false, error: 'topic must be at most 200 characters.' };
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

  const system = [
    `You are an experienced school exam setter for ${req.class} ${req.subject} in ${langLabel}.`,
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
    '      "marks": 1, // positive integer <= 20',
    '      "explanation": "optional short string"',
    '    }',
    '  ]',
    '}',
    'Strict validation rules:',
    '- mcq: exactly 4 non-empty, unique options; correctIndex integer 0-3; stem >= 4 chars.',
    '- short: text only (no options property); length 10-300 chars.',
    '- fill: text must contain EXACTLY ONE "___" blank token (no options property).',
    '- cq: text length 40-800 chars; include sub-part markers like (ক)/(খ) or (a)/(b) as plain text inside "text", NOT nested JSON; no options property.',
    '- Every marks value must be a positive integer <= 20.',
    '- Use $LaTeX$ only for math expressions when relevant.',
  ].join('\n');

  const blocks: string[] = [];
  if (req.counts.mcq > 0) {
    blocks.push(
      `- Create exactly ${req.counts.mcq} "mcq" questions, each worth ${req.marksPerQuestion.mcq} mark(s).`
    );
  }
  if (req.counts.short > 0) {
    blocks.push(
      `- Create exactly ${req.counts.short} "short" questions, each worth ${req.marksPerQuestion.short} mark(s).`
    );
  }
  if (req.counts.fill > 0) {
    blocks.push(
      `- Create exactly ${req.counts.fill} "fill" questions (each with exactly one "___" blank), each worth ${req.marksPerQuestion.fill} mark(s).`
    );
  }
  if (req.counts.cq > 0) {
    blocks.push(
      `- Create exactly ${req.counts.cq} "cq" creative/structured questions (40-800 chars with plain-text sub-parts), each worth ${req.marksPerQuestion.cq} mark(s).`
    );
  }

  const sanitizedTopic = req.topic
    ? req.topic.replace(/[\r\n\[\]]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 200)
    : '';

  const user = [
    `Subject: ${req.subject}`,
    `Class: ${req.class}`,
    `Difficulty: ${req.difficulty}`,
    sanitizedTopic ? `[Topic: ${sanitizedTopic}]` : '[Topic: general syllabus]',
    '',
    'Required questions:',
    ...blocks,
    '',
    'Self-check before emitting: verify the total question count matches, every fill question has exactly one "___", every non-mcq omits "options", and every MCQ correctIndex (0-3) maps to the genuinely correct option.',
  ].join('\n');

  return { system, user };
}

export function extractJsonObjectFromText(raw: string): unknown {
  const trimmed = raw.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1].trim() : trimmed;
  const start = candidate.indexOf('{');
  const end = candidate.lastIndexOf('}');
  if (start !== -1 && end > start) {
    return JSON.parse(candidate.slice(start, end + 1));
  }
  return JSON.parse(candidate);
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
  if (Math.abs(rawQuestions.length - expectedTotal) > 1) {
    errors.push(`Expected about ${expectedTotal} questions (±1), received ${rawQuestions.length}.`);
  }

  const normalized: ContractQuestion[] = [];
  rawQuestions.forEach((entry, idx) => {
    const label = `q_${idx + 1}`;
    if (!entry || typeof entry !== 'object') {
      errors.push(`${label}: item must be an object.`);
      return;
    }
    const q = entry as Record<string, unknown>;
    const type = typeof q.type === 'string' ? q.type.trim().toLowerCase() : '';
    if (!(CONTRACT_TYPES as string[]).includes(type)) {
      errors.push(`${label}: invalid type "${type}". Allowed: mcq, short, fill, cq.`);
      return;
    }
    const qType = type as ContractQuestionType;
    const text = typeof q.text === 'string' ? q.text.trim() : '';
    if (!text) {
      errors.push(`${label} (${qType}): text must be non-empty.`);
      return;
    }

    const marksNum = Number(q.marks);
    if (!Number.isInteger(marksNum) || marksNum < 1 || marksNum > 20) {
      errors.push(`${label} (${qType}): marks must be a positive integer <= 20.`);
    }

    const hasOptionsProp = q.options !== undefined && q.options !== null;

    if (qType === 'mcq') {
      if (text.length < 4) {
        errors.push(`${label} (mcq): stem must be at least 4 characters.`);
      }
      if (!Array.isArray(q.options) || q.options.length !== 4) {
        errors.push(`${label} (mcq): must have exactly 4 options.`);
      } else {
        const opts = q.options.map((o) => (typeof o === 'string' ? o.trim() : ''));
        if (opts.some((o) => o.length === 0)) {
          errors.push(`${label} (mcq): all 4 options must be non-empty strings.`);
        }
        const unique = new Set(opts.map((o) => o.toLowerCase()));
        if (unique.size !== 4) {
          errors.push(`${label} (mcq): options must not contain duplicates.`);
        }
        const cIdx = Number(q.correctIndex);
        if (!Number.isInteger(cIdx) || cIdx < 0 || cIdx > 3) {
          errors.push(`${label} (mcq): correctIndex must be an integer 0-3.`);
        }
        normalized.push({
          id: typeof q.id === 'string' && q.id.trim() ? q.id.trim().slice(0, 32) : label,
          type: 'mcq',
          text,
          options: opts,
          correctIndex: Number.isInteger(cIdx) && cIdx >= 0 && cIdx <= 3 ? cIdx : 0,
          marks: Number.isInteger(marksNum) && marksNum >= 1 && marksNum <= 20 ? marksNum : req.marksPerQuestion.mcq,
          explanation: typeof q.explanation === 'string' && q.explanation.trim() ? q.explanation.trim().slice(0, 300) : undefined,
        });
        return;
      }
    }

    if (qType === 'short') {
      if (hasOptionsProp) {
        errors.push(`${label} (short): must not include options.`);
      }
      if (text.length < 10 || text.length > 300) {
        errors.push(`${label} (short): text length must be 10-300 chars (got ${text.length}).`);
      }
      normalized.push({
        id: typeof q.id === 'string' && q.id.trim() ? q.id.trim().slice(0, 32) : label,
        type: 'short',
        text,
        marks: Number.isInteger(marksNum) && marksNum >= 1 && marksNum <= 20 ? marksNum : req.marksPerQuestion.short,
        explanation: typeof q.explanation === 'string' && q.explanation.trim() ? q.explanation.trim().slice(0, 300) : undefined,
      });
      return;
    }

    if (qType === 'fill') {
      if (hasOptionsProp) {
        errors.push(`${label} (fill): must not include options.`);
      }
      const blanks = text.match(/___/g) ?? [];
      if (blanks.length !== 1) {
        errors.push(`${label} (fill): text must contain exactly one "___" blank (found ${blanks.length}).`);
      }
      normalized.push({
        id: typeof q.id === 'string' && q.id.trim() ? q.id.trim().slice(0, 32) : label,
        type: 'fill',
        text,
        marks: Number.isInteger(marksNum) && marksNum >= 1 && marksNum <= 20 ? marksNum : req.marksPerQuestion.fill,
        explanation: typeof q.explanation === 'string' && q.explanation.trim() ? q.explanation.trim().slice(0, 300) : undefined,
      });
      return;
    }

    if (qType === 'cq') {
      if (hasOptionsProp) {
        errors.push(`${label} (cq): must not include options.`);
      }
      if (text.length < 40 || text.length > 800) {
        errors.push(`${label} (cq): text length must be 40-800 chars (got ${text.length}).`);
      }
      normalized.push({
        id: typeof q.id === 'string' && q.id.trim() ? q.id.trim().slice(0, 32) : label,
        type: 'cq',
        text,
        marks: Number.isInteger(marksNum) && marksNum >= 1 && marksNum <= 20 ? marksNum : req.marksPerQuestion.cq,
        explanation: typeof q.explanation === 'string' && q.explanation.trim() ? q.explanation.trim().slice(0, 300) : undefined,
      });
    }
  });

  if (errors.length > 0 || normalized.length === 0) {
    return { ok: false, errors: errors.length > 0 ? errors : ['No valid questions emitted.'] };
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
