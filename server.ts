import express, { type NextFunction, type Request, type Response } from 'express';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import nodemailer from 'nodemailer';
import {
  MAX_OCR_BYTES,
  buildGeneratePrompts,
  buildRepairPrompt,
  extractJsonObjectFromText,
  isBlurryOCRText,
  validateGenerateRequest,
  validateGeneratedPaper,
} from './src/ai/contract.ts';
import {
  DEFAULT_TEXT_FALLBACK_MODELS,
  DEFAULT_VISION_FALLBACK_MODELS,
  isValidModelSlug,
  normalizeModelList,
  parseCsvModelList,
} from './src/ai/models.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = Number(process.env.PORT) || 3000;

app.set('trust proxy', 1);
// Skip global 2MB JSON parser on /api/ai/vision so its dedicated 10MB parser handles phone photos cleanly
app.use((req, res, next) => {
  if (req.path === '/api/ai/vision') return next();
  express.json({ limit: '2mb' })(req, res, next);
});

// Confined server-side JSON store (.data/admin-store.json)
const DATA_DIR = path.resolve(__dirname, '.data');
const STORE_PATH = path.resolve(DATA_DIR, 'admin-store.json');
const MAX_TICKETS = 500;

type TicketStatus = 'open' | 'in_progress' | 'solved';

interface ReportTicket {
  id: string;
  ticketCode: string;
  type: string;
  message: string;
  contact: string;
  status: TicketStatus;
  adminNote: string;
  createdAt: string;
  updatedAt: string;
  solvedAt: string | null;
  smtpSent: boolean;
  diagnosticsSummary?: {
    uiLang?: string;
    screen?: string;
    patternId?: string | null;
    paperLang?: string;
  };
  hasPaperSnapshot: boolean;
  hasScreenshot: boolean;
}

interface AdminStoreData {
  textModels?: string[];
  visionModels?: string[];
  adminPasswordHash?: string;
  nextTicketSeq: number;
  tickets: ReportTicket[];
}

function assertStorePathConfined() {
  if (!STORE_PATH.startsWith(DATA_DIR + path.sep)) {
    throw new Error('Store path escapes confined data directory');
  }
}

function createEmptyStore(): AdminStoreData {
  return {
    nextTicketSeq: 1001,
    tickets: [],
  };
}

function readAdminStore(): AdminStoreData {
  assertStorePathConfined();
  try {
    if (!fs.existsSync(STORE_PATH)) return createEmptyStore();
    const raw = fs.readFileSync(STORE_PATH, 'utf8');
    const parsed = JSON.parse(raw) as Partial<AdminStoreData>;
    return {
      textModels: Array.isArray(parsed.textModels)
        ? normalizeModelList(parsed.textModels, DEFAULT_TEXT_FALLBACK_MODELS)
        : undefined,
      visionModels: Array.isArray(parsed.visionModels)
        ? normalizeModelList(parsed.visionModels, DEFAULT_VISION_FALLBACK_MODELS)
        : undefined,
      adminPasswordHash:
        typeof parsed.adminPasswordHash === 'string' && parsed.adminPasswordHash.includes(':')
          ? parsed.adminPasswordHash
          : undefined,
      nextTicketSeq:
        typeof parsed.nextTicketSeq === 'number' && Number.isInteger(parsed.nextTicketSeq) && parsed.nextTicketSeq > 0
          ? parsed.nextTicketSeq
          : 1001,
      tickets: Array.isArray(parsed.tickets) ? parsed.tickets : [],
    };
  } catch {
    return createEmptyStore();
  }
}

function writeAdminStore(data: AdminStoreData): void {
  assertStorePathConfined();
  fs.mkdirSync(DATA_DIR, { recursive: true });
  const tmpPath = path.resolve(
    DATA_DIR,
    `.admin-store.${process.pid}.${crypto.randomBytes(6).toString('hex')}.tmp`
  );
  if (!tmpPath.startsWith(DATA_DIR + path.sep)) {
    throw new Error('Temp store path escapes confined data directory');
  }
  fs.writeFileSync(tmpPath, JSON.stringify(data, null, 2), 'utf8');
  fs.renameSync(tmpPath, STORE_PATH);
}

// Password & Session Security
const ADMIN_SESSION_TTL_MS = 12 * 60 * 60 * 1000;
const adminSessions = new Map<string, number>();

const adminLoginRateMap = new Map<string, number[]>();
const ADMIN_RATE_WINDOW_MS = 15 * 60 * 1000;
const ADMIN_RATE_MAX = 8;

function checkAdminLoginRateLimit(ip: string): boolean {
  const now = Date.now();
  const hits = (adminLoginRateMap.get(ip) ?? []).filter((t) => now - t < ADMIN_RATE_WINDOW_MS);
  if (hits.length >= ADMIN_RATE_MAX) {
    adminLoginRateMap.set(ip, hits);
    return false;
  }
  hits.push(now);
  adminLoginRateMap.set(ip, hits);
  return true;
}

function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

function verifyPasswordHash(password: string, stored: string): boolean {
  const parts = stored.split(':');
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  if (!salt || !keyHex) return false;
  try {
    const keyBuf = Buffer.from(keyHex, 'hex');
    const derived = crypto.scryptSync(password, salt, 64);
    if (keyBuf.length !== derived.length) return false;
    return crypto.timingSafeEqual(keyBuf, derived);
  } catch {
    return false;
  }
}

function timingSafeEqualStr(a: string, b: string): boolean {
  const aDigest = crypto.createHash('sha256').update(a, 'utf8').digest();
  const bDigest = crypto.createHash('sha256').update(b, 'utf8').digest();
  return crypto.timingSafeEqual(aDigest, bDigest);
}

function getAdminAuthMode(store: AdminStoreData): { envLocked: boolean; hasClaimedPassword: boolean } {
  const envPass = (process.env.ADMIN_PASSCODE || '').trim();
  return {
    envLocked: envPass.length > 0,
    hasClaimedPassword: Boolean(store.adminPasswordHash),
  };
}

function issueAdminSession(): { token: string; expiresAt: number } {
  const now = Date.now();
  for (const [tok, exp] of adminSessions.entries()) {
    if (exp <= now) adminSessions.delete(tok);
  }
  const token = crypto.randomBytes(32).toString('hex');
  const expiresAt = now + ADMIN_SESSION_TTL_MS;
  adminSessions.set(token, expiresAt);
  return { token, expiresAt };
}

function extractBearerToken(req: Request): string {
  const header = req.headers.authorization;
  if (typeof header !== 'string') return '';
  const match = header.match(/^Bearer\s+([a-f0-9]{64})$/i);
  return match ? match[1] : '';
}

function requireAdmin(req: Request, res: Response, next: NextFunction): void {
  const token = extractBearerToken(req);
  if (!token) {
    res.status(401).json({ ok: false, error: 'Admin sign-in required.' });
    return;
  }
  const expiresAt = adminSessions.get(token);
  if (!expiresAt || expiresAt <= Date.now()) {
    adminSessions.delete(token);
    res.status(401).json({ ok: false, error: 'Session expired. Please sign in again.' });
    return;
  }
  next();
}

// Simple in-memory IP rate limit for feedback (5 per 15 minutes)
const feedbackRateMap = new Map<string, number[]>();
const RATE_WINDOW_MS = 15 * 60 * 1000;
const RATE_MAX = 5;

function checkRateLimit(ip: string): boolean {
  const now = Date.now();
  const hits = (feedbackRateMap.get(ip) ?? []).filter((t) => now - t < RATE_WINDOW_MS);
  if (hits.length >= RATE_MAX) {
    feedbackRateMap.set(ip, hits);
    return false;
  }
  hits.push(now);
  feedbackRateMap.set(ip, hits);
  return true;
}

const ALLOWED_TYPES = new Set(['bug', 'idea', 'wrong-content', 'pattern', 'other']);
const ALLOWED_TICKET_STATUSES = new Set<TicketStatus>(['open', 'in_progress', 'solved']);

// Simple in-memory IP rate limit for AI proxy routes (12 per minute)
const aiRateMap = new Map<string, number[]>();
const AI_RATE_WINDOW_MS = 60 * 1000;
const AI_RATE_MAX = 12;

function checkAiRateLimit(ip: string): boolean {
  const now = Date.now();
  const hits = (aiRateMap.get(ip) ?? []).filter((t) => now - t < AI_RATE_WINDOW_MS);
  if (hits.length >= AI_RATE_MAX) {
    aiRateMap.set(ip, hits);
    return false;
  }
  hits.push(now);
  aiRateMap.set(ip, hits);
  return true;
}

function getEnvTextFallbackChain(): string[] {
  const combined: string[] = [];
  const envPrimary = (process.env.OPENROUTER_MODEL || '').trim();
  const isSlowReasoning = /reasoning/i.test(envPrimary);
  // Put fast non-reasoning models ahead of slow reasoning models unless overridden in Admin Console
  if (isSlowReasoning) {
    combined.push(...DEFAULT_TEXT_FALLBACK_MODELS.filter((m) => !/reasoning/i.test(m)));
    if (isValidModelSlug(envPrimary)) combined.push(envPrimary);
  } else {
    if (isValidModelSlug(envPrimary)) combined.push(envPrimary);
    combined.push(...parseCsvModelList(process.env.OPENROUTER_FALLBACK_MODELS));
  }
  combined.push(...parseCsvModelList(process.env.OPENROUTER_FALLBACK_MODELS));
  combined.push(...DEFAULT_TEXT_FALLBACK_MODELS);
  return normalizeModelList(combined, DEFAULT_TEXT_FALLBACK_MODELS);
}

function getActiveModelChains(): { textModels: string[]; visionModels: string[] } {
  const store = readAdminStore();
  const textModels = store.textModels
    ? normalizeModelList(store.textModels, DEFAULT_TEXT_FALLBACK_MODELS)
    : getEnvTextFallbackChain();
  const visionModels = store.visionModels
    ? normalizeModelList(store.visionModels, DEFAULT_VISION_FALLBACK_MODELS)
    : [...DEFAULT_VISION_FALLBACK_MODELS];
  return { textModels, visionModels };
}

// Lightweight in-memory model health cooldown so stalled/429 models are skipped temporarily
const modelCooldownUntil = new Map<string, number>();

function markModelCooldown(model: string, ms: number): void {
  modelCooldownUntil.set(model, Date.now() + ms);
}

function clearModelCooldown(model: string): void {
  modelCooldownUntil.delete(model);
}

function orderModelsByHealth(models: string[]): string[] {
  const now = Date.now();
  const healthy: string[] = [];
  const cooling: Array<{ model: string; until: number }> = [];
  for (const model of models) {
    const until = modelCooldownUntil.get(model) ?? 0;
    if (until > now) {
      cooling.push({ model, until });
    } else {
      healthy.push(model);
    }
  }
  if (healthy.length > 0) {
    cooling.sort((a, b) => a.until - b.until);
    return [...healthy, ...cooling.map((c) => c.model)];
  }
  // If every model is in cooldown, try the ones expiring soonest first
  cooling.sort((a, b) => a.until - b.until);
  return cooling.map((c) => c.model);
}

function isAccountWideRateLimit(message: string): boolean {
  return /free-models-per-(min|day)|credits|quota exceeded|rate limit exceeded for key|api key rate limit/i.test(
    message
  );
}

function sanitizeOcrOutput(raw: string): string {
  const stripped = raw
    .replace(/<think>[\s\S]*?<\/think>/gi, '')
    .replace(/^```(?:text|markdown|md)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  if (!stripped) return '';
  // Guard against models echoing instructions or explaining that an image is blank
  if (
    stripped.length < 220 &&
    /(reply(?:ing)? with (?:an )?empty string|no readable text|does not contain any (?:readable )?text|solid [a-z]+ (?:square|image|background) with no text|image is (?:blank|empty|solid))/i.test(
      stripped
    )
  ) {
    return '';
  }
  return stripped;
}

function getOpenRouterApiKey(): string {
  return (process.env.OPENROUTER_API_KEY || '').trim();
}

async function callOpenRouter(
  apiKey: string,
  model: string,
  messages: Array<{ role: 'system' | 'user'; content: unknown }>,
  options: { temperature?: number; timeoutMs?: number; maxTokens?: number; fastReasoning?: boolean } = {}
): Promise<{ content: string; modelUsed: string }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), options.timeoutMs ?? 24_000);
  try {
    const buildBody = (includeReasoning: boolean) => {
      const safeMaxTokens = /lfm-3-1\.7b/i.test(model)
        ? Math.min(options.maxTokens ?? 4096, 6144)
        : (options.maxTokens ?? 8192);
      const payload: Record<string, unknown> = {
        model,
        messages,
        temperature: options.temperature ?? 0.4,
        max_tokens: safeMaxTokens,
      };
      if (includeReasoning && options.fastReasoning && /reasoning|glm-5|nemotron-3/i.test(model)) {
        payload.reasoning = { effort: 'low' };
      }
      return JSON.stringify(payload);
    };

    const doFetch = (includeReasoning: boolean) =>
      fetch('https://openrouter.ai/api/v1/chat/completions', {
        method: 'POST',
        signal: controller.signal,
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey}`,
          'X-Title': 'Question Paper Maker',
        },
        body: buildBody(includeReasoning),
      });

    let response = await doFetch(Boolean(options.fastReasoning));
    // Some free models reject unknown reasoning params with 400 — retry cleanly without it
    if (response.status === 400 && options.fastReasoning) {
      response = await doFetch(false);
    }

    if (response.status === 429) {
      const errBody = await response.text().catch(() => '');
      const snippet = errBody.slice(0, 220).replace(/\s+/g, ' ');
      const err = new Error(`provider_rate_limited: ${snippet}`) as Error & {
        status?: number;
        accountWide?: boolean;
      };
      err.status = 429;
      err.accountWide =
        response.headers.get('x-ratelimit-remaining') === '0' && isAccountWideRateLimit(snippet);
      markModelCooldown(model, err.accountWide ? 15_000 : 45_000);
      throw err;
    }
    if (!response.ok) {
      const errBody = await response.text().catch(() => '');
      const snippet = errBody.slice(0, 180).replace(/\s+/g, ' ');
      const err = new Error(`provider_http_${response.status}: ${snippet}`) as Error & { status?: number };
      err.status = response.status >= 500 ? 503 : response.status;
      if (response.status === 404 || response.status === 400 || response.status >= 500) {
        markModelCooldown(model, 90_000);
      }
      throw err;
    }

    const data = (await response.json()) as {
      model?: string;
      choices?: Array<{ message?: { content?: unknown } }>;
    };
    const rawContent = data?.choices?.[0]?.message?.content;
    const content =
      typeof rawContent === 'string'
        ? rawContent
        : Array.isArray(rawContent)
        ? rawContent
            .map((part) =>
              typeof part === 'object' && part && 'text' in part
                ? String((part as { text?: unknown }).text ?? '')
                : ''
            )
            .join('\n')
        : '';

    if (!content.trim()) {
      markModelCooldown(model, 30_000);
      const err = new Error('provider_empty_response') as Error & { status?: number };
      err.status = 502;
      throw err;
    }

    clearModelCooldown(model);
    return { content, modelUsed: typeof data?.model === 'string' && data.model ? data.model : model };
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      markModelCooldown(model, 45_000);
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

async function callOpenRouterWithFallback(
  apiKey: string,
  models: string[],
  messages: Array<{ role: 'system' | 'user'; content: unknown }>,
  options: { temperature?: number; timeoutMs?: number; maxTokens?: number; fastReasoning?: boolean; totalBudgetMs?: number } = {}
): Promise<{ content: string; modelUsed: string; attempts: number; fallbacksUsed: number }> {
  const ordered = orderModelsByHealth(models);
  let lastErr: unknown = null;
  let attempts = 0;
  const deadline = Date.now() + (options.totalBudgetMs ?? 50_000);

  for (let i = 0; i < ordered.length; i++) {
    const remaining = deadline - Date.now();
    if (remaining < 4_000) break;
    const model = ordered[i];
    attempts += 1;
    try {
      const result = await callOpenRouter(apiKey, model, messages, {
        ...options,
        timeoutMs: Math.min(options.timeoutMs ?? 18_000, remaining),
      });
      return {
        ...result,
        attempts,
        fallbacksUsed: i,
      };
    } catch (err) {
      lastErr = err;
      const typedErr = err as { status?: number; accountWide?: boolean } | null;
      const reason =
        err instanceof Error && err.name === 'AbortError'
          ? 'timeout'
          : err instanceof Error
          ? err.message
          : 'unknown';
      console.warn(`[ai/fallback] model=${model} failed (${reason})`);
      if (typedErr?.accountWide) {
        break;
      }
    }
  }

  throw lastErr ?? new Error('all_models_failed');
}

app.get('/api/health', (_req, res) => {
  const apiKey = getOpenRouterApiKey();
  const { textModels, visionModels } = getActiveModelChains();
  res.json({
    ok: true,
    smtpConfigured: Boolean(
      process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS && process.env.FEEDBACK_TO_EMAIL
    ),
    builtInAiConfigured: Boolean(apiKey),
    builtInAiModel: textModels[0] ?? DEFAULT_TEXT_FALLBACK_MODELS[0],
    builtInFallbackCount: Math.max(0, textModels.length - 1),
    builtInVisionModel: visionModels[0] ?? DEFAULT_VISION_FALLBACK_MODELS[0],
  });
});

app.post('/api/ai/generate', async (req, res) => {
  const startedAt = Date.now();
  const ip = req.ip || req.socket.remoteAddress || 'unknown';
  if (!checkAiRateLimit(ip)) {
    res.status(429).json({
      error: 'rate_limited',
      retryable: true,
    });
    return;
  }

  const apiKey = getOpenRouterApiKey();
  if (!apiKey) {
    res.status(503).json({
      error: 'ai_not_configured',
      retryable: false,
    });
    return;
  }

  const validatedReq = validateGenerateRequest(req.body);
  if (!validatedReq.ok) {
    res.status(400).json({
      error: 'invalid_request',
      message: validatedReq.error,
      retryable: false,
    });
    return;
  }

  const { textModels } = getActiveModelChains();
  const orderedTextModels = orderModelsByHealth(textModels);
  const { system, user } = buildGeneratePrompts(validatedReq.value);

  let validationFailures = 0;
  let rateLimitFailures = 0;
  let lastUpstreamStatus = 503;
  let attempts = 0;
  const deadline = startedAt + 50_000;

  for (let i = 0; i < orderedTextModels.length; i++) {
    const remaining = deadline - Date.now();
    if (remaining < 4_000) break;
    const model = orderedTextModels[i];
    attempts += 1;
    const perModelTimeout = Math.min(20_000, remaining);

    try {
      const first = await callOpenRouter(
        apiKey,
        model,
        [
          { role: 'system', content: system },
          { role: 'user', content: user },
        ],
        { temperature: 0.4, timeoutMs: perModelTimeout, maxTokens: 8192, fastReasoning: true }
      );

      let errors: string[] = [];
      try {
        const parsed = extractJsonObjectFromText(first.content);
        const checked = validateGeneratedPaper(parsed, validatedReq.value);
        if (checked.ok) {
          res.json({
            paper: checked.paper,
            meta: {
              model: first.modelUsed,
              repaired: false,
              latencyMs: Date.now() - startedAt,
              attempts,
              fallbacksUsed: i,
            },
          });
          return;
        }
        errors = checked.errors;
      } catch (parseErr) {
        errors = [parseErr instanceof Error ? `Invalid JSON: ${parseErr.message}` : 'Output was not valid JSON.'];
      }

      validationFailures += 1;
      // One silent repair re-call only when plenty of budget remains
      const repairRemaining = deadline - Date.now();
      if (repairRemaining < 14_000) {
        console.warn(`[ai/generate] model=${model} failed validation (${errors[0]}); skipping repair due to budget`);
        continue;
      }
      const repairPrompt = buildRepairPrompt(first.content, errors);
      try {
        const second = await callOpenRouter(
          apiKey,
          model,
          [
            { role: 'system', content: system },
            { role: 'user', content: repairPrompt },
          ],
          { temperature: 0.2, timeoutMs: Math.min(16_000, repairRemaining), maxTokens: 8192, fastReasoning: true }
        );
        const repairedParsed = extractJsonObjectFromText(second.content);
        const repairedCheck = validateGeneratedPaper(repairedParsed, validatedReq.value);
        if (repairedCheck.ok) {
          res.json({
            paper: repairedCheck.paper,
            meta: {
              model: second.modelUsed,
              repaired: true,
              latencyMs: Date.now() - startedAt,
              attempts,
              fallbacksUsed: i,
            },
          });
          return;
        }
        console.warn(`[ai/generate] model=${model} failed validation after repair (${repairedCheck.errors[0]}); trying next model`);
      } catch (repairErr) {
        const typedErr = repairErr as { status?: number; accountWide?: boolean } | null;
        if (typedErr?.status === 429) {
          rateLimitFailures += 1;
          lastUpstreamStatus = 429;
        }
        const reason =
          repairErr instanceof Error && repairErr.name === 'AbortError'
            ? 'timeout'
            : repairErr instanceof Error
            ? repairErr.message
            : 'unknown';
        console.warn(`[ai/generate] model=${model} repair failed (${reason}); trying next model`);
        if (typedErr?.accountWide) break;
      }
    } catch (err) {
      const typedErr = err as { status?: number; accountWide?: boolean } | null;
      if (typedErr?.status === 429) {
        rateLimitFailures += 1;
        lastUpstreamStatus = 429;
      }
      const isAbort = err instanceof Error && err.name === 'AbortError';
      console.warn(
        `[ai/generate] model=${model} failed (${isAbort ? 'timeout' : err instanceof Error ? err.message : 'unknown'}); trying next model`
      );
      if (typedErr?.accountWide) break;
    }
  }

  if (validationFailures > 0 && rateLimitFailures < validationFailures) {
    res.status(422).json({
      error: 'generation_failed',
      message: 'Could not format the AI response cleanly. Try fewer questions or tap Try Again.',
      retryable: true,
    });
    return;
  }

  res.status(lastUpstreamStatus).json({
    error: 'provider_busy',
    message: 'The free AI service is busy or slow right now. Please tap Try Again in a moment.',
    retryable: true,
  });
});

app.post('/api/ai/prompt', async (req, res) => {
  const startedAt = Date.now();
  const ip = req.ip || req.socket.remoteAddress || 'unknown';
  if (!checkAiRateLimit(ip)) {
    res.status(429).json({
      error: 'rate_limited',
      retryable: true,
    });
    return;
  }

  const apiKey = getOpenRouterApiKey();
  if (!apiKey) {
    res.status(503).json({
      error: 'ai_not_configured',
      retryable: false,
    });
    return;
  }

  const body = (req.body ?? {}) as Record<string, unknown>;
  const instruction = typeof body.instruction === 'string' ? body.instruction.trim() : '';
  const lang = body.language === 'bn' || body.language === 'ar' || body.language === 'en' ? body.language : 'en';
  const paperPurpose = body.paperPurpose === 'write-on-sheet' ? 'write-on-sheet' : 'question-paper';

  if (instruction.length < 3 || instruction.length > 6000) {
    res.status(400).json({
      error: 'invalid_request',
      message: 'Instruction must be between 3 and 6000 characters.',
      retryable: false,
    });
    return;
  }

  const { textModels } = getActiveModelChains();
  const langLabel =
    lang === 'bn'
      ? 'Bangla (বাংলা)'
      : lang === 'ar'
      ? 'Arabic (العربية with proper harakat where helpful)'
      : 'English';

  const modeNote =
    paperPurpose === 'write-on-sheet'
      ? 'This is a Kindergarten / write-on worksheet where students write directly on the printed paper. Keep wording very simple and concise.'
      : 'This is a Bangladeshi Question Paper (students write answers on a separate answer script/খাতা or OMR sheet — NOT on this sheet). Support standard MCQs, multi-statement MCQs (i, ii, iii), CQs (1+2+3+4, Math 2+4+4, Quran/Arabic 1+4+5), passages, matching tables, word-box cloze groups, translation, rearrange, and writing tasks.';

  const systemPrompt =
    'You generate structured Bangladeshi school, madrasa, and coaching exam question papers strictly as valid JSON only. Output no prose, no commentary, no thinking tags, and no markdown fences. Always double-escape LaTeX backslashes in JSON strings (e.g. \\\\frac, \\\\times, \\\\sqrt).';

  const userPrompt = `Return ONLY valid JSON matching:
{
  "questions": [
    { "kind": "mcq", "text": "Question prompt (use $LaTeX$ for math)", "marks": 1, "options": ["Choice 1", "Choice 2", "Choice 3", "Choice 4"], "answerIndex": 0 },
    { "kind": "fill", "text": "Sentence with ___ blank", "marks": 1, "answerText": "answer" },
    { "kind": "short", "text": "Short question", "marks": 2, "answerText": "sample answer" },
    { "kind": "cq", "text": "Stem / Uddipok", "marks": 10, "parts": [{"label":"ক","text":"...","marks":1},{"label":"খ","text":"...","marks":2},{"label":"গ","text":"...","marks":3},{"label":"ঘ","text":"...","marks":4}] }
  ]
}
Other allowed kinds only when requested: "section", "group" (with subItems, optional wordList, wordListBoxed, subCols), "passage" (passageTitle, passageBody), "table" (tableHeaders, tableRows), "grid" (gridMode, gridCols, gridRows, gridCells), "drawing" (drawings), "writing" (boxCount, boxRows).
Target language: ${langLabel}.
Context: ${modeNote}
Rules:
- Put the 4 real answer choices directly inside "options" (never put placeholder "A","B","C","D").
- Omit "statements" and "statementPrompt" on ordinary MCQs; ONLY include them if the teacher asks for multi-statement (বহুপদী i, ii, iii) MCQs.
- Every MCQ must have exactly 4 non-empty options and a valid 0-based answerIndex.
- Wrap every LaTeX math expression in single dollar signs, e.g. $\\\\frac{1}{2}$ (never bare \\\\frac).
- Keep output concise and strictly valid JSON. Avoid duplicate questions.

Teacher request:
${instruction.replace(/[\[\]]/g, '')}`;

  const sanitizeRawQuestions = (rawObj: Record<string, unknown>): { questions: Record<string, unknown>[] } | null => {
    const arr = Array.isArray(rawObj.questions)
      ? rawObj.questions
      : rawObj.paper && typeof rawObj.paper === 'object' && Array.isArray((rawObj.paper as Record<string, unknown>).questions)
      ? ((rawObj.paper as Record<string, unknown>).questions as unknown[])
      : null;
    if (!arr || arr.length === 0) return null;

    const cleaned = arr
      .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
      .map((item) => {
        const copy: Record<string, unknown> = { ...item };
        const kind = String(copy.kind || copy.type || 'short').toLowerCase();
        copy.kind = kind;
        if (kind === 'mcq') {
          const opts = Array.isArray(copy.options) ? copy.options.map((o) => String(o ?? '').trim()) : [];
          const stmts = Array.isArray(copy.statements) ? copy.statements.map((s) => String(s ?? '').trim()).filter(Boolean) : [];
          const placeholderOpts =
            opts.length === 4 &&
            opts.every((o, idx) => o.toUpperCase() === ['A', 'B', 'C', 'D'][idx] || o === ['ক', 'খ', 'গ', 'ঘ'][idx]);
          if (placeholderOpts && stmts.length === 4) {
            copy.options = stmts.map((s) => s.replace(/^(?:[ivxIVX]+|[a-dA-D]|[১-৪1-4]|[ক-ঘ])[).:\-]\s*/, '').trim());
            delete copy.statements;
            delete copy.statementPrompt;
          } else if (stmts.length === 0) {
            delete copy.statements;
            delete copy.statementPrompt;
          }
        }
        return copy;
      });
    return cleaned.length > 0 ? { questions: cleaned } : null;
  };

  const orderedTextModels = orderModelsByHealth(textModels);
  let attempts = 0;
  let parseFailures = 0;
  let rateLimitFailures = 0;
  let lastUpstreamStatus = 503;
  const deadline = startedAt + 50_000;

  for (let i = 0; i < orderedTextModels.length; i++) {
    const remaining = deadline - Date.now();
    if (remaining < 4_000) break;
    const model = orderedTextModels[i];
    attempts += 1;
    const perModelTimeout = Math.min(20_000, remaining);

    try {
      const result = await callOpenRouter(
        apiKey,
        model,
        [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userPrompt },
        ],
        { temperature: 0.4, timeoutMs: perModelTimeout, maxTokens: 8192, fastReasoning: true }
      );
      try {
        const parsed = extractJsonObjectFromText(result.content) as Record<string, unknown>;
        const sanitized = parsed && typeof parsed === 'object' ? sanitizeRawQuestions(parsed) : null;
        if (sanitized) {
          res.json({
            questionsRaw: sanitized,
            meta: {
              model: result.modelUsed,
              attempts,
              fallbacksUsed: i,
              latencyMs: Date.now() - startedAt,
            },
          });
          return;
        }
        parseFailures += 1;
        console.warn(`[ai/prompt] model=${model} returned empty/non-array questions; trying next model`);
      } catch (parseErr) {
        parseFailures += 1;
        console.warn(
          `[ai/prompt] model=${model} invalid JSON (${parseErr instanceof Error ? parseErr.message : 'parse error'}, len=${result.content.length}); trying next model`
        );
      }
    } catch (err) {
      const typedErr = err as { status?: number; accountWide?: boolean } | null;
      if (typedErr?.status === 429) {
        rateLimitFailures += 1;
        lastUpstreamStatus = 429;
      }
      console.warn(
        `[ai/prompt] model=${model} failed (${err instanceof Error && err.name === 'AbortError' ? 'timeout' : err instanceof Error ? err.message : 'unknown'}); trying next model`
      );
      if (typedErr?.accountWide) break;
    }
  }

  if (parseFailures > 0 && rateLimitFailures < parseFailures) {
    res.status(422).json({
      error: 'generation_failed',
      message: 'Could not format the AI response cleanly. Try fewer questions or tap Try Again.',
      retryable: true,
    });
    return;
  }

  res.status(lastUpstreamStatus).json({
    error: 'provider_busy',
    message: 'The free AI service is busy or slow right now. Please tap Try Again in a moment.',
    retryable: true,
  });
});

app.post('/api/ai/vision', express.json({ limit: '10mb' }), async (req, res) => {
  const startedAt = Date.now();
  const ip = req.ip || req.socket.remoteAddress || 'unknown';
  if (!checkAiRateLimit(ip)) {
    res.status(429).json({
      error: 'rate_limited',
      message: 'Too many photo reads. Please wait a minute and try again.',
      retryable: true,
    });
    return;
  }

  const apiKey = getOpenRouterApiKey();
  if (!apiKey) {
    res.status(503).json({
      error: 'ai_not_configured',
      message: 'Built-in photo reader is not configured yet.',
      retryable: false,
    });
    return;
  }

  const body = (req.body ?? {}) as Record<string, unknown>;
  const imageDataUrl = typeof body.imageDataUrl === 'string' ? body.imageDataUrl : '';
  const lang = body.language === 'bn' || body.language === 'ar' || body.language === 'en' ? body.language : 'en';

  const match = imageDataUrl.match(/^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=\s]+)$/);
  if (!match) {
    res.status(400).json({
      error: 'invalid_image',
      message: 'Please upload a JPEG, PNG, or WebP photo.',
      retryable: false,
    });
    return;
  }

  const cleanBase64 = match[2].replace(/\s+/g, '');
  const normalizedDataUrl = `data:${match[1]};base64,${cleanBase64}`;
  const decodedBytes = Math.floor((cleanBase64.length * 3) / 4);
  if (decodedBytes > MAX_OCR_BYTES) {
    res.status(413).json({
      error: 'image_too_large',
      message: 'Photo must be under 5 MB. Try cropping or selecting a smaller image.',
      retryable: false,
    });
    return;
  }

  const { visionModels } = getActiveModelChains();
  const langLabel = lang === 'bn' ? 'Bangla' : lang === 'ar' ? 'Arabic' : 'English';
  const prompt = `Carefully transcribe all readable text from this textbook or question photo in ${langLabel}. Keep headings, numbers, and any math equations (using $LaTeX$). If the image has no readable text, reply with an empty string. Output plain text only — no commentary, no reasoning, and no markdown fences.`;

  try {
    const result = await callOpenRouterWithFallback(
      apiKey,
      visionModels,
      [
        {
          role: 'user',
          content: [
            { type: 'text', text: prompt },
            { type: 'image_url', image_url: { url: normalizedDataUrl } },
          ],
        },
      ],
      { temperature: 0.1, timeoutMs: 15_000, maxTokens: 4096, fastReasoning: true, totalBudgetMs: 50_000 }
    );

    const text = sanitizeOcrOutput(result.content);
    const blurry = isBlurryOCRText(text);

    res.json({
      text,
      blurry,
      meta: {
        model: result.modelUsed,
        latencyMs: Date.now() - startedAt,
        attempts: result.attempts,
        fallbacksUsed: result.fallbacksUsed,
      },
    });
  } catch (err) {
    const status = (err as { status?: number } | null)?.status;
    console.warn('[ai/vision] All vision models failed:', err instanceof Error ? err.message : 'unknown');
    res.status(status === 429 ? 429 : 503).json({
      error: 'provider_busy',
      message: 'The free photo reader is busy or slow right now. Please tap Try Again in a moment.',
      retryable: true,
    });
  }
});

app.post('/api/feedback', async (req, res) => {
  try {
    const ip = req.ip || req.socket.remoteAddress || 'unknown';
    if (!checkRateLimit(ip)) {
      res.status(429).json({
        ok: false,
        error: 'Too many submissions. Please try again in a few minutes.',
      });
      return;
    }

    const body = req.body ?? {};

    // Honeypot spam trap
    if (typeof body.website === 'string' && body.website.trim().length > 0) {
      res.status(200).json({ ok: true, sent: true, ticketSaved: false });
      return;
    }

    // Minimum fill time check (at least 1.5s)
    const elapsedMs = Number(body.elapsedMs);
    if (!Number.isFinite(elapsedMs) || elapsedMs < 1500) {
      res.status(400).json({
        ok: false,
        error: 'Please take a moment to review your message before sending.',
      });
      return;
    }

    const type = typeof body.type === 'string' && ALLOWED_TYPES.has(body.type) ? body.type : 'other';
    const message = typeof body.message === 'string' ? body.message.trim() : '';
    const contact = typeof body.contact === 'string' ? body.contact.trim().slice(0, 160) : '';
    const consent = Boolean(body.consent);
    const diagnostics = body.diagnostics && typeof body.diagnostics === 'object' ? (body.diagnostics as Record<string, unknown>) : null;
    const includePaper = Boolean(body.includePaper);
    const paperSnapshot = includePaper && body.paperSnapshot ? body.paperSnapshot : null;
    const screenshot = typeof body.screenshot === 'string' ? body.screenshot : '';

    if (!consent) {
      res.status(400).json({ ok: false, error: 'Please confirm consent before submitting.' });
      return;
    }

    if (message.length < 5 || message.length > 4000) {
      res.status(400).json({
        ok: false,
        error: 'Message must be between 5 and 4000 characters.',
      });
      return;
    }

    // Validate optional screenshot (strictly PNG/JPEG/WEBP data URL, max ~1.4 MB)
    let attachment: { filename: string; content: Buffer; contentType: string } | undefined;
    if (screenshot) {
      const match = screenshot.match(/^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/=]+)$/);
      if (!match || match[2].length > 1_900_000) {
        res.status(400).json({
          ok: false,
          error: 'Screenshot must be a PNG, JPEG, or WEBP image under 1.4 MB.',
        });
        return;
      }
      const ext = match[1] === 'image/png' ? 'png' : match[1] === 'image/webp' ? 'webp' : 'jpg';
      attachment = {
        filename: `feedback-screenshot.${ext}`,
        content: Buffer.from(match[2], 'base64'),
        contentType: match[1],
      };
    }

    // Persist ticket first so reports are never lost even if SMTP is unconfigured
    const nowIso = new Date().toISOString();
    const store = readAdminStore();
    const ticketId = `t_${crypto.randomBytes(8).toString('hex')}`;
    const ticketCode = `TKT-${store.nextTicketSeq}`;
    store.nextTicketSeq += 1;

    const paperSettings =
      diagnostics && diagnostics.paperSettings && typeof diagnostics.paperSettings === 'object'
        ? (diagnostics.paperSettings as Record<string, unknown>)
        : null;

    const newTicket: ReportTicket = {
      id: ticketId,
      ticketCode,
      type,
      message,
      contact,
      status: 'open',
      adminNote: '',
      createdAt: nowIso,
      updatedAt: nowIso,
      solvedAt: null,
      smtpSent: false,
      diagnosticsSummary: diagnostics
        ? {
            uiLang: typeof diagnostics.uiLang === 'string' ? diagnostics.uiLang.slice(0, 12) : undefined,
            screen: typeof diagnostics.screen === 'string' ? diagnostics.screen.slice(0, 32) : undefined,
            patternId: typeof diagnostics.patternId === 'string' ? diagnostics.patternId.slice(0, 80) : null,
            paperLang:
              paperSettings && typeof paperSettings.paperLang === 'string'
                ? paperSettings.paperLang.slice(0, 12)
                : undefined,
          }
        : undefined,
      hasPaperSnapshot: Boolean(paperSnapshot),
      hasScreenshot: Boolean(attachment),
    };

    store.tickets.unshift(newTicket);
    if (store.tickets.length > MAX_TICKETS) {
      // Drop oldest solved tickets first before trimming oldest remaining tickets
      const solvedIdx: number[] = [];
      for (let i = store.tickets.length - 1; i >= 0 && store.tickets.length - solvedIdx.length > MAX_TICKETS; i--) {
        if (store.tickets[i].status === 'solved') solvedIdx.push(i);
      }
      if (solvedIdx.length > 0) {
        const dropSet = new Set(solvedIdx);
        store.tickets = store.tickets.filter((_, idx) => !dropSet.has(idx));
      }
      if (store.tickets.length > MAX_TICKETS) {
        store.tickets = store.tickets.slice(0, MAX_TICKETS);
      }
    }
    writeAdminStore(store);

    // Best-effort SMTP email notification if configured
    const smtpHost = (process.env.SMTP_HOST || '').trim();
    const smtpPort = Number(process.env.SMTP_PORT) || 587;
    const smtpUser = (process.env.SMTP_USER || '').trim();
    const smtpPass = (process.env.SMTP_PASS || '').replace(/\s+/g, '');
    const toEmail = (process.env.FEEDBACK_TO_EMAIL || '').trim();
    const fromEmail = (process.env.FEEDBACK_FROM_EMAIL || smtpUser).trim();

    let smtpSent = false;
    if (smtpHost && smtpUser && smtpPass && toEmail) {
      try {
        const transporter = nodemailer.createTransport({
          host: smtpHost,
          port: smtpPort,
          secure: smtpPort === 465,
          auth: {
            user: smtpUser,
            pass: smtpPass,
          },
        });

        const lines = [
          `Ticket: ${ticketCode}`,
          `Type: ${type}`,
          `Contact: ${contact || '(not provided)'}`,
          '',
          'Message:',
          message,
        ];

        if (diagnostics) {
          lines.push('', '--- Diagnostics ---', JSON.stringify(diagnostics, null, 2));
        }

        if (paperSnapshot) {
          const serialized = JSON.stringify(paperSnapshot, null, 2).slice(0, 30000);
          lines.push('', '--- Included Paper JSON ---', serialized);
        }

        await transporter.sendMail({
          from: fromEmail,
          to: toEmail,
          subject: `[Question Paper Maker] ${ticketCode} ${type}: ${message.slice(0, 60)}`,
          text: lines.join('\n'),
          attachments: attachment ? [attachment] : undefined,
        });
        smtpSent = true;

        const latestStore = readAdminStore();
        const saved = latestStore.tickets.find((t) => t.id === ticketId);
        if (saved) {
          saved.smtpSent = true;
          writeAdminStore(latestStore);
        }
      } catch (mailErr) {
        const code = (mailErr as { code?: string; responseCode?: number } | null)?.code;
        const responseCode = (mailErr as { responseCode?: number } | null)?.responseCode;
        if (code === 'EAUTH' || responseCode === 535) {
          console.warn('[feedback] SMTP authentication rejected; ticket saved to Admin Console.');
        } else {
          console.warn(
            '[feedback] Could not deliver email; ticket saved to Admin Console:',
            mailErr instanceof Error ? mailErr.message : 'unknown error'
          );
        }
      }
    }

    res.json({ ok: true, sent: smtpSent, ticketSaved: true, ticketCode });
  } catch (err) {
    console.warn('[feedback] Could not persist ticket:', err instanceof Error ? err.message : 'unknown error');
    res.status(500).json({
      ok: false,
      error: 'Could not save feedback right now. Please try again later or copy your message.',
    });
  }
});

// Admin Auth & Console APIs
app.get('/api/admin/status', (req, res) => {
  const store = readAdminStore();
  const { envLocked, hasClaimedPassword } = getAdminAuthMode(store);
  const token = extractBearerToken(req);
  const exp = token ? adminSessions.get(token) : undefined;
  const authenticated = Boolean(exp && exp > Date.now());
  res.json({
    ok: true,
    envLocked,
    hasClaimedPassword,
    needsSetup: !envLocked && !hasClaimedPassword,
    authenticated,
  });
});

app.post('/api/admin/claim', (req, res) => {
  const ip = req.ip || req.socket.remoteAddress || 'unknown';
  if (!checkAdminLoginRateLimit(ip)) {
    res.status(429).json({ ok: false, error: 'Too many attempts. Please wait a few minutes.' });
    return;
  }

  const store = readAdminStore();
  const { envLocked, hasClaimedPassword } = getAdminAuthMode(store);
  if (envLocked || hasClaimedPassword) {
    res.status(409).json({ ok: false, error: 'Admin password is already configured.' });
    return;
  }

  const password = typeof req.body?.password === 'string' ? req.body.password : '';
  if (password.length < 8 || password.length > 128) {
    res.status(400).json({ ok: false, error: 'Choose a password between 8 and 128 characters.' });
    return;
  }

  store.adminPasswordHash = hashPassword(password);
  writeAdminStore(store);

  const session = issueAdminSession();
  res.json({ ok: true, token: session.token, expiresAt: session.expiresAt });
});

app.post('/api/admin/login', (req, res) => {
  const ip = req.ip || req.socket.remoteAddress || 'unknown';
  if (!checkAdminLoginRateLimit(ip)) {
    res.status(429).json({ ok: false, error: 'Too many login attempts. Please wait 15 minutes.' });
    return;
  }

  const password = typeof req.body?.password === 'string' ? req.body.password : '';
  if (!password) {
    res.status(400).json({ ok: false, error: 'Enter the admin password.' });
    return;
  }

  const store = readAdminStore();
  const envPass = (process.env.ADMIN_PASSCODE || '').trim();
  let valid = false;

  if (envPass) {
    valid = timingSafeEqualStr(password, envPass);
  } else if (store.adminPasswordHash) {
    valid = verifyPasswordHash(password, store.adminPasswordHash);
  } else {
    res.status(409).json({ ok: false, error: 'Set up an admin password first.' });
    return;
  }

  if (!valid) {
    res.status(401).json({ ok: false, error: 'Incorrect admin password.' });
    return;
  }

  const session = issueAdminSession();
  res.json({ ok: true, token: session.token, expiresAt: session.expiresAt });
});

app.post('/api/admin/logout', (req, res) => {
  const token = extractBearerToken(req);
  if (token) adminSessions.delete(token);
  res.json({ ok: true });
});

app.get('/api/admin/config', requireAdmin, (_req, res) => {
  const store = readAdminStore();
  const { textModels, visionModels } = getActiveModelChains();
  const { envLocked } = getAdminAuthMode(store);
  res.json({
    ok: true,
    textModels,
    visionModels,
    defaultTextModels: DEFAULT_TEXT_FALLBACK_MODELS,
    defaultVisionModels: DEFAULT_VISION_FALLBACK_MODELS,
    usingCustomTextModels: Boolean(store.textModels),
    usingCustomVisionModels: Boolean(store.visionModels),
    openRouterConfigured: Boolean(getOpenRouterApiKey()),
    envLocked,
  });
});

app.put('/api/admin/config', requireAdmin, (req, res) => {
  const rawText = req.body?.textModels;
  const rawVision = req.body?.visionModels;

  if (!Array.isArray(rawText) || rawText.length === 0) {
    res.status(400).json({ ok: false, error: 'Add at least one text generation model.' });
    return;
  }
  if (!Array.isArray(rawVision) || rawVision.length === 0) {
    res.status(400).json({ ok: false, error: 'Add at least one vision/OCR model.' });
    return;
  }

  const cleanList = (input: unknown[], label: string): string[] | null => {
    const seen = new Set<string>();
    const out: string[] = [];
    for (const item of input) {
      if (typeof item !== 'string') {
        res.status(400).json({ ok: false, error: `Invalid model entry in ${label}.` });
        return null;
      }
      const slug = item.trim();
      if (!isValidModelSlug(slug)) {
        res.status(400).json({
          ok: false,
          error: `Invalid model slug "${slug.slice(0, 40)}" in ${label}.`,
        });
        return null;
      }
      if (!seen.has(slug)) {
        seen.add(slug);
        out.push(slug);
      }
    }
    if (out.length === 0 || out.length > 12) {
      res.status(400).json({ ok: false, error: `${label} must contain 1 to 12 models.` });
      return null;
    }
    return out;
  };

  const textModels = cleanList(rawText, 'text models');
  if (!textModels) return;
  const visionModels = cleanList(rawVision, 'vision models');
  if (!visionModels) return;

  const store = readAdminStore();
  store.textModels = textModels;
  store.visionModels = visionModels;
  writeAdminStore(store);

  res.json({ ok: true, textModels, visionModels });
});

app.get('/api/admin/tickets', requireAdmin, (req, res) => {
  const store = readAdminStore();
  const statusFilter = typeof req.query.status === 'string' ? req.query.status : 'all';
  const counts = {
    all: store.tickets.length,
    open: 0,
    in_progress: 0,
    solved: 0,
  };
  for (const t of store.tickets) {
    if (t.status === 'open') counts.open += 1;
    else if (t.status === 'in_progress') counts.in_progress += 1;
    else if (t.status === 'solved') counts.solved += 1;
  }

  const filtered =
    statusFilter === 'open' || statusFilter === 'in_progress' || statusFilter === 'solved'
      ? store.tickets.filter((t) => t.status === statusFilter)
      : store.tickets;

  res.json({
    ok: true,
    tickets: filtered,
    counts,
  });
});

app.patch('/api/admin/tickets/:id', requireAdmin, (req, res) => {
  const id = String(req.params.id || '');
  const store = readAdminStore();
  const ticket = store.tickets.find((t) => t.id === id);
  if (!ticket) {
    res.status(404).json({ ok: false, error: 'Ticket not found.' });
    return;
  }

  const nextStatus = req.body?.status;
  if (nextStatus !== undefined) {
    if (typeof nextStatus !== 'string' || !ALLOWED_TICKET_STATUSES.has(nextStatus as TicketStatus)) {
      res.status(400).json({ ok: false, error: 'Invalid ticket status.' });
      return;
    }
    ticket.status = nextStatus as TicketStatus;
    ticket.solvedAt = nextStatus === 'solved' ? new Date().toISOString() : null;
  }

  if (req.body?.adminNote !== undefined) {
    if (typeof req.body.adminNote !== 'string') {
      res.status(400).json({ ok: false, error: 'Invalid note format.' });
      return;
    }
    ticket.adminNote = req.body.adminNote.trim().slice(0, 2000);
  }

  ticket.updatedAt = new Date().toISOString();
  writeAdminStore(store);

  res.json({ ok: true, ticket });
});

app.delete('/api/admin/tickets/:id', requireAdmin, (req, res) => {
  const id = String(req.params.id || '');
  const store = readAdminStore();
  const before = store.tickets.length;
  store.tickets = store.tickets.filter((t) => t.id !== id);
  if (store.tickets.length === before) {
    res.status(404).json({ ok: false, error: 'Ticket not found.' });
    return;
  }
  writeAdminStore(store);
  res.json({ ok: true });
});

async function start() {
  const isProd = process.env.NODE_ENV === 'production';

  if (isProd) {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get(/^(?!\/api\/).*/, (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Question Paper Maker listening on http://0.0.0.0:${PORT}`);
  });
}

start();
