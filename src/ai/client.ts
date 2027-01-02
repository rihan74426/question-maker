import { AISettings, PaperLang, PaperPurpose, PaperQuestion, QuestionKind } from '../types';
import { createId, getCQPartLabels } from '../utils/numbering';
import {
  ContractQuestion,
  GeneratePaperRequest,
  GeneratePaperResponse,
  buildGeneratePrompts,
  buildRepairPrompt,
  deduplicateInstructions,
  extractJsonObjectFromText,
  isBlurryOCRText,
  mentionsWordBox,
  validateGeneratedPaper,
} from './contract';
import { getProviderInfo } from './providers';

export interface BuiltInAIStatus {
  builtInAiConfigured: boolean;
  builtInAiModel: string;
  builtInFallbackCount?: number;
  builtInVisionModel?: string;
}

export interface AIProgressEvent {
  stage: 'connecting' | 'trying' | 'fallback' | 'validating' | 'repairing';
  model?: string;
  attempt?: number;
  total?: number;
  detail?: string;
  elapsedMs?: number;
}

export interface AIRequestOptions {
  onProgress?: (evt: AIProgressEvent) => void;
  signal?: AbortSignal;
}

async function fetchAIWithProgress<T = Record<string, unknown>>(
  url: string,
  payload: unknown,
  opts?: AIRequestOptions
): Promise<{ ok: boolean; status: number; data: T }> {
  opts?.onProgress?.({ stage: 'connecting', elapsedMs: 0 });
  const res = await fetch(url, {
    method: 'POST',
    signal: opts?.signal,
    headers: {
      'Content-Type': 'application/json',
      Accept: opts?.onProgress ? 'application/x-ndjson, application/json' : 'application/json',
    },
    body: JSON.stringify(payload),
  });

  const ctype = (res.headers.get('content-type') || '').toLowerCase();
  if (ctype.includes('application/x-ndjson') && res.body) {
    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    let finalStatus = res.status;
    let finalData: unknown = {};

    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      let nlIdx = buffer.indexOf('\n');
      while (nlIdx !== -1) {
        const line = buffer.slice(0, nlIdx).trim();
        buffer = buffer.slice(nlIdx + 1);
        if (line) {
          try {
            const parsed = JSON.parse(line) as {
              type?: string;
              status?: number;
              body?: unknown;
              stage?: AIProgressEvent['stage'];
              model?: string;
              attempt?: number;
              total?: number;
              detail?: string;
              elapsedMs?: number;
            };
            if (parsed.type === 'status' && parsed.stage) {
              opts?.onProgress?.({
                stage: parsed.stage,
                model: parsed.model,
                attempt: parsed.attempt,
                total: parsed.total,
                detail: parsed.detail,
                elapsedMs: parsed.elapsedMs,
              });
            } else if (parsed.type === 'done') {
              finalStatus = typeof parsed.status === 'number' ? parsed.status : 200;
              finalData = parsed.body ?? {};
            }
          } catch {
            // ignore malformed stream line
          }
        }
        nlIdx = buffer.indexOf('\n');
      }
    }

    if (buffer.trim()) {
      try {
        const parsed = JSON.parse(buffer.trim()) as { type?: string; status?: number; body?: unknown };
        if (parsed.type === 'done') {
          finalStatus = typeof parsed.status === 'number' ? parsed.status : 200;
          finalData = parsed.body ?? {};
        }
      } catch {
        // ignore trailing partial chunk
      }
    }

    return { ok: finalStatus >= 200 && finalStatus < 300, status: finalStatus, data: finalData as T };
  }

  const data = (await res.json().catch(() => ({}))) as T;
  return { ok: res.ok, status: res.status, data };
}

export class FriendlyAIError extends Error {
  code: 'generation_failed' | 'provider_busy' | 'rate_limited' | 'daily_quota_reached' | 'ai_not_configured' | 'invalid_request' | 'other';
  retryable: boolean;

  constructor(
    code: FriendlyAIError['code'],
    message: string,
    retryable = true
  ) {
    super(message);
    this.name = 'FriendlyAIError';
    this.code = code;
    this.retryable = retryable;
  }
}

export async function fetchBuiltInAIStatus(): Promise<BuiltInAIStatus> {
  try {
    const res = await fetch('/api/health');
    if (!res.ok) return { builtInAiConfigured: false, builtInAiModel: 'openrouter/free' };
    const data = (await res.json()) as Partial<BuiltInAIStatus>;
    return {
      builtInAiConfigured: Boolean(data.builtInAiConfigured),
      builtInAiModel:
        typeof data.builtInAiModel === 'string' && data.builtInAiModel
          ? data.builtInAiModel
          : 'openrouter/free',
      builtInFallbackCount:
        typeof data.builtInFallbackCount === 'number' ? data.builtInFallbackCount : 0,
      builtInVisionModel:
        typeof data.builtInVisionModel === 'string' && data.builtInVisionModel
          ? data.builtInVisionModel
          : undefined,
    };
  } catch {
    return { builtInAiConfigured: false, builtInAiModel: 'openrouter/free' };
  }
}

function allocateCqWeights(total: number, partCount: number, isMath: boolean): number[] {
  if (partCount === 4) {
    const base = [1, 2, 3, 4];
    if (total === 10) return base;
    let rem = total;
    return base.map((w, idx) => {
      const m = idx === 3 ? Math.max(1, rem) : Math.max(1, Math.round((total * w) / 10));
      rem -= m;
      return m;
    });
  }
  if (partCount === 3) {
    const base = isMath ? [2, 4, 4] : [1, 2, 3];
    const sum = base.reduce((a, b) => a + b, 0);
    if (total === sum) return base;
    let rem = total;
    return base.map((w, idx) => {
      const m = idx === 2 ? Math.max(1, rem) : Math.max(1, Math.round((total * w) / sum));
      rem -= m;
      return m;
    });
  }
  if (partCount === 2) {
    const first = Math.max(1, Math.round(total * 0.4));
    return [first, Math.max(1, total - first)];
  }
  return [Math.max(1, total)];
}

function parseEmbeddedCqParts(
  rawText: string,
  totalMarks: number,
  lang: PaperLang,
  subject: string
): { stem: string; parts: Array<{ id: string; label: string; text: string; marks: number }> } | null {
  const markerRe = /\((ক|খ|গ|ঘ|a|b|c|d|أ|ب|ج|د)\)\s*/g;
  const matches = Array.from(rawText.matchAll(markerRe));
  if (matches.length < 2) return null;

  const isMath = /(গণিত|math|geometry|algebra|জ্যামিতি|বীজগণিত|الرياضيات|حساب)/i.test(subject);
  const firstIdx = matches[0].index ?? 0;
  const stem = rawText.slice(0, firstIdx).replace(/\s+$/, '').trim();
  const labels = getCQPartLabels(lang);

  const extracted = matches.map((m, idx) => {
    const start = (m.index ?? 0) + m[0].length;
    const end = idx + 1 < matches.length ? (matches[idx + 1].index ?? rawText.length) : rawText.length;
    let partText = rawText.slice(start, end).trim();
    let parsedMark: number | null = null;
    const markMatch = partText.match(/\s*[\[(]([0-9০-৯]{1,2})[\])]\s*$/);
    if (markMatch) {
      const ascii = markMatch[1].replace(/[০-৯]/g, (d) => String('০১২৩৪৫৬৭৮৯'.indexOf(d)));
      const n = Number(ascii);
      if (Number.isInteger(n) && n >= 1 && n <= 20) {
        parsedMark = n;
        partText = partText.slice(0, markMatch.index).trim();
      }
    }
    return {
      label: m[1] || labels[idx] || String(idx + 1),
      text: partText,
      parsedMark,
    };
  });

  const allHaveMarks = extracted.every((p) => p.parsedMark !== null);
  const fallbackWeights = allocateCqWeights(Math.max(extracted.length, totalMarks), extracted.length, isMath);

  return {
    stem,
    parts: extracted.map((p, idx) => ({
      id: createId('p'),
      label: p.label,
      text: p.text,
      marks: allHaveMarks ? (p.parsedMark as number) : (fallbackWeights[idx] ?? 1),
    })),
  };
}

export function contractQuestionToPaperQuestion(
  cq: ContractQuestion,
  lang: PaperLang,
  paperPurpose: PaperPurpose = 'question-paper',
  subject = ''
): PaperQuestion {
  const base: PaperQuestion = {
    id: createId('q'),
    kind: cq.type,
    text: cq.text,
    marks: cq.marks,
    source: 'ai',
    answerText: cq.explanation,
    ...(Array.isArray(cq.wordBank) && cq.wordBank.length > 0 ? { wordBank: [...cq.wordBank] } : {}),
  };

  if (cq.type === 'mcq') {
    return {
      ...base,
      options: cq.options ? [...cq.options] : ['', '', '', ''],
      answerIndex:
        typeof cq.correctIndex === 'number' &&
        Number.isInteger(cq.correctIndex) &&
        cq.correctIndex >= 0 &&
        cq.correctIndex < 4
          ? cq.correctIndex
          : undefined,
      mcqCols: 'auto',
    };
  }

  if (cq.type === 'short') {
    return {
      ...base,
      lines: paperPurpose === 'write-on-sheet' ? 2 : 0,
    };
  }

  if (cq.type === 'cq') {
    const requestedTotal = Math.max(1, Math.round(cq.marks));
    const parsedSubparts = parseEmbeddedCqParts(cq.text, requestedTotal, lang, subject);
    if (parsedSubparts) {
      const partSum = parsedSubparts.parts.reduce((sum, p) => sum + p.marks, 0);
      let finalParts = parsedSubparts.parts;
      if (partSum !== requestedTotal && finalParts.length > 0) {
        const isMath = /(গণিত|math|geometry|algebra|জ্যামিতি|বীজগণিত|الرياضيات|حساب)/i.test(subject);
        const rescaledWeights =
          requestedTotal >= finalParts.length
            ? allocateCqWeights(requestedTotal, finalParts.length, isMath)
            : finalParts.map((_, i) => (i === 0 ? requestedTotal : 0));
        finalParts = finalParts.map((p, idx) => ({
          ...p,
          marks: rescaledWeights[idx] ?? 0,
        }));
        const diff = requestedTotal - finalParts.reduce((s, p) => s + p.marks, 0);
        if (diff !== 0) {
          finalParts[finalParts.length - 1] = {
            ...finalParts[finalParts.length - 1],
            marks: Math.max(0, finalParts[finalParts.length - 1].marks + diff),
          };
        }
      }
      return {
        ...base,
        text: parsedSubparts.stem || cq.text,
        parts: finalParts,
        marks: requestedTotal,
      };
    }
    const labels = getCQPartLabels(lang);
    const total = Math.max(2, requestedTotal);
    const isMath = /(গণিত|math|geometry|algebra|জ্যামিতি|বীজগণিত|الرياضيات|حساب)/i.test(subject);
    const partCount = total >= 10 ? (isMath ? 3 : 4) : total >= 4 ? 2 : 1;
    const weights = allocateCqWeights(total, partCount, isMath);
    const parts = weights.map((m, idx) => ({
      id: createId('p'),
      label: labels[idx] ?? String(idx + 1),
      text: '',
      marks: m,
    }));
    return {
      ...base,
      parts,
      marks: parts.reduce((s, p) => s + p.marks, 0),
    };
  }

  return base;
}

function resolveEndpoint(settings: AISettings): string {
  const info = getProviderInfo(settings.provider);
  if (settings.provider === 'custom') {
    const raw = settings.customBaseUrl.trim();
    if (!raw) throw new Error('Enter a Custom Base URL in AI Settings.');
    let parsed: URL;
    try {
      parsed = new URL(raw);
    } catch {
      throw new Error('Custom Base URL must be a valid http(s) URL.');
    }
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      throw new Error('Custom Base URL must use http:// or https://.');
    }
    return raw.endsWith('/chat/completions')
      ? raw
      : `${raw.replace(/\/+$/, '')}/chat/completions`;
  }
  return info.endpoint;
}

export async function callAIChat(
  settings: AISettings,
  prompt: string,
  options: { imageDataUrl?: string; system?: string; temperature?: number } = {}
): Promise<string> {
  if (!settings.apiKey.trim()) {
    throw new Error('No API key configured. Open Settings to add your provider key.');
  }
  const info = getProviderInfo(settings.provider);
  const endpoint = resolveEndpoint(settings);
  const model = settings.model.trim() || info.defaultModel;
  if (!model) {
    throw new Error('Model name is empty. Set a valid model ID in Settings.');
  }

  if (info.style === 'anthropic') {
    const contentBlocks: unknown[] = [];
    if (options.imageDataUrl) {
      const m = options.imageDataUrl.match(/^data:(image\/(?:png|jpeg|webp|gif));base64,(.+)$/);
      if (m) {
        contentBlocks.push({
          type: 'image',
          source: { type: 'base64', media_type: m[1], data: m[2] },
        });
      }
    }
    contentBlocks.push({ type: 'text', text: prompt });

    const res = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': settings.apiKey.trim(),
        'anthropic-version': '2023-06-01',
        'anthropic-dangerous-direct-browser-access': 'true',
      },
      body: JSON.stringify({
        model,
        max_tokens: 4096,
        temperature: options.temperature ?? 0.4,
        system: options.system || 'You are a helpful school exam question paper assistant.',
        messages: [{ role: 'user', content: contentBlocks }],
      }),
    });

    if (!res.ok) {
      const txt = await res.text().catch(() => '');
      throw new Error(`Provider returned ${res.status}: ${txt.slice(0, 220)}`);
    }
    const data = await res.json();
    return data?.content?.[0]?.text ?? '';
  }

  const userContent: unknown = options.imageDataUrl
    ? [
        { type: 'text', text: prompt },
        { type: 'image_url', image_url: { url: options.imageDataUrl } },
      ]
    : prompt;

  const messages = [
    ...(options.system ? [{ role: 'system', content: options.system }] : []),
    { role: 'user', content: userContent },
  ];

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${settings.apiKey.trim()}`,
  };
  if (settings.provider === 'openrouter') {
    headers['HTTP-Referer'] = window.location.origin;
    headers['X-Title'] = 'Question Paper Maker';
  }

  const res = await fetch(endpoint, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      model,
      messages,
      temperature: options.temperature ?? 0.4,
    }),
  });

  if (!res.ok) {
    const txt = await res.text().catch(() => '');
    throw new Error(`Provider returned ${res.status}: ${txt.slice(0, 220)}`);
  }
  const data = await res.json();
  return data?.choices?.[0]?.message?.content ?? '';
}

export async function generatePaperViaContract(
  request: GeneratePaperRequest,
  aiSettings: AISettings,
  useCustomKey: boolean,
  opts?: AIRequestOptions
): Promise<{ questions: PaperQuestion[]; repaired: boolean; model: string }> {
  if (!useCustomKey) {
    const res = await fetchAIWithProgress<
      Partial<GeneratePaperResponse> & {
        error?: string;
        message?: string;
        retryable?: boolean;
      }
    >('/api/ai/generate', request, opts);
    const data = res.data;

    if (!res.ok) {
      const code =
        data.error === 'generation_failed' ||
        data.error === 'provider_busy' ||
        data.error === 'rate_limited' ||
        data.error === 'daily_quota_reached' ||
        data.error === 'ai_not_configured' ||
        data.error === 'invalid_request'
          ? data.error
          : 'other';
      throw new FriendlyAIError(
        code,
        data.message || data.error || 'Could not generate questions right now.',
        Boolean(data.retryable ?? true)
      );
    }

    if (!data.paper || !Array.isArray(data.paper.questions)) {
      throw new FriendlyAIError('generation_failed', 'Could not build a clean set of questions.', true);
    }

    return {
      questions: data.paper.questions.map((q) =>
        contractQuestionToPaperQuestion(
          q,
          request.language,
          request.paperPurpose ?? 'question-paper',
          request.subject
        )
      ),
      repaired: Boolean(data.meta?.repaired),
      model: data.meta?.model || 'openrouter/free',
    };
  }

  // Custom BYOK path enforces the exact same contract, validation rules, and single repair loop
  const { system, user } = buildGeneratePrompts(request);
  const first = await callAIChat(aiSettings, user, { system, temperature: 0.4 });
  let errors: string[] = [];
  try {
    const parsed = extractJsonObjectFromText(first);
    const checked = validateGeneratedPaper(parsed, request);
    if (checked.ok) {
      return {
        questions: checked.paper.questions.map((q) =>
          contractQuestionToPaperQuestion(
            q,
            request.language,
            request.paperPurpose ?? 'question-paper',
            request.subject
          )
        ),
        repaired: false,
        model: aiSettings.model || getProviderInfo(aiSettings.provider).defaultModel,
      };
    }
    errors = checked.errors;
  } catch (err) {
    errors = [err instanceof Error ? `Invalid JSON: ${err.message}` : 'Output was not valid JSON.'];
  }

  const repairPrompt = buildRepairPrompt(first, errors);
  const second = await callAIChat(aiSettings, repairPrompt, { system, temperature: 0.2 });
  try {
    const repairedParsed = extractJsonObjectFromText(second);
    const repairedCheck = validateGeneratedPaper(repairedParsed, request);
    if (repairedCheck.ok) {
      return {
        questions: repairedCheck.paper.questions.map((q) =>
          contractQuestionToPaperQuestion(
            q,
            request.language,
            request.paperPurpose ?? 'question-paper',
            request.subject
          )
        ),
        repaired: true,
        model: aiSettings.model || getProviderInfo(aiSettings.provider).defaultModel,
      };
    }
  } catch {
    // Fall through to friendly error
  }

  throw new FriendlyAIError('generation_failed', 'Could not build a clean set of questions.', true);
}

export async function extractTextViaVision(
  imageDataUrl: string,
  paperLang: PaperLang,
  aiSettings: AISettings,
  useCustomKey: boolean,
  opts?: AIRequestOptions
): Promise<{ text: string; blurry: boolean; model?: string }> {
  if (!useCustomKey) {
    const res = await fetchAIWithProgress<{
      text?: string;
      blurry?: boolean;
      meta?: { model?: string };
      error?: string;
      message?: string;
      retryable?: boolean;
    }>('/api/ai/vision', { imageDataUrl, language: paperLang }, opts);
    const data = res.data;
    if (!res.ok) {
      const code =
        data.error === 'provider_busy' ||
        data.error === 'rate_limited' ||
        data.error === 'daily_quota_reached' ||
        data.error === 'ai_not_configured' ||
        data.error === 'invalid_request'
          ? data.error
          : 'other';
      throw new FriendlyAIError(
        code,
        data.message || data.error || 'Could not read this photo right now.',
        Boolean(data.retryable ?? true)
      );
    }
    const text = typeof data.text === 'string' ? data.text.trim() : '';
    return {
      text,
      blurry: typeof data.blurry === 'boolean' ? data.blurry : isBlurryOCRText(text),
      model: data.meta?.model,
    };
  }

  const text = (await extractTextFromChapterPhoto(aiSettings, imageDataUrl, paperLang)).trim();
  return { text, blurry: isBlurryOCRText(text) };
}

export interface MultiPhotoGenerateOptions {
  language: PaperLang;
  mode: 'generate' | 'recreate' | 'adapt';
  questionCount: number;
  className?: string;
  subject?: string;
  presetDirective?: string;
  customPrompt?: string;
  paperPurpose?: PaperPurpose;
}

export async function generatePaperFromPhotos(
  images: string[],
  options: MultiPhotoGenerateOptions,
  opts?: AIRequestOptions
): Promise<GeneratedCheckResult & { model?: string }> {
  const res = await fetchAIWithProgress<{
    questionsRaw?: unknown;
    meta?: { model?: string };
    error?: string;
    message?: string;
    retryable?: boolean;
  }>(
    '/api/ai/vision-multi',
    {
      images,
      language: options.language,
      mode: options.mode,
      questionCount: options.questionCount,
      className: options.className,
      subject: options.subject,
      presetDirective: options.presetDirective,
      customPrompt: options.customPrompt,
      paperPurpose: options.paperPurpose ?? 'question-paper',
    },
    opts
  );

  const data = res.data;
  if (!res.ok) {
    const code =
      data.error === 'generation_failed' ||
      data.error === 'provider_busy' ||
      data.error === 'rate_limited' ||
      data.error === 'daily_quota_reached' ||
      data.error === 'ai_not_configured' ||
      data.error === 'invalid_request'
        ? data.error
        : 'other';
    throw new FriendlyAIError(
      code,
      data.message || data.error || 'Could not analyze the uploaded photos right now.',
      Boolean(data.retryable ?? true)
    );
  }

  const normalized = normalizeAIQuestions(
    data.questionsRaw,
    options.language,
    options.paperPurpose ?? 'question-paper'
  );
  return { ...normalized, model: data.meta?.model };
}

export async function testAIConnection(settings: AISettings): Promise<string> {
  const reply = await callAIChat(settings, 'Reply with the single word: OK');
  return reply.trim().slice(0, 40) || 'OK';
}

export interface GeneratedCheckResult {
  questions: PaperQuestion[];
  warnings: string[];
}

export interface AIReviewIssue {
  id: string;
  severity: 'warn' | 'info';
  message: string;
}

export function buildAIReviewIssues(
  questions: PaperQuestion[],
  existingWarnings: string[],
  targetMarks?: number
): AIReviewIssue[] {
  const issues: AIReviewIssue[] = [];
  const seenStems = new Map<string, number>();

  let totalMarks = 0;
  let itemNum = 0;
  const itemIssues: AIReviewIssue[] = [];
  let hasItemDup = false;
  for (const q of questions) {
    if (q.kind === 'section' || q.kind === 'passage') continue;
    itemNum += 1;
    totalMarks += Number(q.marks) || 0;

    const normStem = (q.text || '').toLowerCase().replace(/\s+/g, ' ').trim();
    if (normStem.length >= 12) {
      const prev = seenStems.get(normStem);
      if (prev !== undefined) {
        hasItemDup = true;
        itemIssues.push({
          id: `dup-${itemNum}`,
          severity: 'warn',
          message: `Question #${itemNum} looks like a duplicate of #${prev}.`,
        });
      } else {
        seenStems.set(normStem, itemNum);
      }
    }

    if (q.kind === 'mcq') {
      const filledOpts = (q.options ?? []).filter((o) => String(o ?? '').trim().length > 0);
      if (filledOpts.length < 4) {
        issues.push({
          id: `opt-${itemNum}`,
          severity: 'warn',
          message: `MCQ #${itemNum} has only ${filledOpts.length}/4 filled options.`,
        });
      }
    }

    if (
      (q.kind === 'fill' || q.kind === 'group') &&
      mentionsWordBox(q.text || '') &&
      (!q.wordBank || q.wordBank.length === 0) &&
      !q.wordList?.trim()
    ) {
      const alreadyFlagged = existingWarnings.some((w) => w.includes(`#${itemNum}`));
      if (!alreadyFlagged) {
        issues.push({
          id: `wb-${itemNum}`,
          severity: 'warn',
          message: `Question #${itemNum} mentions a word box without words — add box items before printing.`,
        });
      }
    }

    // Detect unbalanced $ math delimiters
    const textForMath = [q.text ?? '', ...(q.options ?? []), ...(q.parts?.map((p) => p.text) ?? [])].join(' ');
    const dollarCount = (textForMath.match(/(?<!\\)\$/g) ?? []).length;
    if (dollarCount % 2 !== 0) {
      issues.push({
        id: `math-${itemNum}`,
        severity: 'warn',
        message: `Question #${itemNum} has an unbalanced "$" math formula delimiter.`,
      });
    }

    // Detect uncertain OCR placeholders
    if (/\[\?{2,}\]|\(unclear\)|\(illegible\)|\?\?\?/i.test(textForMath)) {
      issues.push({
        id: `unclear-${itemNum}`,
        severity: 'info',
        message: `Question #${itemNum} may contain uncertain text from a photo — please double-check.`,
      });
    }
  }

  if (typeof targetMarks === 'number' && targetMarks > 0 && Math.abs(totalMarks - targetMarks) > 0) {
    issues.push({
      id: 'marks-total',
      severity: 'info',
      message: `Generated marks total ${totalMarks}, while paper Full Marks is ${targetMarks}.`,
    });
  }

  const filteredWarnings: AIReviewIssue[] = existingWarnings
    .filter((w) => !(hasItemDup && /^Duplicate question detected\b/i.test(w.trim())))
    .map((w, idx) => ({ id: `w-${idx}`, severity: 'warn', message: w }));

  return [...filteredWarnings, ...itemIssues, ...issues];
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

const VALID_SUB_STYLES = new Set([
  'bn-paren',
  'en-paren',
  'roman',
  'bn-num',
  'ar-num',
  'ar-alpha',
]);
const VALID_GRID_MODES = new Set(['empty', 'fill', 'label-eq', 'arrange']);
const VALID_DRAWING_SHAPES = new Set([
  'rectangle',
  'balloon',
  'flower',
  'kite',
  'mango',
  'triangle',
  'circle',
  'star',
  'house',
  'fish',
  'tree',
]);

export function normalizeAIQuestions(
  parsed: unknown,
  paperLang: PaperLang,
  paperPurpose: PaperPurpose = 'question-paper'
): GeneratedCheckResult {
  if (!parsed || typeof parsed !== 'object' || !Array.isArray((parsed as { questions?: unknown }).questions)) {
    throw new Error('JSON must contain a "questions" array.');
  }
  const rawList = (parsed as { questions: Record<string, unknown>[] }).questions;
  const warnings: string[] = [];
  const seenPrompts = new Set<string>();
  const cqLabels = getCQPartLabels(paperLang);

  const questions: PaperQuestion[] = rawList.map((item, idx) => {
    const kindRaw = String(item.kind || item.type || 'short').toLowerCase() as QuestionKind;
    const kind: QuestionKind = VALID_KINDS.has(kindRaw) ? kindRaw : 'short';
    const text = deduplicateInstructions(String(item.text ?? '').trim());

    if (kind !== 'section' && text) {
      const key = text.toLowerCase();
      if (seenPrompts.has(key)) {
        warnings.push(`Duplicate question detected near item #${idx + 1}.`);
      }
      seenPrompts.add(key);
    }

    const q: PaperQuestion = {
      id: createId(kind === 'section' ? 'sec' : 'q'),
      kind,
      text: text || (kind === 'passage' ? '' : `Question ${idx + 1}`),
      marks: kind === 'section' || kind === 'passage' ? 0 : Math.max(0, Number(item.marks) || 1),
      source: 'ai',
    };

    if (typeof item.subtitle === 'string') q.subtitle = item.subtitle;
    if (typeof item.choiceNote === 'string') q.choiceNote = item.choiceNote;
    if (typeof item.topic === 'string') q.topic = item.topic;
    if (typeof item.answerText === 'string') q.answerText = item.answerText;
    if (typeof item.explanation === 'string' && !q.answerText) q.answerText = item.explanation;
    if (Array.isArray(item.wordBank)) {
      const cleanedBank = item.wordBank
        .map((w) => String(w ?? '').trim().slice(0, 60))
        .filter(Boolean)
        .slice(0, 30);
      if (cleanedBank.length > 0) {
        q.wordBank = cleanedBank;
      }
    }

    if (kind === 'mcq') {
      if (typeof item.stem === 'string' && item.stem.trim()) q.stem = item.stem.trim();
      const rawStmts = Array.isArray(item.statements)
        ? item.statements.map((st) => String(st ?? '').trim()).filter(Boolean).slice(0, 6)
        : [];
      const rawOpts = Array.isArray(item.options)
        ? item.options.map((o) => String(o ?? '').trim()).slice(0, 6)
        : [];
      const isPlaceholderOpts =
        rawOpts.length === 4 &&
        rawOpts.every((o, i) =>
          o.toUpperCase() === ['A', 'B', 'C', 'D'][i] ||
          o === ['ক', 'খ', 'গ', 'ঘ'][i]
        );

      let opts: string[];
      if (isPlaceholderOpts && rawStmts.length === 4) {
        opts = rawStmts.map((s) => s.replace(/^(?:[ivxIVX]+|[a-dA-D]|[১-৪1-4]|[ক-ঘ])[).:\-]\s*/, '').trim());
      } else {
        opts = rawOpts;
        if (rawStmts.length > 0 && rawStmts.length <= 3) {
          q.statements = rawStmts;
          if (typeof item.statementPrompt === 'string' && item.statementPrompt.trim()) {
            q.statementPrompt = item.statementPrompt.trim();
          }
        }
      }

      if (opts.length !== 4) {
        warnings.push(`MCQ #${idx + 1} has ${opts.length} options (expected 4).`);
      }
      while (opts.length < 4) opts.push(`Option ${opts.length + 1}`);
      const rawAns = item.answerIndex ?? item.correctIndex;
      const ans = rawAns === undefined || rawAns === null || rawAns === '' ? NaN : Number(rawAns);
      if (!Number.isInteger(ans) || ans < 0 || ans >= opts.length) {
        warnings.push(`MCQ #${idx + 1} is missing a valid correct answer — please select it before printing.`);
        q.answerIndex = undefined;
      } else {
        q.answerIndex = ans;
      }
      q.options = opts;
      q.mcqCols = 'auto';
    }

    if (kind === 'cq') {
      const partsRaw = Array.isArray(item.parts) ? item.parts : [];
      if (partsRaw.length > 0) {
        q.parts = partsRaw.map((p, pIdx) => {
          const part = (p ?? {}) as Record<string, unknown>;
          return {
            id: createId('p'),
            label: String(part.label || cqLabels[pIdx] || String(pIdx + 1)),
            text: String(part.text || ''),
            marks: Math.max(1, Number(part.marks) || 2),
          };
        });
      } else {
        const parsedSubparts = parseEmbeddedCqParts(q.text, Math.max(2, Number(item.marks) || 10), paperLang, '');
        if (parsedSubparts) {
          q.text = parsedSubparts.stem || q.text;
          q.parts = parsedSubparts.parts;
        } else {
          q.parts = [
            { id: createId('p'), label: cqLabels[0], text: '', marks: 1 },
            { id: createId('p'), label: cqLabels[1], text: '', marks: 2 },
            { id: createId('p'), label: cqLabels[2], text: '', marks: 3 },
            { id: createId('p'), label: cqLabels[3], text: '', marks: 4 },
          ];
        }
      }
      q.marks = q.parts.reduce((s, p) => s + p.marks, 0);
    }

    if (kind === 'group') {
      const subStyleRaw = typeof item.subStyle === 'string' ? item.subStyle : '';
      q.subStyle = (VALID_SUB_STYLES.has(subStyleRaw)
        ? subStyleRaw
        : paperLang === 'bn'
        ? 'bn-paren'
        : paperLang === 'ar'
        ? 'ar-alpha'
        : 'en-paren') as PaperQuestion['subStyle'];
      const cols = Number(item.subCols);
      q.subCols = cols === 2 || cols === 3 ? cols : 1;
      if (typeof item.wordList === 'string' && item.wordList.trim()) {
        q.wordList = item.wordList.trim();
      }
      if (typeof item.wordListBoxed === 'boolean') {
        q.wordListBoxed = item.wordListBoxed;
      }
      if (Array.isArray(item.subItems)) {
        q.subItems = item.subItems.map((si) => {
          if (typeof si === 'string') return { id: createId('si'), text: si };
          const obj = (si ?? {}) as Record<string, unknown>;
          return {
            id: createId('si'),
            text: String(obj.text ?? ''),
            marks: obj.marks !== undefined ? Math.max(0, Number(obj.marks) || 0) : undefined,
          };
        });
      }
    }

    if (kind === 'passage') {
      q.passageTitle = typeof item.passageTitle === 'string' ? item.passageTitle : '';
      q.passageBody = typeof item.passageBody === 'string' ? item.passageBody : '';
      q.marks = 0;
    }

    if (kind === 'table') {
      q.tableHeaders = Array.isArray(item.tableHeaders)
        ? item.tableHeaders.map((h) => String(h ?? ''))
        : paperLang === 'bn'
        ? ['কলাম ক', 'কলাম খ']
        : paperLang === 'ar'
        ? ['العمود أ', 'العمود ب']
        : ['Column A', 'Column B'];
      q.tableRows = Array.isArray(item.tableRows)
        ? item.tableRows.map((row) =>
            Array.isArray(row) ? row.map((cell) => String(cell ?? '')) : [String(row ?? '')]
          )
        : [
            ['', ''],
            ['', ''],
          ];
      if (typeof item.tableCompact === 'boolean') q.tableCompact = item.tableCompact;
    }

    if (kind === 'grid') {
      const modeRaw = typeof item.gridMode === 'string' ? item.gridMode : 'empty';
      q.gridMode = (VALID_GRID_MODES.has(modeRaw) ? modeRaw : 'empty') as PaperQuestion['gridMode'];
      q.gridCols = Math.max(2, Math.min(12, Math.round(Number(item.gridCols) || 5)));
      q.gridRows = Math.max(1, Math.min(8, Math.round(Number(item.gridRows) || 1)));
      if (typeof item.gridArrangeText === 'string') q.gridArrangeText = item.gridArrangeText;
      q.gridCells = Array.isArray(item.gridCells)
        ? item.gridCells.map((c) => String(c ?? ''))
        : Array.from({ length: (q.gridCols ?? 5) * (q.gridRows ?? 1) }, () => '');
    }

    if (kind === 'drawing') {
      const rawDrawings = Array.isArray(item.drawings) ? item.drawings : [];
      q.drawings =
        rawDrawings.length > 0
          ? rawDrawings.map((d) => {
              const obj = (d ?? {}) as Record<string, unknown>;
              const shape = String(obj.shape ?? 'mango');
              return {
                id: createId('dr'),
                shape: (VALID_DRAWING_SHAPES.has(shape) ? shape : 'mango') as NonNullable<PaperQuestion['drawings']>[number]['shape'],
                caption: String(obj.caption ?? ''),
              };
            })
          : [{ id: createId('dr'), shape: 'mango', caption: '' }];
    }

    if (kind === 'writing') {
      q.boxCount = Math.max(1, Math.min(20, Math.round(Number(item.boxCount) || 6)));
      q.boxRows = Math.max(1, Math.min(8, Math.round(Number(item.boxRows) || 2)));
      if (typeof item.traceText === 'string') q.traceText = item.traceText;
    }

    if (kind === 'short') {
      q.lines =
        typeof item.lines === 'number'
          ? Math.max(0, Math.min(8, Math.round(item.lines)))
          : paperPurpose === 'write-on-sheet'
          ? 2
          : 0;
    }

    if (
      (kind === 'fill' || kind === 'group') &&
      mentionsWordBox(text) &&
      (!q.wordBank || q.wordBank.length === 0) &&
      !q.wordList?.trim()
    ) {
      warnings.push(
        `Question #${idx + 1} mentions a word box, but no word box list was provided — add words before printing.`
      );
    }

    return q;
  });

  if (questions.length === 0) {
    throw new Error('AI returned an empty questions list.');
  }

  return { questions, warnings };
}

export async function generateQuestionsJSON(
  settings: AISettings,
  userInstruction: string,
  paperLang: PaperLang,
  paperPurpose: PaperPurpose = 'question-paper',
  useCustomKey: boolean = Boolean(settings.apiKey.trim()),
  opts?: AIRequestOptions
): Promise<GeneratedCheckResult> {
  if (!useCustomKey) {
    const res = await fetchAIWithProgress<{
      questionsRaw?: unknown;
      error?: string;
      message?: string;
      retryable?: boolean;
    }>(
      '/api/ai/prompt',
      {
        instruction: userInstruction,
        language: paperLang,
        paperPurpose,
      },
      opts
    );

    const data = res.data;

    if (!res.ok) {
      const code =
        data.error === 'generation_failed' ||
        data.error === 'provider_busy' ||
        data.error === 'rate_limited' ||
        data.error === 'daily_quota_reached' ||
        data.error === 'ai_not_configured' ||
        data.error === 'invalid_request'
          ? data.error
          : 'other';
      throw new FriendlyAIError(
        code,
        data.message ||
          (code === 'rate_limited'
            ? 'Too many requests. Please wait a minute and try again.'
            : code === 'ai_not_configured'
            ? 'Built-in free helper is not configured yet. You can add your own API key in Settings.'
            : code === 'provider_busy'
            ? 'The free AI service is busy right now. Please try again in a few seconds.'
            : 'Could not format the AI response cleanly. Try a shorter request or tap Try Again.'),
        Boolean(data.retryable ?? true)
      );
    }

    return normalizeAIQuestions(data.questionsRaw, paperLang, paperPurpose);
  }

  const modeNote =
    paperPurpose === 'write-on-sheet'
      ? 'This is a Kindergarten / write-on worksheet where students write directly on the printed paper. Keep wording very simple and concise.'
      : 'This is a Bangladeshi Question Paper (students write answers on a separate answer script/খাতা or OMR sheet — NOT on this sheet). For MCQs, mix direct recall, উদ্দীপক stems, and multi-statement (i, ii, iii) questions when appropriate. For CQ, use উদ্দীপক + (ক 1, খ 2, গ 3, ঘ 4), for Math (ক 2, খ 4, গ 4), or for Quran/Arabic (ক 1, খ 4, গ 5).';

  const schemaInstruction = `Return ONLY valid JSON (no prose, no explanation) matching:
{
  "questions": [
    { "kind": "section", "text": "Section title", "subtitle": "optional", "marks": 0 },
    { "kind": "mcq", "text": "prompt (use $LaTeX$ for maths)", "statements": ["optional i)", "optional ii)", "optional iii)"], "statementPrompt": "optional", "marks": 1, "options": ["A","B","C","D"], "answerIndex": 0, "topic": "optional" },
    { "kind": "fill", "text": "Sentence with ___ blank", "wordBank": ["optional", "clue", "box"], "marks": 1, "answerText": "answer" },
    { "kind": "short", "text": "Short question", "marks": 2, "answerText": "sample answer" },
    { "kind": "cq", "text": "Stem / Uddipok", "marks": 10, "parts": [{"label":"ক","text":"...","marks":1},{"label":"খ","text":"...","marks":2},{"label":"গ","text":"...","marks":3},{"label":"ঘ","text":"...","marks":4}] },
    { "kind": "group", "text": "Group prompt", "choiceNote": "optional", "wordList": "optional", "wordListBoxed": false, "wordBank": ["optional", "boxed", "words"], "subCols": 1, "subItems": [{"text":"...","marks":1}], "marks": 5 },
    { "kind": "passage", "text": "Read the passage and answer:", "passageTitle": "", "passageBody": "...", "marks": 0 },
    { "kind": "table", "text": "Match Column A with Column B", "tableHeaders": ["Column A","Column B"], "tableRows": [["a","b"]], "marks": 5 },
    { "kind": "grid", "text": "Fill boxes", "gridMode": "fill", "gridCols": 5, "gridRows": 1, "gridCells": ["A","","C","","E"], "marks": 5 },
    { "kind": "drawing", "text": "Color the picture", "drawings": [{"shape":"mango","caption":"Mango"}], "marks": 5 },
    { "kind": "writing", "text": "Write in boxes", "boxCount": 6, "boxRows": 2, "marks": 5 }
  ]
}
Target language: ${paperLang === 'bn' ? 'Bangla (বাংলা)' : paperLang === 'ar' ? 'Arabic (العربية with proper harakat where helpful)' : 'English'}.
Context: ${modeNote}
Rules:
- Every MCQ must have exactly 4 options and a valid 0-based answerIndex.
- Use $...$ for math equations. Avoid duplicate questions.
- NEVER repeat duplicate instruction sentences inside one item.
- Whenever a fill/group mentions a Word Box, Clues Box, or Preposition Box, ALWAYS populate "wordBank" (string array, e.g. ["2 × in","of × 3","on","from"]).
- Keep Arabic harakat/tashkeel intact when Arabic words or verses are included.`;

  const fullPrompt = `${schemaInstruction}\n\nTeacher request:\n${userInstruction}`;

  let lastError = '';
  for (let attempt = 0; attempt < 2; attempt++) {
    const promptToSend =
      attempt === 0
        ? fullPrompt
        : `${fullPrompt}\n\nPrevious attempt failed JSON validation with error: ${lastError}. Fix it and return strictly valid JSON only.`;
    const raw = await callAIChat(settings, promptToSend, {
      system: 'You generate structured Bangladeshi school, madrasa, and coaching exam question papers strictly in JSON.',
    });
    try {
      const parsed = extractJsonObjectFromText(raw);
      return normalizeAIQuestions(parsed, paperLang, paperPurpose);
    } catch (err) {
      lastError = err instanceof Error ? err.message : 'Invalid JSON';
    }
  }

  throw new Error(`Could not parse valid questions JSON after retry: ${lastError}`);
}

export async function extractTextFromChapterPhoto(
  settings: AISettings,
  imageDataUrl: string,
  paperLang: PaperLang
): Promise<string> {
  const info = getProviderInfo(settings.provider);
  if (!info.supportsVision) {
    throw new Error(`${info.name} does not support vision/photo OCR. Switch to Gemini, OpenRouter, OpenAI, or Claude.`);
  }
  const prompt = `Carefully transcribe all readable text from this single textbook column photo in ${
    paperLang === 'bn' ? 'Bangla' : paperLang === 'ar' ? 'Arabic' : 'English'
  }. Keep headings, numbers, and any math equations (using $LaTeX$). Output plain text only.`;
  return callAIChat(settings, prompt, { imageDataUrl, temperature: 0.1 });
}
