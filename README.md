# Question Paper Maker

A browser-first exam question paper builder for schools, madrasas, and coaching centres supporting **Bangla**, **English**, and **Arabic (RTL)** with live preview, local digits, math equations, PDF printing, Word (`.docx`), HTML, and JSON backup exports.

## Quick start (local)

```bash
npm install
cp .env.example .env
# Edit .env with your server environment variables
npm run dev
```

The dev server runs on `http://localhost:3000`.

## Production build & run

```bash
npm run build
NODE_ENV=production node server.ts
```

> **Security note:** `server.ts` automatically detects `dist/index.html` when `NODE_ENV !== 'development'` and blocks dotfiles (`.data`, `.env`, `.git`) and server source files (`server.ts`, `package.json`, etc.) before static or dev middleware. Always set `NODE_ENV=production` and a strong `ADMIN_PASSCODE` in production.

## Environment variables

See `.env.example` for the full template:

| Variable | Purpose |
| --- | --- |
| `GEMINI_API_KEY` | Primary server-side AI provider (`gemini-helium`) for question generation and photo OCR. |
| `XAI_API_KEY` | Optional secondary server-side AI provider (Grok). |
| `XAI_MODEL` | Optional Grok model slug (default: `grok-4.6`). |
| `OPENROUTER_API_KEY` | Optional fallback server-side AI provider with configurable free model chains in Admin Console. |
| `OPENROUTER_MODEL` | Optional preferred OpenRouter model slug (default: `particle-ai/particle-1:free`). |
| `OPENROUTER_FALLBACK_MODELS` | Optional comma-separated OpenRouter fallback slugs. |
| `ADMIN_PASSCODE` | **Required in production** to unlock the Admin Console (`#admin`). Anonymous first-run setup is disabled in production when empty. |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `FEEDBACK_TO_EMAIL`, `FEEDBACK_FROM_EMAIL` | Optional SMTP settings for emailing submitted feedback reports. Email delivery still attempts even if disk storage is unavailable. |
| `PORT` | Server port (default: `3000`). |

## Hosting notes

This app uses an Express server (`server.ts`) and stores admin settings, password hashes, and feedback tickets in `.data/admin-store.json`.

- **Recommended:** Deploy on an always-on Node.js host with a persistent disk (VPS, Railway, Fly.io, Render with disk, or Cloud Run with external storage).
- **Serverless hosts (e.g. Vercel functions):** Local `.data/` writes do not persist across invocations. Configure SMTP so feedback emails still arrive, or migrate the admin store to a database before using Vercel.

## Useful scripts

- `npm run dev` — Start Express + Vite dev server (`NODE_ENV=development`)
- `npm run build` — Build frontend bundle into `dist/`
- `npm run start` — Start server (`node server.ts`; serves `dist/` in production)
- `npm test` — Run golden contract, normalization, and validation checks
- `npm run lint` — TypeScript type check (`tsc --noEmit`)

## Pre-release teacher checklist

1. Verify `GET /.data/admin-store.json` returns `404`.
2. Confirm `ADMIN_PASSCODE` is set in server environment variables.
3. Build and test one real paper each in Bangla, English, and Arabic — print to PDF on a phone and open the `.docx` export in Microsoft Word.
4. Confirm AI generation and textbook photo OCR work with your active server provider key (or a personal key in Settings).
