import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import nodemailer from 'nodemailer';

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

app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    smtpConfigured: Boolean(
      process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS && process.env.FEEDBACK_TO_EMAIL
    ),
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
