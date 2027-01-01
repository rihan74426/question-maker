import express, { type NextFunction, type Request, type Response } from 'express';
import { GoogleGenAI } from '@google/genai';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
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
const cliPortIdx = process.argv.indexOf('--port');
const cliPort = cliPortIdx !== -1 ? Number(process.argv[cliPortIdx + 1]) : NaN;
const PORT = (Number.isFinite(cliPort) && cliPort > 0 ? cliPort : Number(process.env.PORT)) || 3000;

app.set('trust proxy', 1);

// Block dotfiles and server source/config paths before any middleware (static or Vite)
const BLOCKED_ROOT_FILES = new Set([
  '/server.ts',
  '/package.json',
  '/package-lock.json',
  '/bun.lock',
  '/bun.lockb',
  '/tsconfig.json',
  '/vite.config.ts',
  '/metadata.json',
]);
app.use((req, res, next) => {
  let decodedPath = req.path || '';
  try {
    decodedPath = decodeURIComponent(decodedPath);
  } catch {
    res.status(400).end();
    return;
  }
  const normalized = path.posix.normalize(decodedPath);
  const lower = normalized.toLowerCase();
  const isViteDep = !isProdMode() && lower.startsWith('/node_modules/.vite/');
  const hasDotSegment =
    !isViteDep &&
    lower.split('/').some((seg) => seg.length > 0 && seg.startsWith('.') && seg !== '.well-known');
  if (hasDotSegment || BLOCKED_ROOT_FILES.has(lower) || lower.startsWith('/.data')) {
    res.status(404).end();
    return;
  }
  next();
});

// Skip global 2MB JSON parser on vision routes so their dedicated parsers handle phone photos cleanly
app.use((req, res, next) => {
  if (req.path === '/api/ai/vision' || req.path === '/api/ai/vision-multi') return next();
  express.json({ limit: '2mb' })(req, res, next);
});

// Confined server-side JSON store (.data/admin-store.json locally, /tmp/qpm-data on Vercel's read-only filesystem)
const IS_VERCEL = Boolean(
  process.env.VERCEL || process.env.VERCEL_ENV || process.env.AWS_LAMBDA_FUNCTION_NAME
);
const DATA_DIR = IS_VERCEL
  ? path.join(os.tmpdir(), 'qpm-data')
  : path.resolve(__dirname, '.data');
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
  /** Monotonic incoming event sequence (defaults to 1 for legacy tickets). */
  incomingSeq?: number;
  /** Read receipt watermark for admin notifications (0 = unread). */
  readThroughSeq?: number;
  /** Optimistic concurrency version bumped on each admin mutation. */
  version?: number;
  /** Optional client submission idempotency key to prevent duplicate tickets on retry. */
  idempotencyKey?: string;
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

function isProdMode(): boolean {
  if (IS_VERCEL || process.env.NODE_ENV === 'production') return true;
  if (process.env.NODE_ENV === 'development') return false;
  return fs.existsSync(path.resolve(__dirname, 'dist', 'index.html'));
}

function getAdminAuthMode(store: AdminStoreData): {
  envLocked: boolean;
  hasClaimedPassword: boolean;
  claimDisabled: boolean;
} {
  const envPass = (process.env.ADMIN_PASSCODE || '').trim();
  const envLocked = envPass.length > 0;
  const hasClaimedPassword = Boolean(store.adminPasswordHash);
  // In production, never let an anonymous visitor claim admin when ADMIN_PASSCODE is unset
  const claimDisabled = isProdMode() && !envLocked && !hasClaimedPassword;
  return { envLocked, hasClaimedPassword, claimDisabled };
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

// Lightweight in-memory model health cooldown scoped by modality ('text' | 'vision')
// so a model rejecting/failing an image never poisons it for text generation.
type ModelCooldownScope = 'text' | 'vision';
const modelCooldownUntil = new Map<string, number>();

function cooldownKey(model: string, scope: ModelCooldownScope): string {
  return `${scope}:${model}`;
}

function markModelCooldown(model: string, ms: number, scope: ModelCooldownScope = 'text'): void {
  // Never sideline the auto-router for long because each request routes dynamically.
  const effectiveMs = model === 'openrouter/free' ? Math.min(ms, 3_000) : ms;
  modelCooldownUntil.set(cooldownKey(model, scope), Date.now() + effectiveMs);
}

function clearModelCooldown(model: string, scope: ModelCooldownScope = 'text'): void {
  modelCooldownUntil.delete(cooldownKey(model, scope));
}

function orderModelsByHealth(models: string[], scope: ModelCooldownScope = 'text'): string[] {
  const now = Date.now();
  const healthy: string[] = [];
  const cooling: Array<{ model: string; until: number }> = [];
  for (const model of models) {
    const until = modelCooldownUntil.get(cooldownKey(model, scope)) ?? 0;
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

function isDailyQuotaLimit(message: string): boolean {
  return /free-models-per-day|insufficient credits|requires more credits/i.test(message);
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

const GEMINI_MODEL = (process.env.GEMINI_MODEL || '').trim() || 'gemini-helium';
let cachedGeminiClient: GoogleGenAI | null = null;
let cachedGeminiKey = '';

function getGeminiApiKey(): string {
  return (process.env.GEMINI_API_KEY || '').trim();
}

function getGeminiClient(): GoogleGenAI | null {
  const key = getGeminiApiKey();
  if (!key) return null;
  if (!cachedGeminiClient || cachedGeminiKey !== key) {
    cachedGeminiClient = new GoogleGenAI({
      apiKey: key,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });
    cachedGeminiKey = key;
  }
  return cachedGeminiClient;
}

async function callGeminiJson(
  systemInstruction: string,
  userPrompt: string,
  thinkingLevel: 'minimal' | 'low' = 'low'
): Promise<{ content: string; modelUsed: string }> {
  const ai = getGeminiClient();
  if (!ai) {
    throw new Error('gemini_not_configured');
  }
  const interaction = await ai.interactions.create({
    model: GEMINI_MODEL,
    system_instruction: systemInstruction,
    input: userPrompt,
    response_format: {
      type: 'text',
      mime_type: 'application/json',
    },
    generation_config: {
      thinking_level: thinkingLevel,
    },
    store: false,
  });
  const text = (interaction.output_text ?? '').trim();
  if (!text) {
    const err = new Error('gemini_empty_response') as Error & { status?: number };
    err.status = 502;
    throw err;
  }
  return { content: text, modelUsed: GEMINI_MODEL };
}

async function callGeminiVision(
  mimeType: string,
  base64Data: string,
  prompt: string
): Promise<{ content: string; modelUsed: string }> {
  const ai = getGeminiClient();
  if (!ai) {
    throw new Error('gemini_not_configured');
  }
  const interaction = await ai.interactions.create({
    model: GEMINI_MODEL,
    input: [
      {
        type: 'image',
        mime_type: mimeType,
        data: base64Data,
      },
      {
        type: 'text',
        text: prompt,
      },
    ],
    generation_config: {
      thinking_level: 'low',
    },
    store: false,
  });
  return { content: (interaction.output_text ?? '').trim(), modelUsed: GEMINI_MODEL };
}

async function callGeminiMultiVision(
  images: Array<{ mimeType: string; data: string }>,
  systemInstruction: string,
  userPrompt: string
): Promise<{ content: string; modelUsed: string }> {
  const ai = getGeminiClient();
  if (!ai) {
    throw new Error('gemini_not_configured');
  }
  let lastErr: unknown = null;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const interaction = await ai.interactions.create({
        model: GEMINI_MODEL,
        system_instruction: systemInstruction,
        input: [
          ...images.map((img) => ({
            type: 'image' as const,
            mime_type: img.mimeType,
            data: img.data,
          })),
          {
            type: 'text' as const,
            text: userPrompt,
          },
        ],
        response_format: {
          type: 'text',
          mime_type: 'application/json',
        },
        generation_config: {
          thinking_level: 'low',
        },
        store: false,
      });
      const text = (interaction.output_text ?? '').trim();
      if (!text) {
        const err = new Error('gemini_empty_response') as Error & { status?: number };
        err.status = 502;
        throw err;
      }
      return { content: text, modelUsed: GEMINI_MODEL };
    } catch (err) {
      lastErr = err;
      const status = (err as { status?: number } | null)?.status;
      const transient = status === 429 || status === 503 || status === 504 || status === 502;
      if (attempt === 0 && transient) {
        await new Promise((r) => setTimeout(r, 900 + Math.floor(Math.random() * 400)));
        continue;
      }
      throw err;
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error('gemini_multi_failed');
}

function getOpenRouterApiKey(): string {
  return (process.env.OPENROUTER_API_KEY || '').trim();
}

function getXaiApiKey(): string {
  return (process.env.XAI_API_KEY || '').trim();
}

function getXaiModel(): string {
  const configured = (process.env.XAI_MODEL || '').trim();
  return configured && isValidModelSlug(configured) ? configured : 'grok-4.6';
}

async function callXaiChat(
  messages: Array<{ role: 'system' | 'user'; content: unknown }>,
  options: { timeoutMs?: number; maxTokens?: number; jsonMode?: boolean } = {}
): Promise<{ content: string; modelUsed: string }> {
  const apiKey = getXaiApiKey();
  if (!apiKey) throw new Error('xai_not_configured');
  const model = getXaiModel();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), options.timeoutMs ?? 25_000);
  try {
    const payload: Record<string, unknown> = {
      model,
      messages,
      max_tokens: options.maxTokens ?? 3000,
    };
    if (options.jsonMode) {
      payload.response_format = { type: 'json_object' };
    }
    const response = await fetch('https://api.x.ai/v1/chat/completions', {
      method: 'POST',
      signal: controller.signal,
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify(payload),
    });
    if (!response.ok) {
      const errBody = await response.text().catch(() => '');
      const snippet = errBody.slice(0, 180).replace(/\s+/g, ' ');
      const err = new Error(`xai_http_${response.status}: ${snippet}`) as Error & { status?: number };
      err.status = response.status;
      throw err;
    }
    const data = (await response.json()) as {
      model?: string;
      choices?: Array<{ message?: { content?: unknown } }>;
    };
    const rawContent = data?.choices?.[0]?.message?.content;
    const content = typeof rawContent === 'string' ? rawContent.trim() : '';
    if (!content) {
      const err = new Error('xai_empty_response') as Error & { status?: number };
      err.status = 502;
      throw err;
    }
    return { content, modelUsed: typeof data?.model === 'string' && data.model ? data.model : model };
  } finally {
    clearTimeout(timer);
  }
}

interface AIProgressPayload {
  stage: 'connecting' | 'trying' | 'fallback' | 'validating' | 'repairing';
  model?: string;
  attempt?: number;
  total?: number;
  detail?: string;
  elapsedMs: number;
}

function createAIResponder(req: express.Request, res: express.Response, startedAt: number) {
  const wantsStream = String(req.headers.accept || '').includes('application/x-ndjson') || req.query.stream === '1';
  if (wantsStream) {
    res.setHeader('Content-Type', 'application/x-ndjson; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();
  }
  let closed = false;
  // IMPORTANT: In Node.js 18+/22+, `req.on('close')` fires as soon as the POST body
  // finishes being read — NOT when the client disconnects! That caused `isClosed()`
  // to abort AI requests before the first model call. Listen on `res` instead.
  res.on('close', () => {
    if (!res.writableEnded) {
      closed = true;
    }
  });

  const emit = (payload: Omit<AIProgressPayload, 'elapsedMs'>) => {
    if (!wantsStream || closed || res.writableEnded) return;
    res.write(JSON.stringify({ type: 'status', ...payload, elapsedMs: Date.now() - startedAt }) + '\n');
  };

  const finish = (statusCode: number, body: Record<string, unknown>) => {
    if (res.writableEnded) return;
    if (wantsStream) {
      res.write(JSON.stringify({ type: 'done', status: statusCode, body }) + '\n');
      res.end();
    } else {
      res.status(statusCode).json(body);
    }
  };

  return { emit, finish, wantsStream, isClosed: () => closed };
}

async function callOpenRouter(
  apiKey: string,
  model: string,
  messages: Array<{ role: 'system' | 'user'; content: unknown }>,
  options: {
    temperature?: number;
    timeoutMs?: number;
    maxTokens?: number;
    fastReasoning?: boolean;
    jsonMode?: boolean;
    scope?: ModelCooldownScope;
    signal?: AbortSignal;
  } = {}
): Promise<{ content: string; modelUsed: string; reasoningTokens?: number; finishReason?: string }> {
  const scope: ModelCooldownScope = options.scope ?? 'text';
  const controller = new AbortController();
  let timedOut = false;
  const onExternalAbort = () => controller.abort();
  if (options.signal) {
    if (options.signal.aborted) {
      throw Object.assign(new Error('aborted'), { name: 'AbortError' });
    }
    options.signal.addEventListener('abort', onExternalAbort, { once: true });
  }
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, options.timeoutMs ?? 20_000);

  const sendOnce = async (
    reasoningMode: 'off' | 'low' | 'omit',
    useJsonFormat: boolean
  ): Promise<Response> => {
    const payload: Record<string, unknown> = {
      model,
      messages,
      max_tokens: options.maxTokens ?? 3000,
    };
    if (options.temperature !== undefined) {
      payload.temperature = options.temperature;
    }
    if (useJsonFormat) {
      payload.response_format = { type: 'json_object' };
    }
    // Critical fix from OpenRouter activity telemetry:
    // Free models otherwise burn 100% of the timeout budget in hidden reasoning_tokens!
    if (reasoningMode === 'off') {
      payload.reasoning = { enabled: false };
    } else if (reasoningMode === 'low') {
      payload.reasoning = { effort: 'low', max_tokens: 256 };
    }
    return fetch('https://openrouter.ai/api/v1/chat/completions', {
      method: 'POST',
      signal: controller.signal,
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
        'X-Title': 'Question Paper Maker',
      },
      body: JSON.stringify(payload),
    });
  };

  try {
    let reasoningMode: 'off' | 'low' | 'omit' =
      options.fastReasoning === false ? 'omit' : /reasoning/i.test(model) ? 'low' : 'off';
    let useJsonFormat = Boolean(options.jsonMode) && !/nemotron-3\.5-lightning|nemotron-3-ultra|nemotron-3-nano-omni/i.test(model);

    let response = await sendOnce(reasoningMode, useJsonFormat);

    // Gracefully adapt if a mandatory-reasoning or non-JSON-mode provider rejects optional params with 400
    if (response.status === 400) {
      const errBody = await response.text().catch(() => '');
      const mentionsReasoning = /reasoning|effort|thinking/i.test(errBody);
      const mentionsJson = /response_format|json_object|structured/i.test(errBody);
      if (mentionsReasoning || mentionsJson) {
        if (mentionsReasoning) reasoningMode = reasoningMode === 'off' ? 'low' : 'omit';
        if (mentionsJson) useJsonFormat = false;
        response = await sendOnce(reasoningMode, useJsonFormat);
        if (response.status === 400 && reasoningMode !== 'omit') {
          const secondErr = await response.text().catch(() => '');
          if (/reasoning|effort|thinking/i.test(secondErr)) {
            response = await sendOnce('omit', useJsonFormat);
          } else {
            const err = new Error(`provider_http_400: ${secondErr.slice(0, 180).replace(/\s+/g, ' ')}`) as Error & { status?: number };
            err.status = 400;
            markModelCooldown(model, 45_000, scope);
            throw err;
          }
        }
      } else {
        const err = new Error(`provider_http_400: ${errBody.slice(0, 180).replace(/\s+/g, ' ')}`) as Error & { status?: number };
        err.status = 400;
        markModelCooldown(model, 45_000, scope);
        throw err;
      }
    }

    if (response.status === 429) {
      const errBody = await response.text().catch(() => '');
      const snippet = errBody.slice(0, 220).replace(/\s+/g, ' ');
      const err = new Error(`provider_rate_limited: ${snippet}`) as Error & {
        status?: number;
        dailyQuota?: boolean;
      };
      err.status = 429;
      err.dailyQuota = isDailyQuotaLimit(snippet);
      markModelCooldown(model, err.dailyQuota ? 60_000 : 4_000, scope);
      throw err;
    }
    if (response.status === 402) {
      const errBody = await response.text().catch(() => '');
      const snippet = errBody.slice(0, 180).replace(/\s+/g, ' ');
      const err = new Error(`provider_credits_exhausted: ${snippet}`) as Error & {
        status?: number;
        dailyQuota?: boolean;
      };
      err.status = 402;
      err.dailyQuota = true;
      throw err;
    }
    if (!response.ok) {
      const errBody = await response.text().catch(() => '');
      const snippet = errBody.slice(0, 180).replace(/\s+/g, ' ');
      const err = new Error(`provider_http_${response.status}: ${snippet}`) as Error & { status?: number };
      err.status = response.status >= 500 ? 503 : response.status;
      if (response.status === 404 || response.status >= 500) {
        markModelCooldown(model, 45_000, scope);
      }
      throw err;
    }

    const data = (await response.json()) as {
      model?: string;
      usage?: { completion_tokens_details?: { reasoning_tokens?: number } };
      choices?: Array<{ finish_reason?: string; message?: { content?: unknown } }>;
    };
    const reasoningTokens = data?.usage?.completion_tokens_details?.reasoning_tokens;
    const finishReason = data?.choices?.[0]?.finish_reason;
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
      console.warn(
        `[ai/or] empty content scope=${scope} model=${model} finish=${finishReason ?? 'none'} reasoning_tokens=${reasoningTokens ?? 0}`
      );
      markModelCooldown(model, 20_000, scope);
      const err = new Error('provider_empty_response') as Error & { status?: number };
      err.status = 502;
      throw err;
    }

    clearModelCooldown(model, scope);
    return {
      content,
      modelUsed: typeof data?.model === 'string' && data.model ? data.model : model,
      reasoningTokens,
      finishReason,
    };
  } catch (err) {
    if (timedOut) {
      markModelCooldown(model, 20_000, scope);
    }
    throw err;
  } finally {
    clearTimeout(timer);
    if (options.signal) {
      options.signal.removeEventListener('abort', onExternalAbort);
    }
  }
}

function formatFallbackSummary(stats: {
  attempts: number;
  rateLimitFailures: number;
  timeoutFailures: number;
  unavailableFailures: number;
  validationFailures: number;
}): string {
  const parts: string[] = [];
  if (stats.rateLimitFailures > 0) parts.push(`${stats.rateLimitFailures} rate-limited`);
  if (stats.timeoutFailures > 0) parts.push(`${stats.timeoutFailures} timed out`);
  if (stats.unavailableFailures > 0) parts.push(`${stats.unavailableFailures} unavailable`);
  if (stats.validationFailures > 0) parts.push(`${stats.validationFailures} invalid format`);
  if (stats.attempts <= 0) {
    return 'No free backup models could be reached right now.';
  }
  const detail = parts.length > 0 ? ` (${parts.join(', ')})` : '';
  return `Tried ${stats.attempts} free model${stats.attempts === 1 ? '' : 's'}${detail}.`;
}

function shortModelLabel(model: string): string {
  return model.split('/').pop()?.replace(/:free$/i, '') ?? model;
}

async function callOpenRouterSequential<T>(
  apiKey: string,
  models: string[],
  messages: Array<{ role: 'system' | 'user'; content: unknown }>,
  options: {
    maxTokens?: number;
    perModelTimeoutMs?: number;
    totalBudgetMs?: number;
    maxAttempts?: number;
    jsonMode?: boolean;
    scope?: ModelCooldownScope;
    onProgress?: (evt: Omit<AIProgressPayload, 'elapsedMs'>) => void;
    isAborted?: () => boolean;
  },
  accept: (raw: { content: string; modelUsed: string }) => { ok: true; value: T } | { ok: false; reason: string }
): Promise<
  | { ok: true; value: T; modelUsed: string; attempts: number; fallbacksUsed: number }
  | {
      ok: false;
      attempts: number;
      validationFailures: number;
      rateLimitFailures: number;
      timeoutFailures: number;
      unavailableFailures: number;
      triedModels: string[];
      summary: string;
      dailyQuotaReached: boolean;
      lastUpstreamStatus: number;
    }
> {
  const scope: ModelCooldownScope = options.scope ?? 'text';
  const ordered = orderModelsByHealth(models, scope);
  const deadline = Date.now() + (options.totalBudgetMs ?? 52_000);
  // Walk the full fallback chain by default so instant 429 skips never starve later backups.
  const maxAttempts = Math.max(1, Math.min(ordered.length, options.maxAttempts ?? ordered.length));
  const maxSlowFailures = 3;
  const totalPlanned = maxAttempts;
  let attempts = 0;
  let validationFailures = 0;
  let rateLimitFailures = 0;
  let timeoutFailures = 0;
  let unavailableFailures = 0;
  let slowFailures = 0;
  let dailyQuotaReached = false;
  let lastUpstreamStatus = 503;
  const triedModels: string[] = [];

  const runModel = async (
    model: string,
    totalDisplay: number,
    isRetryPass = false
  ): Promise<{ ok: true; value: T; modelUsed: string } | { ok: false; stopChain?: boolean }> => {
    const remaining = deadline - Date.now();
    if (remaining < 3_500 || options.isAborted?.()) return { ok: false, stopChain: true };
    attempts += 1;
    triedModels.push(model);
    const timeoutMs = Math.min(options.perModelTimeoutMs ?? 14_000, remaining);
    const callStarted = Date.now();

    options.onProgress?.({
      stage: attempts === 1 ? 'trying' : 'fallback',
      model,
      attempt: attempts,
      total: totalDisplay,
      detail: isRetryPass
        ? `Retrying ${shortModelLabel(model)} after brief pause…`
        : attempts === 1
        ? `Trying ${shortModelLabel(model)}…`
        : `Backup ${attempts}/${totalDisplay}: trying ${shortModelLabel(model)}…`,
    });

    try {
      const raw = await callOpenRouter(apiKey, model, messages, {
        maxTokens: options.maxTokens ?? 2800,
        timeoutMs,
        fastReasoning: true,
        jsonMode: options.jsonMode,
        scope,
      });
      options.onProgress?.({
        stage: 'validating',
        model: raw.modelUsed,
        attempt: attempts,
        total: totalDisplay,
        detail: `Validating response from ${shortModelLabel(raw.modelUsed)}…`,
      });
      const check = accept(raw);
      if (check.ok) {
        return { ok: true, value: check.value, modelUsed: raw.modelUsed };
      }
      validationFailures += 1;
      if (Date.now() - callStarted >= 4_500) slowFailures += 1;
      console.warn(`[ai/seq] scope=${scope} model=${model} rejected output (${check.reason})`);
      options.onProgress?.({
        stage: 'fallback',
        model,
        attempt: attempts,
        total: totalDisplay,
        detail: `Output didn't match requested format — switching to next backup…`,
      });
      return { ok: false };
    } catch (err) {
      const elapsed = Date.now() - callStarted;
      const typedErr = err as { status?: number; dailyQuota?: boolean } | null;
      const isTimeout = err instanceof Error && err.name === 'AbortError';
      const reason = isTimeout ? 'timeout' : err instanceof Error ? err.message : 'unknown';

      if (isTimeout) {
        timeoutFailures += 1;
        slowFailures += 1;
        lastUpstreamStatus = 504;
      } else if (typedErr?.status === 429 || typedErr?.status === 402) {
        rateLimitFailures += 1;
        lastUpstreamStatus = 429;
        if (typedErr.dailyQuota || isDailyQuotaLimit(reason)) {
          dailyQuotaReached = true;
          console.warn(`[ai/seq] scope=${scope} daily free quota/credits exhausted; stopping chain.`);
          return { ok: false, stopChain: true };
        }
      } else {
        unavailableFailures += 1;
        if (elapsed >= 4_500) slowFailures += 1;
        lastUpstreamStatus = typedErr?.status && typedErr.status >= 500 ? 503 : lastUpstreamStatus;
      }

      console.warn(`[ai/seq] scope=${scope} model=${model} failed (${elapsed}ms): ${reason}`);
      options.onProgress?.({
        stage: 'fallback',
        model,
        attempt: attempts,
        total: totalDisplay,
        detail: isTimeout
          ? `${shortModelLabel(model)} timed out — switching to next backup…`
          : typedErr?.status === 429
          ? `${shortModelLabel(model)} rate-limited — switching to next backup…`
          : `${shortModelLabel(model)} unavailable — switching to next backup…`,
      });
      return { ok: false };
    }
  };

  for (let i = 0; i < maxAttempts; i++) {
    if (options.isAborted?.()) break;
    if (slowFailures >= maxSlowFailures) break;
    if (deadline - Date.now() < 3_500) break;
    const outcome = await runModel(ordered[i], totalPlanned, false);
    if (outcome.ok) {
      return {
        ok: true,
        value: outcome.value,
        modelUsed: outcome.modelUsed,
        attempts,
        fallbacksUsed: Math.max(0, attempts - 1),
      };
    }
    if (outcome.stopChain) break;
  }

  // Second-pass recovery: if pass 1 hit a transient 429 burst and time remains,
  // pause briefly and retry the top independent providers instead of giving up right away.
  if (
    !dailyQuotaReached &&
    !options.isAborted?.() &&
    rateLimitFailures > 0 &&
    slowFailures < maxSlowFailures &&
    deadline - Date.now() >= 8_000
  ) {
    const retryCandidates = [
      'particle-ai/particle-1:free',
      'openrouter/free',
      'google/gemma-4-26b-a4b-it:free',
    ].filter((m) => ordered.includes(m));
    const uniqueRetries = Array.from(new Set(retryCandidates)).slice(0, 3);
    if (uniqueRetries.length > 0) {
      options.onProgress?.({
        stage: 'fallback',
        model: uniqueRetries[0],
        attempt: attempts,
        total: totalPlanned + uniqueRetries.length,
        detail: `Free models briefly busy — retrying top backups in 2s…`,
      });
      await new Promise((resolve) => setTimeout(resolve, 1_600));
      for (const retryModel of uniqueRetries) {
        if (options.isAborted?.() || slowFailures >= maxSlowFailures || deadline - Date.now() < 4_000) {
          break;
        }
        const retryOutcome = await runModel(retryModel, totalPlanned + uniqueRetries.length, true);
        if (retryOutcome.ok) {
          return {
            ok: true,
            value: retryOutcome.value,
            modelUsed: retryOutcome.modelUsed,
            attempts,
            fallbacksUsed: Math.max(0, attempts - 1),
          };
        }
        if (retryOutcome.stopChain) break;
      }
    }
  }

  const summary = formatFallbackSummary({
    attempts,
    rateLimitFailures,
    timeoutFailures,
    unavailableFailures,
    validationFailures,
  });
  return {
    ok: false,
    attempts,
    validationFailures,
    rateLimitFailures,
    timeoutFailures,
    unavailableFailures,
    triedModels,
    summary,
    dailyQuotaReached,
    lastUpstreamStatus:
      timeoutFailures > 0 && timeoutFailures >= rateLimitFailures
        ? 504
        : rateLimitFailures > 0
        ? 429
        : lastUpstreamStatus,
  };
}

app.get('/api/health', (_req, res) => {
  const geminiKey = getGeminiApiKey();
  const xaiKey = getXaiApiKey();
  const openRouterKey = getOpenRouterApiKey();
  const { textModels, visionModels } = getActiveModelChains();
  const primaryText = geminiKey
    ? GEMINI_MODEL
    : xaiKey
    ? getXaiModel()
    : (textModels[0] ?? DEFAULT_TEXT_FALLBACK_MODELS[0]);
  const primaryVision = geminiKey
    ? GEMINI_MODEL
    : xaiKey
    ? getXaiModel()
    : (visionModels[0] ?? DEFAULT_VISION_FALLBACK_MODELS[0]);
  const extraProviders = (geminiKey && xaiKey ? 1 : 0) + ((geminiKey || xaiKey) && openRouterKey ? textModels.length : 0);
  const fallbackCount = geminiKey || xaiKey ? extraProviders : Math.max(0, textModels.length - 1);
  const aiConfigured = Boolean(geminiKey || xaiKey || openRouterKey);
  const activeProvider = geminiKey
    ? 'gemini'
    : xaiKey
    ? 'xai'
    : openRouterKey
    ? 'openrouter'
    : 'none';
  res.json({
    ok: true,
    api: 'online',
    aiConfigured,
    provider: activeProvider,
    generation: aiConfigured ? 'ready' : 'not_configured',
    vision: aiConfigured ? 'not_checked' : 'not_configured',
    maxFallbackAttempts: textModels.length,
    maxSlowFailures: 3,
    cooldownScope: 'per-modality',
    smtpConfigured: Boolean(
      process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS && process.env.FEEDBACK_TO_EMAIL
    ),
    builtInAiConfigured: aiConfigured,
    builtInAiModel: primaryText,
    builtInFallbackCount: fallbackCount,
    builtInVisionModel: primaryVision,
    geminiConfigured: Boolean(geminiKey),
    xaiConfigured: Boolean(xaiKey),
    openRouterConfigured: Boolean(openRouterKey),
    mongoConfigured: Boolean((process.env.MONGODB_URI || '').trim()),
    adminStorageBackend: (process.env.MONGODB_URI || '').trim() ? 'mongodb-ready' : 'file',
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

  const geminiKey = getGeminiApiKey();
  const xaiKey = getXaiApiKey();
  const apiKey = getOpenRouterApiKey();
  if (!geminiKey && !xaiKey && !apiKey) {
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

  const { system, user } = buildGeneratePrompts(validatedReq.value);
  let validationFailures = 0;
  let rateLimitFailures = 0;
  let lastUpstreamStatus = 503;
  let attempts = 0;

  // Primary: server-side Gemini (fast, structured JSON, reliable across bn/en/ar)
  if (geminiKey) {
    attempts += 1;
    try {
      const first = await callGeminiJson(system, user, 'low');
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
              fallbacksUsed: 0,
            },
          });
          return;
        }
        errors = checked.errors;
      } catch (parseErr) {
        errors = [parseErr instanceof Error ? `Invalid JSON: ${parseErr.message}` : 'Output was not valid JSON.'];
      }
      validationFailures += 1;
      try {
        const second = await callGeminiJson(system, buildRepairPrompt(first.content, errors), 'low');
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
              fallbacksUsed: 0,
            },
          });
          return;
        }
        console.warn(`[ai/generate] gemini repair failed validation (${repairedCheck.errors[0]})`);
      } catch (repairErr) {
        console.warn('[ai/generate] gemini repair error:', repairErr instanceof Error ? repairErr.message : 'unknown');
      }
    } catch (err) {
      const status = (err as { status?: number } | null)?.status;
      if (status === 429) {
        rateLimitFailures += 1;
        lastUpstreamStatus = 429;
      }
      console.warn('[ai/generate] gemini failed:', err instanceof Error ? err.message : 'unknown');
    }
  }

  // Secondary: server-side xAI Grok (when XAI_API_KEY is configured)
  if (xaiKey) {
    attempts += 1;
    try {
      const first = await callXaiChat(
        [
          { role: 'system', content: system },
          { role: 'user', content: user },
        ],
        { maxTokens: 3000, jsonMode: true }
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
              fallbacksUsed: geminiKey ? 1 : 0,
            },
          });
          return;
        }
        errors = checked.errors;
      } catch (parseErr) {
        errors = [parseErr instanceof Error ? `Invalid JSON: ${parseErr.message}` : 'Output was not valid JSON.'];
      }
      validationFailures += 1;
      try {
        const second = await callXaiChat(
          [
            { role: 'system', content: system },
            { role: 'user', content: buildRepairPrompt(first.content, errors) },
          ],
          { maxTokens: 3000, jsonMode: true }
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
              fallbacksUsed: geminiKey ? 1 : 0,
            },
          });
          return;
        }
      } catch (repairErr) {
        console.warn('[ai/generate] xai repair failed:', repairErr instanceof Error ? repairErr.message : 'unknown');
      }
    } catch (err) {
      const status = (err as { status?: number } | null)?.status;
      if (status === 429) {
        rateLimitFailures += 1;
        lastUpstreamStatus = 429;
      }
      console.warn('[ai/generate] xai failed:', err instanceof Error ? err.message : 'unknown');
    }
  }

  const responder = createAIResponder(req, res, startedAt);
  // Fallback: quota-safe sequential fallback across healthy OpenRouter free models
  let fallbackSummary = '';
  let fallbackMeta: Record<string, unknown> = {};
  if (apiKey) {
    const { textModels } = getActiveModelChains();
    const seqResult = await callOpenRouterSequential(
      apiKey,
      textModels,
      [
        { role: 'system', content: system },
        { role: 'user', content: user },
      ],
      {
        maxTokens: 2800,
        perModelTimeoutMs: 14_000,
        totalBudgetMs: Math.max(10_000, 54_000 - (Date.now() - startedAt)),
        jsonMode: true,
        scope: 'text',
        onProgress: responder.emit,
        isAborted: responder.isClosed,
      },
      (raw) => {
        try {
          const parsed = extractJsonObjectFromText(raw.content);
          const checked = validateGeneratedPaper(parsed, validatedReq.value);
          if (checked.ok) return { ok: true, value: checked.paper };
          return { ok: false, reason: checked.errors[0] || 'validation failed' };
        } catch (parseErr) {
          return {
            ok: false,
            reason: parseErr instanceof Error ? `Invalid JSON: ${parseErr.message}` : 'Invalid JSON',
          };
        }
      }
    );

    attempts += seqResult.attempts;
    if (seqResult.ok) {
      responder.finish(200, {
        paper: seqResult.value,
        meta: {
          model: seqResult.modelUsed,
          repaired: false,
          latencyMs: Date.now() - startedAt,
          attempts,
          fallbacksUsed: seqResult.fallbacksUsed + (geminiKey ? 1 : 0),
        },
      });
      return;
    }
    if (seqResult.dailyQuotaReached) {
      responder.finish(429, {
        error: 'daily_quota_reached',
        message: 'Today’s built-in free AI daily quota is used up. You can add your own free API key in Settings or try again tomorrow.',
        retryable: false,
      });
      return;
    }
    validationFailures += seqResult.validationFailures;
    rateLimitFailures += seqResult.rateLimitFailures;
    lastUpstreamStatus = seqResult.lastUpstreamStatus;
    fallbackSummary = seqResult.summary;
    fallbackMeta = {
      attempts,
      rateLimitedCount: seqResult.rateLimitFailures,
      timedOutCount: seqResult.timeoutFailures,
      unavailableCount: seqResult.unavailableFailures,
      validationCount: seqResult.validationFailures,
      triedModels: seqResult.triedModels,
    };
  }

  if (validationFailures > 0 && rateLimitFailures < validationFailures) {
    responder.finish(422, {
      error: 'generation_failed',
      message: `${fallbackSummary ? `${fallbackSummary} ` : ''}Could not format the AI response cleanly. Try fewer questions or tap Try Again.`,
      meta: fallbackMeta,
      retryable: true,
    });
    return;
  }

  responder.finish(lastUpstreamStatus, {
    error: 'provider_busy',
    message: fallbackSummary
      ? `Free AI backups are busy right now. ${fallbackSummary} Please tap Try Again in a moment.`
      : 'The free AI service is busy or slow right now. Please tap Try Again in a moment.',
    meta: fallbackMeta,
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

  const geminiKey = getGeminiApiKey();
  const xaiKey = getXaiApiKey();
  const apiKey = getOpenRouterApiKey();
  if (!geminiKey && !xaiKey && !apiKey) {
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
    { "kind": "fill", "text": "Sentence with ___ blank", "wordBank": ["optional", "clue", "box"], "marks": 1, "answerText": "answer" },
    { "kind": "short", "text": "Short question", "marks": 2, "answerText": "sample answer" },
    { "kind": "cq", "text": "Stem / Uddipok", "marks": 10, "parts": [{"label":"ক","text":"...","marks":1},{"label":"খ","text":"...","marks":2},{"label":"গ","text":"...","marks":3},{"label":"ঘ","text":"...","marks":4}] }
  ]
}
Other allowed kinds only when requested: "section", "group" (with subItems, optional wordList, wordListBoxed, wordBank, subCols), "passage" (passageTitle, passageBody), "table" (tableHeaders, tableRows), "grid" (gridMode, gridCols, gridRows, gridCells), "drawing" (drawings), "writing" (boxCount, boxRows).
Target language: ${langLabel}.
Context: ${modeNote}
Rules:
- Put the 4 real answer choices directly inside "options" (never put placeholder "A","B","C","D").
- Omit "statements" and "statementPrompt" on ordinary MCQs; ONLY include them if the teacher asks for multi-statement (বহুপদী i, ii, iii) MCQs.
- Every MCQ must have exactly 4 non-empty options and a valid 0-based answerIndex.
- Whenever a fill/group mentions a Word Box, Clues Box, or Preposition Box, ALWAYS populate "wordBank" as a string array (e.g. ["2 × in", "of × 3", "on", "from", "with", "to", "about"]).
- NEVER repeat duplicate instructions inside the same question (do NOT emit both "Fill in each blank with a suitable word from the box" AND "Choose the correct word from the box").
- Preserve Arabic harakat/tashkeel clearly when Arabic words or verses are requested.
- Wrap every LaTeX math expression in single dollar signs, e.g. $\\\\frac{1}{2}$ (never bare \\\\frac).
- Keep output concise and strictly valid JSON. Avoid duplicate questions.

Teacher request:
${instruction}`;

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

  let attempts = 0;
  let parseFailures = 0;
  let rateLimitFailures = 0;
  let lastUpstreamStatus = 503;

  // Primary: server-side Gemini (fast, structured JSON)
  if (geminiKey) {
    attempts += 1;
    try {
      const result = await callGeminiJson(systemPrompt, userPrompt, 'low');
      try {
        const parsed = extractJsonObjectFromText(result.content) as Record<string, unknown>;
        const sanitized = parsed && typeof parsed === 'object' ? sanitizeRawQuestions(parsed) : null;
        if (sanitized) {
          res.json({
            questionsRaw: sanitized,
            meta: {
              model: result.modelUsed,
              attempts,
              fallbacksUsed: 0,
              latencyMs: Date.now() - startedAt,
            },
          });
          return;
        }
        parseFailures += 1;
      } catch (parseErr) {
        parseFailures += 1;
        console.warn('[ai/prompt] gemini invalid JSON:', parseErr instanceof Error ? parseErr.message : 'parse error');
      }
    } catch (err) {
      const status = (err as { status?: number } | null)?.status;
      if (status === 429) {
        rateLimitFailures += 1;
        lastUpstreamStatus = 429;
      }
      console.warn('[ai/prompt] gemini failed:', err instanceof Error ? err.message : 'unknown');
    }
  }

  // Secondary: server-side xAI Grok (when XAI_API_KEY is configured)
  if (xaiKey) {
    attempts += 1;
    try {
      const result = await callXaiChat(
        [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userPrompt },
        ],
        { maxTokens: 3000, jsonMode: true }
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
              fallbacksUsed: geminiKey ? 1 : 0,
              latencyMs: Date.now() - startedAt,
            },
          });
          return;
        }
        parseFailures += 1;
      } catch (parseErr) {
        parseFailures += 1;
        console.warn('[ai/prompt] xai invalid JSON:', parseErr instanceof Error ? parseErr.message : 'parse error');
      }
    } catch (err) {
      const status = (err as { status?: number } | null)?.status;
      if (status === 429) {
        rateLimitFailures += 1;
        lastUpstreamStatus = 429;
      }
      console.warn('[ai/prompt] xai failed:', err instanceof Error ? err.message : 'unknown');
    }
  }

  const responder = createAIResponder(req, res, startedAt);
  // Fallback: quota-safe sequential fallback across healthy OpenRouter free models
  let fallbackSummary = '';
  let fallbackMeta: Record<string, unknown> = {};
  if (apiKey) {
    const seqResult = await callOpenRouterSequential(
      apiKey,
      textModels,
      [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userPrompt },
      ],
      {
        maxTokens: 2800,
        perModelTimeoutMs: 13_000,
        totalBudgetMs: Math.max(10_000, 54_000 - (Date.now() - startedAt)),
        jsonMode: true,
        scope: 'text',
        onProgress: responder.emit,
        isAborted: responder.isClosed,
      },
      (raw) => {
        try {
          const parsed = extractJsonObjectFromText(raw.content) as Record<string, unknown>;
          const sanitized = parsed && typeof parsed === 'object' ? sanitizeRawQuestions(parsed) : null;
          if (sanitized) return { ok: true, value: sanitized };
          return { ok: false, reason: 'empty/non-array questions' };
        } catch (parseErr) {
          return {
            ok: false,
            reason: parseErr instanceof Error ? parseErr.message : 'parse error',
          };
        }
      }
    );

    attempts += seqResult.attempts;
    if (seqResult.ok) {
      responder.finish(200, {
        questionsRaw: seqResult.value,
        meta: {
          model: seqResult.modelUsed,
          attempts,
          fallbacksUsed: seqResult.fallbacksUsed + (geminiKey ? 1 : 0),
          latencyMs: Date.now() - startedAt,
        },
      });
      return;
    }
    if (seqResult.dailyQuotaReached) {
      responder.finish(429, {
        error: 'daily_quota_reached',
        message: 'Today’s built-in free AI daily quota is used up. You can add your own free API key in Settings or try again tomorrow.',
        retryable: false,
      });
      return;
    }
    parseFailures += seqResult.validationFailures;
    rateLimitFailures += seqResult.rateLimitFailures;
    lastUpstreamStatus = seqResult.lastUpstreamStatus;
    fallbackSummary = seqResult.summary;
    fallbackMeta = {
      attempts,
      rateLimitedCount: seqResult.rateLimitFailures,
      timedOutCount: seqResult.timeoutFailures,
      unavailableCount: seqResult.unavailableFailures,
      validationCount: seqResult.validationFailures,
      triedModels: seqResult.triedModels,
    };
  }

  if (parseFailures > 0 && rateLimitFailures < parseFailures) {
    responder.finish(422, {
      error: 'generation_failed',
      message: `${fallbackSummary ? `${fallbackSummary} ` : ''}Could not format the AI response cleanly. Try fewer questions or tap Try Again.`,
      meta: fallbackMeta,
      retryable: true,
    });
    return;
  }

  responder.finish(lastUpstreamStatus, {
    error: 'provider_busy',
    message: fallbackSummary
      ? `Free AI backups are busy right now. ${fallbackSummary} Please tap Try Again in a moment.`
      : 'The free AI service is busy or slow right now. Please tap Try Again in a moment.',
    meta: fallbackMeta,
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

  const geminiKey = getGeminiApiKey();
  const xaiKey = getXaiApiKey();
  const apiKey = getOpenRouterApiKey();
  if (!geminiKey && !xaiKey && !apiKey) {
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

  const mimeType = match[1];
  const cleanBase64 = match[2].replace(/\s+/g, '');
  const normalizedDataUrl = `data:${mimeType};base64,${cleanBase64}`;
  const decodedBytes = Math.floor((cleanBase64.length * 3) / 4);
  if (decodedBytes > MAX_OCR_BYTES) {
    res.status(413).json({
      error: 'image_too_large',
      message: 'Photo must be under 5 MB. Try cropping or selecting a smaller image.',
      retryable: false,
    });
    return;
  }

  const langLabel = lang === 'bn' ? 'Bangla' : lang === 'ar' ? 'Arabic' : 'English';
  const prompt = `Carefully transcribe all readable text from this textbook or question photo in ${langLabel}. Keep headings, numbers, and any math equations (using $LaTeX$). If the image has no readable text, reply with an empty string. Output plain text only — no commentary, no reasoning, and no markdown fences.`;

  // Primary: server-side Gemini multimodal OCR
  if (geminiKey) {
    try {
      const result = await callGeminiVision(mimeType, cleanBase64, prompt);
      const text = sanitizeOcrOutput(result.content);
      const blurry = isBlurryOCRText(text);
      res.json({
        text,
        blurry,
        meta: {
          model: result.modelUsed,
          latencyMs: Date.now() - startedAt,
          attempts: 1,
          fallbacksUsed: 0,
        },
      });
      return;
    } catch (err) {
      console.warn('[ai/vision] gemini failed:', err instanceof Error ? err.message : 'unknown');
    }
  }

  // Secondary: server-side xAI Grok vision OCR (when XAI_API_KEY is configured)
  if (xaiKey) {
    try {
      const result = await callXaiChat(
        [
          {
            role: 'user',
            content: [
              { type: 'text', text: prompt },
              { type: 'image_url', image_url: { url: normalizedDataUrl } },
            ],
          },
        ],
        { maxTokens: 1800, timeoutMs: 25_000 }
      );
      const text = sanitizeOcrOutput(result.content);
      const blurry = isBlurryOCRText(text);
      res.json({
        text,
        blurry,
        meta: {
          model: result.modelUsed,
          latencyMs: Date.now() - startedAt,
          attempts: geminiKey ? 2 : 1,
          fallbacksUsed: geminiKey ? 1 : 0,
        },
      });
      return;
    } catch (err) {
      console.warn('[ai/vision] xai failed:', err instanceof Error ? err.message : 'unknown');
    }
  }

  // Fallback: OpenRouter free vision models
  if (!apiKey) {
    res.status(503).json({
      error: 'provider_busy',
      message: 'The photo reader is busy right now. Please tap Try Again in a moment.',
      retryable: true,
    });
    return;
  }

  const responder = createAIResponder(req, res, startedAt);
  const { visionModels } = getActiveModelChains();
  const seqResult = await callOpenRouterSequential(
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
    {
      maxTokens: 1500,
      perModelTimeoutMs: 14_000,
      totalBudgetMs: 48_000,
      scope: 'vision',
      onProgress: responder.emit,
      isAborted: responder.isClosed,
    },
    (raw) => ({ ok: true, value: sanitizeOcrOutput(raw.content) })
  );

  if (seqResult.ok) {
    const text = seqResult.value;
    const blurry = isBlurryOCRText(text);
    responder.finish(200, {
      text,
      blurry,
      meta: {
        model: seqResult.modelUsed,
        latencyMs: Date.now() - startedAt,
        attempts: seqResult.attempts + (geminiKey ? 1 : 0),
        fallbacksUsed: seqResult.fallbacksUsed + (geminiKey ? 1 : 0),
      },
    });
    return;
  }

  if (seqResult.dailyQuotaReached) {
    responder.finish(429, {
      error: 'daily_quota_reached',
      message: 'Today’s built-in free daily photo-reading quota is used up. You can add your own free API key in Settings or try again tomorrow.',
      retryable: false,
    });
    return;
  }

  console.warn('[ai/vision] All vision models failed:', seqResult.summary);
  responder.finish(seqResult.lastUpstreamStatus, {
    error: 'provider_busy',
    message: `The photo reader is busy right now. ${seqResult.summary} Please tap Try Again in a moment.`,
    meta: {
      attempts: seqResult.attempts,
      rateLimitedCount: seqResult.rateLimitFailures,
      timedOutCount: seqResult.timeoutFailures,
      unavailableCount: seqResult.unavailableFailures,
      triedModels: seqResult.triedModels,
    },
    retryable: true,
  });
});

app.post('/api/ai/vision-multi', express.json({ limit: '25mb' }), async (req, res) => {
  const startedAt = Date.now();
  const ip = req.ip || req.socket.remoteAddress || 'unknown';
  if (!checkAiRateLimit(ip)) {
    res.status(429).json({
      error: 'rate_limited',
      message: 'Too many photo requests. Please wait a minute and try again.',
      retryable: true,
    });
    return;
  }

  const geminiKey = getGeminiApiKey();
  const xaiKey = getXaiApiKey();
  const apiKey = getOpenRouterApiKey();
  if (!geminiKey && !xaiKey && !apiKey) {
    res.status(503).json({
      error: 'ai_not_configured',
      message: 'Built-in multi-photo AI helper is not configured yet.',
      retryable: false,
    });
    return;
  }

  const body = (req.body ?? {}) as Record<string, unknown>;
  const rawImages = Array.isArray(body.images) ? body.images : [];
  if (rawImages.length < 1 || rawImages.length > 6) {
    res.status(400).json({
      error: 'invalid_request',
      message: 'Please attach between 1 and 6 photos.',
      retryable: false,
    });
    return;
  }

  const MAX_TOTAL_MULTI_BYTES = 16 * 1024 * 1024;
  let totalDecodedBytes = 0;
  const parsedImages: Array<{ mimeType: string; data: string; dataUrl: string }> = [];
  for (let i = 0; i < rawImages.length; i++) {
    const raw = typeof rawImages[i] === 'string' ? rawImages[i] : '';
    const match = raw.match(/^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=\s]+)$/);
    if (!match) {
      res.status(400).json({
        error: 'invalid_request',
        message: `Photo #${i + 1} must be a valid JPEG, PNG, or WebP image.`,
        retryable: false,
      });
      return;
    }
    const mimeType = match[1];
    const cleanBase64 = match[2].replace(/\s+/g, '');
    const decodedBytes = Math.floor((cleanBase64.length * 3) / 4);
    if (decodedBytes > MAX_OCR_BYTES) {
      res.status(413).json({
        error: 'invalid_request',
        message: `Photo #${i + 1} must be under 5 MB.`,
        retryable: false,
      });
      return;
    }
    totalDecodedBytes += decodedBytes;
    if (totalDecodedBytes > MAX_TOTAL_MULTI_BYTES) {
      res.status(413).json({
        error: 'invalid_request',
        message: 'Total photo size exceeds 16 MB. Remove a photo or upload smaller images.',
        retryable: false,
      });
      return;
    }
    parsedImages.push({
      mimeType,
      data: cleanBase64,
      dataUrl: `data:${mimeType};base64,${cleanBase64}`,
    });
  }

  const lang = body.language === 'bn' || body.language === 'ar' || body.language === 'en' ? body.language : 'en';
  const mode = body.mode === 'recreate' ? 'recreate' : body.mode === 'adapt' ? 'adapt' : 'generate';
  const paperPurpose = body.paperPurpose === 'write-on-sheet' ? 'write-on-sheet' : 'question-paper';
  const rawCount = Number(body.questionCount);
  const questionCount = Number.isFinite(rawCount) ? Math.max(1, Math.min(40, Math.round(rawCount))) : 10;
  const className = typeof body.className === 'string' ? body.className.trim().slice(0, 64) : '';
  const subject = typeof body.subject === 'string' ? body.subject.trim().slice(0, 64) : '';
  const presetDirective = typeof body.presetDirective === 'string' ? body.presetDirective.trim().slice(0, 1500) : '';
  const customPrompt = typeof body.customPrompt === 'string' ? body.customPrompt.trim().slice(0, 1500) : '';

  const langLabel =
    lang === 'bn'
      ? 'Bangla (বাংলা)'
      : lang === 'ar'
      ? 'Arabic (العربية with clear harakat/tashkeel where appropriate)'
      : 'English';

  const systemPrompt = [
    'You are an expert Bangladeshi school and madrasa exam setter analyzing multiple textbook/question-sheet photos together.',
    'Output strictly valid JSON only — no prose, no commentary, no thinking tags, no markdown fences.',
    'Always double-escape LaTeX backslashes in JSON strings (e.g. \\\\frac, \\\\times, \\\\sqrt).',
    paperPurpose === 'write-on-sheet'
      ? 'Write-on worksheet mode: students write directly on the printed sheet.'
      : 'Question paper mode: students write answers on a separate answer script (খাতা) or OMR sheet.',
    presetDirective ? `Exam Format Preset Rules: ${presetDirective}` : '',
  ]
    .filter(Boolean)
    .join('\n');

  const taskLine =
    mode === 'recreate'
      ? `Carefully read ALL ${parsedImages.length} photo(s) in order and RECREATE every visible section, passage, question, sub-part, option, matching table, word box ("wordBank"), and mark faithfully as structured editable JSON. Preserve Arabic harakat and math equations ($LaTeX$). If a word is unclear, write "[??]" instead of guessing silently. Do NOT invent extra questions that are not shown.`
      : mode === 'adapt'
      ? `Carefully read ALL ${parsedImages.length} photo(s) to preserve the EXACT structure, difficulty, syllabus topics, and marks distribution, BUT ADAPT the questions with fresh wording, varied examples, and changed numerical values so teachers get a parallel/alternate exam version.`
      : `Carefully read ALL ${parsedImages.length} textbook/chapter photo(s) together as one unified source and generate approximately ${questionCount} high-quality, accurate exam questions grounded ONLY in the content shown across these photos. Mix appropriate question types (MCQ with 4 options, fill-in-blanks with "wordBank" when a word box helps, short questions, CQ with sub-parts, or matching tables) suited for ${className || 'the shown class'} ${subject || ''}.`;

  const userPrompt = `${taskLine}
${customPrompt ? `\nTeacher extra instructions: ${customPrompt}\n` : ''}
Target language: ${langLabel}.

Return ONLY valid JSON matching:
{
  "questions": [
    { "kind": "section", "text": "Section title", "subtitle": "optional", "marks": 0 },
    { "kind": "mcq", "text": "Question prompt (use $LaTeX$ for math)", "statements": ["optional i)", "optional ii)", "optional iii)"], "statementPrompt": "optional", "marks": 1, "options": ["Choice 1", "Choice 2", "Choice 3", "Choice 4"], "answerIndex": 0 },
    { "kind": "fill", "text": "Sentence with ___ blank", "wordBank": ["optional", "clue", "box"], "marks": 1, "answerText": "answer" },
    { "kind": "short", "text": "Short question", "marks": 2, "answerText": "sample answer" },
    { "kind": "cq", "text": "Stem / Uddipok", "marks": 10, "parts": [{"label":"ক","text":"...","marks":1},{"label":"খ","text":"...","marks":2},{"label":"গ","text":"...","marks":3},{"label":"ঘ","text":"...","marks":4}] },
    { "kind": "group", "text": "Group prompt", "choiceNote": "optional", "wordList": "optional", "wordListBoxed": false, "wordBank": ["optional", "boxed", "words"], "subCols": 1, "subItems": [{"text":"...","marks":1}], "marks": 5 },
    { "kind": "passage", "text": "Read the passage and answer:", "passageTitle": "", "passageBody": "...", "marks": 0 },
    { "kind": "table", "text": "Match Column A with Column B", "tableHeaders": ["Column A","Column B"], "tableRows": [["a","b"]], "marks": 5 }
  ]
}
Rules:
- Put 4 real answer choices in "options" (never placeholder "A","B","C","D") and valid 0-based "answerIndex" for every MCQ.
- Omit "statements" and "statementPrompt" on regular MCQs; include them only for multi-statement (i, ii, iii) MCQs.
- Whenever a fill/group references a Word Box, Clues Box, or Preposition Box, ALWAYS populate "wordBank" as a string array (e.g. ["2 × in","of × 3","on","from"]).
- NEVER repeat duplicate instruction sentences inside one item.
- Keep Arabic harakat/tashkeel intact when present.
- Wrap math expressions in single dollar signs ($...$).`;

  const sanitizeMulti = (rawObj: Record<string, unknown>): { questions: Record<string, unknown>[] } | null => {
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
        copy.kind = String(copy.kind || copy.type || 'short').toLowerCase();
        if (copy.kind === 'mcq') {
          const stmts = Array.isArray(copy.statements) ? copy.statements.map((s) => String(s ?? '').trim()).filter(Boolean) : [];
          if (stmts.length === 0) {
            delete copy.statements;
            delete copy.statementPrompt;
          }
        }
        return copy;
      });
    return cleaned.length > 0 ? { questions: cleaned } : null;
  };

  let attempts = 0;
  let parseFailures = 0;
  let lastUpstreamStatus = 503;

  // Primary: server-side Gemini multimodal analysis
  if (geminiKey) {
    attempts += 1;
    try {
      const result = await callGeminiMultiVision(
        parsedImages.map((img) => ({ mimeType: img.mimeType, data: img.data })),
        systemPrompt,
        userPrompt
      );
      let firstErr = '';
      try {
        const parsed = extractJsonObjectFromText(result.content) as Record<string, unknown>;
        const sanitized = parsed && typeof parsed === 'object' ? sanitizeMulti(parsed) : null;
        if (sanitized) {
          res.json({
            questionsRaw: sanitized,
            meta: {
              model: result.modelUsed,
              imageCount: parsedImages.length,
              mode,
              repaired: false,
              latencyMs: Date.now() - startedAt,
              attempts,
            },
          });
          return;
        }
        firstErr = 'Missing non-empty "questions" array.';
      } catch (err) {
        firstErr = err instanceof Error ? err.message : 'Invalid JSON';
      }
      parseFailures += 1;
      // Single repair pass
      try {
        const repaired = await callGeminiJson(
          systemPrompt,
          `Fix ONLY the JSON formatting error (${firstErr}) and return valid JSON matching the exact schema:\n\n${result.content.slice(0, 12000)}`,
          'low'
        );
        const parsed2 = extractJsonObjectFromText(repaired.content) as Record<string, unknown>;
        const sanitized2 = parsed2 && typeof parsed2 === 'object' ? sanitizeMulti(parsed2) : null;
        if (sanitized2) {
          res.json({
            questionsRaw: sanitized2,
            meta: {
              model: repaired.modelUsed,
              imageCount: parsedImages.length,
              mode,
              repaired: true,
              latencyMs: Date.now() - startedAt,
              attempts,
            },
          });
          return;
        }
      } catch (repairErr) {
        console.warn('[ai/vision-multi] gemini repair failed:', repairErr instanceof Error ? repairErr.message : 'unknown');
      }
    } catch (err) {
      const status = (err as { status?: number } | null)?.status;
      if (status === 429) lastUpstreamStatus = 429;
      console.warn('[ai/vision-multi] gemini failed:', err instanceof Error ? err.message : 'unknown');
    }
  }

  // Secondary: xAI vision (when configured)
  if (xaiKey) {
    attempts += 1;
    try {
      const result = await callXaiChat(
        [
          { role: 'system', content: systemPrompt },
          {
            role: 'user',
            content: [
              ...parsedImages.map((img) => ({ type: 'image_url', image_url: { url: img.dataUrl } })),
              { type: 'text', text: userPrompt },
            ],
          },
        ],
        { maxTokens: 4000, timeoutMs: 40_000, jsonMode: true }
      );
      const parsed = extractJsonObjectFromText(result.content) as Record<string, unknown>;
      const sanitized = parsed && typeof parsed === 'object' ? sanitizeMulti(parsed) : null;
      if (sanitized) {
        res.json({
          questionsRaw: sanitized,
          meta: {
            model: result.modelUsed,
            imageCount: parsedImages.length,
            mode,
            repaired: false,
            latencyMs: Date.now() - startedAt,
            attempts,
          },
        });
        return;
      }
      parseFailures += 1;
    } catch (err) {
      console.warn('[ai/vision-multi] xai failed:', err instanceof Error ? err.message : 'unknown');
    }
  }

  // Fallback: OpenRouter vision models
  if (apiKey) {
    const responder = createAIResponder(req, res, startedAt);
    const { visionModels } = getActiveModelChains();
    const seqResult = await callOpenRouterSequential(
      apiKey,
      visionModels,
      [
        { role: 'system', content: systemPrompt },
        {
          role: 'user',
          content: [
            ...parsedImages.map((img) => ({ type: 'image_url', image_url: { url: img.dataUrl } })),
            { type: 'text', text: userPrompt },
          ],
        },
      ],
      {
        maxTokens: 3200,
        perModelTimeoutMs: 20_000,
        totalBudgetMs: 55_000,
        jsonMode: true,
        scope: 'vision',
        onProgress: responder.emit,
        isAborted: responder.isClosed,
      },
      (raw) => {
        try {
          const parsed = extractJsonObjectFromText(raw.content) as Record<string, unknown>;
          const sanitized = parsed && typeof parsed === 'object' ? sanitizeMulti(parsed) : null;
          if (sanitized) return { ok: true, value: sanitized };
          return { ok: false, reason: 'empty/invalid questions array' };
        } catch (err) {
          return { ok: false, reason: err instanceof Error ? err.message : 'parse error' };
        }
      }
    );

    if (seqResult.ok) {
      responder.finish(200, {
        questionsRaw: seqResult.value,
        meta: {
          model: seqResult.modelUsed,
          imageCount: parsedImages.length,
          mode,
          repaired: false,
          latencyMs: Date.now() - startedAt,
          attempts: attempts + seqResult.attempts,
        },
      });
      return;
    }
    if (seqResult.dailyQuotaReached) {
      responder.finish(429, {
        error: 'daily_quota_reached',
        message: 'Today’s built-in free AI daily quota is used up. Please add your own key in Settings or try again tomorrow.',
        retryable: false,
      });
      return;
    }
    lastUpstreamStatus = seqResult.lastUpstreamStatus;
    parseFailures += seqResult.validationFailures;
    responder.finish(parseFailures > 0 ? 422 : lastUpstreamStatus, {
      error: parseFailures > 0 ? 'generation_failed' : 'provider_busy',
      message:
        parseFailures > 0
          ? 'Could not turn these photos into clean questions. Try fewer or clearer photos and tap Try Again.'
          : `The multi-photo AI service is busy right now. ${seqResult.summary} Please tap Try Again.`,
      retryable: true,
    });
    return;
  }

  res.status(parseFailures > 0 ? 422 : lastUpstreamStatus).json({
    error: parseFailures > 0 ? 'generation_failed' : 'provider_busy',
    message:
      parseFailures > 0
        ? 'Could not turn these photos into clean questions. Try fewer or clearer photos and tap Try Again.'
        : 'The multi-photo AI service is busy right now. Please tap Try Again in a moment.',
    retryable: true,
  });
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

    // Best-effort ticket save so SMTP email still sends even on read-only hosting
    const nowIso = new Date().toISOString();
    const ticketId = `t_${crypto.randomBytes(8).toString('hex')}`;
    let ticketCode = `TKT-${Date.now().toString(36).toUpperCase().slice(-5)}`;
    let ticketSaved = false;

    const paperSettings =
      diagnostics && diagnostics.paperSettings && typeof diagnostics.paperSettings === 'object'
        ? (diagnostics.paperSettings as Record<string, unknown>)
        : null;

    try {
      const store = readAdminStore();
      const rawIdem =
        typeof req.body?.idempotencyKey === 'string'
          ? req.body.idempotencyKey.trim().slice(0, 80)
          : '';
      if (rawIdem) {
        const existing = store.tickets.find((t) => t.idempotencyKey === rawIdem);
        if (existing) {
          res.status(200).json({
            ok: true,
            ticketId: existing.id,
            ticketCode: existing.ticketCode,
            saved: true,
            duplicate: true,
          });
          return;
        }
      }
      ticketCode = `TKT-${store.nextTicketSeq}`;
      store.nextTicketSeq += 1;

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
        incomingSeq: 1,
        readThroughSeq: 0,
        version: 1,
        ...(rawIdem ? { idempotencyKey: rawIdem } : {}),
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
      ticketSaved = true;
    } catch (storeErr) {
      console.warn('[feedback] Could not write ticket store; continuing with SMTP email:', storeErr instanceof Error ? storeErr.message : 'unknown error');
    }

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

        if (ticketSaved) {
          try {
            const latestStore = readAdminStore();
            const saved = latestStore.tickets.find((t) => t.id === ticketId);
            if (saved) {
              saved.smtpSent = true;
              writeAdminStore(latestStore);
            }
          } catch {
            // Non-fatal
          }
        }
      } catch (mailErr) {
        const code = (mailErr as { code?: string; responseCode?: number } | null)?.code;
        const responseCode = (mailErr as { responseCode?: number } | null)?.responseCode;
        if (code === 'EAUTH' || responseCode === 535) {
          console.warn('[feedback] SMTP authentication rejected.');
        } else {
          console.warn(
            '[feedback] Could not deliver email:',
            mailErr instanceof Error ? mailErr.message : 'unknown error'
          );
        }
      }
    }

    if (!ticketSaved && !smtpSent) {
      res.status(500).json({
        ok: false,
        error: 'Could not save or email feedback right now. Please try again later or copy your message.',
      });
      return;
    }

    res.json({ ok: true, sent: smtpSent, ticketSaved, ticketCode });
  } catch (err) {
    console.warn('[feedback] Unexpected error:', err instanceof Error ? err.message : 'unknown error');
    res.status(500).json({
      ok: false,
      error: 'Could not save feedback right now. Please try again later or copy your message.',
    });
  }
});

// Admin Auth & Console APIs
app.use('/api/admin', (_req, res, next) => {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('Expires', '0');
  next();
});

app.get('/api/admin/status', (req, res) => {
  try {
    const store = readAdminStore();
    const { envLocked, hasClaimedPassword, claimDisabled } = getAdminAuthMode(store);
    const token = extractBearerToken(req);
    const exp = token ? adminSessions.get(token) : undefined;
    const authenticated = Boolean(exp && exp > Date.now());
    res.json({
      ok: true,
      envLocked,
      hasClaimedPassword,
      needsSetup: !envLocked && !hasClaimedPassword && !claimDisabled,
      claimDisabled,
      authenticated,
    });
  } catch (err) {
    console.error('[admin/status] error:', err);
    res.status(500).json({ ok: false, error: 'Admin status check failed on the server.' });
  }
});

app.post('/api/admin/claim', (req, res) => {
  const ip = req.ip || req.socket.remoteAddress || 'unknown';
  if (!checkAdminLoginRateLimit(ip)) {
    res.status(429).json({ ok: false, error: 'Too many attempts. Please wait a few minutes.' });
    return;
  }

  const store = readAdminStore();
  const { envLocked, hasClaimedPassword, claimDisabled } = getAdminAuthMode(store);
  if (claimDisabled) {
    res.status(403).json({
      ok: false,
      error: 'Set ADMIN_PASSCODE in the server environment before opening Admin Console in production.',
    });
    return;
  }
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
    geminiConfigured: Boolean(getGeminiApiKey()),
    xaiConfigured: Boolean(getXaiApiKey()),
    xaiModel: getXaiModel(),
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

function getTicketIncomingSeq(t: ReportTicket): number {
  return typeof t.incomingSeq === 'number' && Number.isFinite(t.incomingSeq) && t.incomingSeq > 0
    ? Math.floor(t.incomingSeq)
    : 1;
}

function getTicketReadSeq(t: ReportTicket): number {
  if (typeof t.readThroughSeq === 'number' && Number.isFinite(t.readThroughSeq) && t.readThroughSeq >= 0) {
    return Math.floor(t.readThroughSeq);
  }
  return t.status === 'solved' ? getTicketIncomingSeq(t) : 0;
}

function isTicketUnread(t: ReportTicket): boolean {
  return getTicketReadSeq(t) < getTicketIncomingSeq(t);
}

app.get('/api/admin/tickets/summary', requireAdmin, (_req, res) => {
  const store = readAdminStore();
  let open = 0;
  let inProgress = 0;
  let solved = 0;
  let unread = 0;
  for (const t of store.tickets) {
    if (t.status === 'open') open += 1;
    else if (t.status === 'in_progress') inProgress += 1;
    else if (t.status === 'solved') solved += 1;
    if (isTicketUnread(t)) unread += 1;
  }
  res.json({
    ok: true,
    summary: {
      unread,
      unresolved: open + inProgress,
      open,
      inProgress,
      solved,
      asOf: new Date().toISOString(),
    },
  });
});

app.get('/api/admin/tickets', requireAdmin, (req, res) => {
  const store = readAdminStore();
  const statusFilter = typeof req.query.status === 'string' ? req.query.status : 'all';
  const counts = {
    all: store.tickets.length,
    open: 0,
    in_progress: 0,
    solved: 0,
    unread: 0,
  };
  for (const t of store.tickets) {
    if (t.status === 'open') counts.open += 1;
    else if (t.status === 'in_progress') counts.in_progress += 1;
    else if (t.status === 'solved') counts.solved += 1;
    if (isTicketUnread(t)) counts.unread += 1;
  }

  const baseList =
    statusFilter === 'open' || statusFilter === 'in_progress' || statusFilter === 'solved'
      ? store.tickets.filter((t) => t.status === statusFilter)
      : statusFilter === 'unread'
      ? store.tickets.filter((t) => isTicketUnread(t))
      : store.tickets;

  const enriched = baseList.map((t) => ({
    ...t,
    incomingSeq: getTicketIncomingSeq(t),
    readThroughSeq: getTicketReadSeq(t),
    version: typeof t.version === 'number' && Number.isFinite(t.version) ? t.version : 1,
    unread: isTicketUnread(t),
  }));

  res.json({
    ok: true,
    tickets: enriched,
    counts,
  });
});

app.post('/api/admin/tickets/:id/read', requireAdmin, (req, res) => {
  const id = String(req.params.id || '');
  const store = readAdminStore();
  const ticket = store.tickets.find((t) => t.id === id);
  if (!ticket) {
    res.status(404).json({ ok: false, error: 'Ticket not found.' });
    return;
  }
  const incomingSeq = getTicketIncomingSeq(ticket);
  const currentRead = getTicketReadSeq(ticket);
  const rawObserved = req.body?.observedSeq;
  const observedSeq =
    typeof rawObserved === 'number' && Number.isFinite(rawObserved)
      ? Math.max(0, Math.min(incomingSeq, Math.floor(rawObserved)))
      : incomingSeq;
  // Atomic monotonic watermark: never roll back or mark unseen future events read
  ticket.incomingSeq = incomingSeq;
  ticket.readThroughSeq = Math.max(currentRead, observedSeq);
  writeAdminStore(store);

  res.json({
    ok: true,
    id: ticket.id,
    incomingSeq: ticket.incomingSeq,
    readThroughSeq: ticket.readThroughSeq,
    unread: isTicketUnread(ticket),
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

  const currentVersion =
    typeof ticket.version === 'number' && Number.isFinite(ticket.version) ? ticket.version : 1;
  if (req.body?.version !== undefined) {
    if (typeof req.body.version !== 'number' || Math.floor(req.body.version) !== currentVersion) {
      res.status(409).json({
        ok: false,
        error: 'Ticket was updated by another session. Refresh and try again.',
        currentVersion,
      });
      return;
    }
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

  ticket.version = currentVersion + 1;
  ticket.updatedAt = new Date().toISOString();
  writeAdminStore(store);

  res.json({
    ok: true,
    ticket: {
      ...ticket,
      incomingSeq: getTicketIncomingSeq(ticket),
      readThroughSeq: getTicketReadSeq(ticket),
      unread: isTicketUnread(ticket),
    },
  });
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
  const isProd = isProdMode();

  if (isProd) {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get(/^(?!\/api\/).*/, (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const vitePkg = 'vite';
    const { createServer: createViteServer } = await import(/* @vite-ignore */ vitePkg);
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
        ws: false,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Question Paper Maker listening on http://0.0.0.0:${PORT}`);
  });
}

if (!IS_VERCEL) {
  start();
}

export const config = {
  maxDuration: 60,
};

export default app;
