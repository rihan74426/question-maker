import express from 'express';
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

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = Number(process.env.PORT) || 3000;

app.set('trust proxy', 1);
app.use(express.json({ limit: '2mb' }));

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

const DEFAULT_OPENROUTER_MODEL = 'openrouter/free';

function getOpenRouterConfig() {
  const apiKey = (process.env.OPENROUTER_API_KEY || '').trim();
  const model = (process.env.OPENROUTER_MODEL || DEFAULT_OPENROUTER_MODEL).trim() || DEFAULT_OPENROUTER_MODEL;
  return { apiKey, model };
}

async function callOpenRouter(
  apiKey: string,
  model: string,
  messages: Array<{ role: 'system' | 'user'; content: unknown }>,
  options: { temperature?: number; timeoutMs?: number } = {}
): Promise<{ content: string; modelUsed: string }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), options.timeoutMs ?? 45_000);
  try {
    const response = await fetch('https://openrouter.ai/api/v1/chat/completions', {
      method: 'POST',
      signal: controller.signal,
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
        'X-Title': 'Question Paper Maker',
      },
      body: JSON.stringify({
        model,
        messages,
        temperature: options.temperature ?? 0.4,
      }),
    });

    if (response.status === 429) {
      const err = new Error('provider_rate_limited') as Error & { status?: number };
      err.status = 429;
      throw err;
    }
    if (!response.ok) {
      const err = new Error(`provider_http_${response.status}`) as Error & { status?: number };
      err.status = response.status >= 500 ? 503 : 502;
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
            .map((part) => (typeof part === 'object' && part && 'text' in part ? String((part as { text?: unknown }).text ?? '') : ''))
            .join('\n')
        : '';

    return { content, modelUsed: typeof data?.model === 'string' && data.model ? data.model : model };
  } finally {
    clearTimeout(timer);
  }
}

app.get('/api/health', (_req, res) => {
  const { apiKey, model } = getOpenRouterConfig();
  res.json({
    ok: true,
    smtpConfigured: Boolean(
      process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS && process.env.FEEDBACK_TO_EMAIL
    ),
    builtInAiConfigured: Boolean(apiKey),
    builtInAiModel: apiKey ? model : DEFAULT_OPENROUTER_MODEL,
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

  const { apiKey, model } = getOpenRouterConfig();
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

  const { system, user } = buildGeneratePrompts(validatedReq.value);

  try {
    const first = await callOpenRouter(
      apiKey,
      model,
      [
        { role: 'system', content: system },
        { role: 'user', content: user },
      ],
      { temperature: 0.4, timeoutMs: 45_000 }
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
          },
        });
        return;
      }
      errors = checked.errors;
    } catch (parseErr) {
      errors = [parseErr instanceof Error ? `Invalid JSON: ${parseErr.message}` : 'Output was not valid JSON.'];
    }

    // One silent repair re-call with model's own output + short diff of failed rules
    const repairPrompt = buildRepairPrompt(first.content, errors);
    const second = await callOpenRouter(
      apiKey,
      model,
      [
        { role: 'system', content: system },
        { role: 'user', content: repairPrompt },
      ],
      { temperature: 0.2, timeoutMs: 45_000 }
    );

    try {
      const repairedParsed = extractJsonObjectFromText(second.content);
      const repairedCheck = validateGeneratedPaper(repairedParsed, validatedReq.value);
      if (repairedCheck.ok) {
        res.json({
          paper: repairedCheck.paper,
          meta: {
            model: second.modelUsed,
            repaired: true,
            latencyMs: Date.now() - startedAt,
          },
        });
        return;
      }
    } catch {
      // Fall through to 422
    }

    res.status(422).json({
      error: 'generation_failed',
      retryable: true,
    });
  } catch (err) {
    const status = (err as { status?: number } | null)?.status;
    if (status === 429) {
      res.status(429).json({
        error: 'provider_busy',
        retryable: true,
      });
      return;
    }
    const isAbort = err instanceof Error && err.name === 'AbortError';
    console.warn('[ai/generate] Upstream error:', isAbort ? 'timeout' : err instanceof Error ? err.message : 'unknown');
    res.status(503).json({
      error: 'provider_busy',
      retryable: true,
    });
  }
});

app.post('/api/ai/vision', express.json({ limit: '8mb' }), async (req, res) => {
  const startedAt = Date.now();
  const ip = req.ip || req.socket.remoteAddress || 'unknown';
  if (!checkAiRateLimit(ip)) {
    res.status(429).json({
      error: 'rate_limited',
      retryable: true,
    });
    return;
  }

  const { apiKey, model } = getOpenRouterConfig();
  if (!apiKey) {
    res.status(503).json({
      error: 'ai_not_configured',
      retryable: false,
    });
    return;
  }

  const body = (req.body ?? {}) as Record<string, unknown>;
  const imageDataUrl = typeof body.imageDataUrl === 'string' ? body.imageDataUrl : '';
  const lang = body.language === 'bn' || body.language === 'ar' || body.language === 'en' ? body.language : 'en';

  const match = imageDataUrl.match(/^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/);
  if (!match) {
    res.status(400).json({
      error: 'invalid_image',
      message: 'Please upload a JPEG, PNG, or WebP photo.',
      retryable: false,
    });
    return;
  }

  const decodedBytes = Math.floor((match[2].length * 3) / 4);
  if (decodedBytes > MAX_OCR_BYTES) {
    res.status(413).json({
      error: 'image_too_large',
      message: 'Photo must be under 5 MB.',
      retryable: false,
    });
    return;
  }

  const langLabel = lang === 'bn' ? 'Bangla' : lang === 'ar' ? 'Arabic' : 'English';
  const prompt = `Carefully transcribe all readable text from this single textbook column photo in ${langLabel}. Keep headings, numbers, and any math equations (using $LaTeX$). Output plain text only — no commentary or markdown fences.`;

  try {
    const result = await callOpenRouter(
      apiKey,
      model,
      [
        {
          role: 'user',
          content: [
            { type: 'text', text: prompt },
            { type: 'image_url', image_url: { url: imageDataUrl } },
          ],
        },
      ],
      { temperature: 0.1, timeoutMs: 50_000 }
    );

    const text = result.content.trim();
    const blurry = isBlurryOCRText(text);

    res.json({
      text,
      blurry,
      meta: {
        model: result.modelUsed,
        latencyMs: Date.now() - startedAt,
      },
    });
  } catch (err) {
    const status = (err as { status?: number } | null)?.status;
    console.warn('[ai/vision] Upstream error:', err instanceof Error ? err.message : 'unknown');
    res.status(status === 429 ? 429 : 503).json({
      error: 'provider_busy',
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
      res.status(200).json({ ok: true, sent: true });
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
    const diagnostics = body.diagnostics && typeof body.diagnostics === 'object' ? body.diagnostics : null;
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

    const smtpHost = (process.env.SMTP_HOST || '').trim();
    const smtpPort = Number(process.env.SMTP_PORT) || 587;
    const smtpUser = (process.env.SMTP_USER || '').trim();
    // Strip spaces so pasted Google App Passwords like "abcd efgh ijkl mnop" work cleanly
    const smtpPass = (process.env.SMTP_PASS || '').replace(/\s+/g, '');
    const toEmail = (process.env.FEEDBACK_TO_EMAIL || '').trim();
    const fromEmail = (process.env.FEEDBACK_FROM_EMAIL || smtpUser).trim();

    if (!smtpHost || !smtpUser || !smtpPass || !toEmail) {
      res.status(503).json({
        ok: false,
        smtpMissing: true,
        error:
          'SMTP email is not configured on this server yet. Add SMTP_HOST, SMTP_USER, SMTP_PASS, and FEEDBACK_TO_EMAIL to your environment variables, or copy your report below.',
      });
      return;
    }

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
      subject: `[Question Paper Maker] ${type}: ${message.slice(0, 60)}`,
      text: lines.join('\n'),
      attachments: attachment ? [attachment] : undefined,
    });

    res.json({ ok: true, sent: true });
  } catch (err) {
    const code = (err as { code?: string; responseCode?: number } | null)?.code;
    const responseCode = (err as { responseCode?: number } | null)?.responseCode;
    const isAuthError = code === 'EAUTH' || responseCode === 535;

    if (isAuthError) {
      console.warn('[feedback] SMTP authentication rejected (check SMTP_USER and use a 16-character App Password for Gmail).');
      res.status(502).json({
        ok: false,
        smtpAuthError: true,
        error:
          'Email login failed. Double-check SMTP_USER and make sure SMTP_PASS is a 16-character App Password (for Gmail, turn on 2-Step Verification and generate an App Password instead of using your normal password). You can also copy your report below.',
      });
      return;
    }

    console.warn('[feedback] Could not deliver feedback email:', err instanceof Error ? err.message : 'unknown error');
    res.status(500).json({
      ok: false,
      error: 'Could not send feedback right now. Please try again later or copy your message.',
    });
  }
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
