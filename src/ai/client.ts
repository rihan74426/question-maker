import { AISettings, PaperLang, PaperQuestion, QuestionKind } from '../types';
import { createId, getCQPartLabels } from '../utils/numbering';
import { getProviderInfo } from './providers';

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
  options: { imageDataUrl?: string; system?: string } = {}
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

  // OpenAI-compatible path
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
      temperature: 0.4,
    }),
  });

  if (!res.ok) {
    const txt = await res.text().catch(() => '');
    throw new Error(`Provider returned ${res.status}: ${txt.slice(0, 220)}`);
  }
  const data = await res.json();
  return data?.choices?.[0]?.message?.content ?? '';
}

export async function testAIConnection(settings: AISettings): Promise<string> {
  const reply = await callAIChat(settings, 'Reply with the single word: OK');
  return reply.trim().slice(0, 40) || 'OK';
}

export interface GeneratedCheckResult {
  questions: PaperQuestion[];
  warnings: string[];
}

function extractJsonObject(raw: string): unknown {
  const fenced = raw.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1].trim() : raw.trim();
  const start = candidate.indexOf('{');
  const end = candidate.lastIndexOf('}');
  if (start !== -1 && end > start) {
    return JSON.parse(candidate.slice(start, end + 1));
  }
  return JSON.parse(candidate);
}

const VALID_KINDS = new Set<QuestionKind>(['section', 'mcq', 'cq', 'short', 'fill', 'writing']);

function validateAndNormalize(parsed: unknown, paperLang: PaperLang): GeneratedCheckResult {
  if (!parsed || typeof parsed !== 'object' || !Array.isArray((parsed as { questions?: unknown }).questions)) {
    throw new Error('JSON must contain a "questions" array.');
  }
  const rawList = (parsed as { questions: Record<string, unknown>[] }).questions;
  const warnings: string[] = [];
  const seenPrompts = new Set<string>();
  const cqLabels = getCQPartLabels(paperLang);

  const questions: PaperQuestion[] = rawList.map((item, idx) => {
    const kindRaw = String(item.kind || 'short').toLowerCase() as QuestionKind;
    const kind: QuestionKind = VALID_KINDS.has(kindRaw) ? kindRaw : 'short';
    const text = String(item.text ?? '').trim();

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
      text: text || `Question ${idx + 1}`,
      marks: kind === 'section' ? 0 : Math.max(0, Number(item.marks) || 1),
      source: 'ai',
    };

    if (typeof item.subtitle === 'string') q.subtitle = item.subtitle;
    if (typeof item.topic === 'string') q.topic = item.topic;
    if (typeof item.answerText === 'string') q.answerText = item.answerText;

    if (kind === 'mcq') {
      const opts = Array.isArray(item.options)
        ? item.options.map((o) => String(o)).slice(0, 6)
        : [];
      if (opts.length !== 4) {
        warnings.push(`MCQ #${idx + 1} has ${opts.length} options (expected 4).`);
      }
      while (opts.length < 4) opts.push(`Option ${opts.length + 1}`);
      const ans = Number(item.answerIndex);
      if (!Number.isInteger(ans) || ans < 0 || ans >= opts.length) {
        warnings.push(`MCQ #${idx + 1} was missing a valid answerIndex; defaulted to first option.`);
        q.answerIndex = 0;
      } else {
        q.answerIndex = ans;
      }
      q.options = opts;
      q.mcqCols = 2;
    }

    if (kind === 'cq') {
      const partsRaw = Array.isArray(item.parts) ? item.parts : [];
      q.parts =
        partsRaw.length > 0
          ? partsRaw.map((p, pIdx) => {
              const part = p as Record<string, unknown>;
              return {
                id: createId('p'),
                label: String(part.label || cqLabels[pIdx] || String(pIdx + 1)),
                text: String(part.text || ''),
                marks: Math.max(1, Number(part.marks) || 2),
              };
            })
          : [
              { id: createId('p'), label: cqLabels[0], text: '', marks: 1 },
              { id: createId('p'), label: cqLabels[1], text: '', marks: 2 },
              { id: createId('p'), label: cqLabels[2], text: '', marks: 3 },
              { id: createId('p'), label: cqLabels[3], text: '', marks: 4 },
            ];
      q.marks = q.parts.reduce((s, p) => s + p.marks, 0);
    }

    if (kind === 'short') {
      q.lines = 2;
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
  paperLang: PaperLang
): Promise<GeneratedCheckResult> {
  const schemaInstruction = `Return ONLY valid JSON (no prose, no explanation) matching:
{
  "questions": [
    { "kind": "section", "text": "Section title", "subtitle": "optional", "marks": 0 },
    { "kind": "mcq", "text": "prompt (use $LaTeX$ for maths)", "marks": 1, "options": ["A","B","C","D"], "answerIndex": 0, "topic": "optional" },
    { "kind": "fill", "text": "Sentence with ____ blank", "marks": 1, "answerText": "answer" },
    { "kind": "short", "text": "Short question", "marks": 2, "answerText": "sample answer" },
    { "kind": "cq", "text": "Stem / Uddipok", "marks": 10, "parts": [{"label":"ক","text":"...","marks":1},{"label":"খ","text":"...","marks":2},{"label":"গ","text":"...","marks":3},{"label":"ঘ","text":"...","marks":4}] }
  ]
}
Target language: ${paperLang === 'bn' ? 'Bangla (বাংলা)' : paperLang === 'ar' ? 'Arabic (العربية with proper harakat where helpful)' : 'English'}.
Rules: Every MCQ must have exactly 4 options and a valid 0-based answerIndex. Use $...$ for math equations. Avoid duplicate questions.`;

  const fullPrompt = `${schemaInstruction}\n\nTeacher request:\n${userInstruction}`;

  let lastError = '';
  for (let attempt = 0; attempt < 2; attempt++) {
    const promptToSend =
      attempt === 0
        ? fullPrompt
        : `${fullPrompt}\n\nPrevious attempt failed JSON validation with error: ${lastError}. Fix it and return strictly valid JSON only.`;
    const raw = await callAIChat(settings, promptToSend, {
      system: 'You generate structured school exam question papers strictly in JSON.',
    });
    try {
      const parsed = extractJsonObject(raw);
      return validateAndNormalize(parsed, paperLang);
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
  const prompt = `Carefully transcribe all readable text from this textbook page image in ${
    paperLang === 'bn' ? 'Bangla' : paperLang === 'ar' ? 'Arabic' : 'English'
  }. Keep headings, numbers, and any math equations (using $LaTeX$). Output plain text only.`;
  return callAIChat(settings, prompt, { imageDataUrl });
}
