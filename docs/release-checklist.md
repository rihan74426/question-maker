# Question Maker — Release Candidate Checklist

## Automated & Live Checks Verified (2027-01-01)

### Core Logic, Types & Build
- `npm test` (`tsx tests/golden-check.ts`): All checks passing (Sections 1–23, including lossless JSON restore/copy, versioned storage envelopes, canonical numbering & student-mode omission, pure migrations, column layout engine, weighted independent-lane pagination, AI context & error classification, defaults/commands, and Mongo/migration support store helpers).
- `npm run lint` (`tsc --noEmit`): 0 errors.
- `npm run build` (`vite build && build:api`): Green.
- Dependency audit (`bun audit`): **0 vulnerabilities in `mongodb`** and runtime dependencies. 5 build-time transitive notices (4 moderate, 1 low) exist inside `vite-plugin-pwa > workbox-build > glob/minimatch` (not executed in production requests).

### P0 — Durable Support Database (MongoDB Atlas)
- `src/support/store.ts` implements `MongoSupportStore` with cached singleton client pooling, unique indexes (`tickets.id`, `tickets.ticketCode`, sparse `tickets.idempotencyKey`, `admin_sessions.tokenHash`), TTL session expiry (`admin_sessions.expiresAt`), atomic `nextTicketSeq` counter, optimistic concurrency (`version` guard returning `409`), monotonic read watermark (`$max`), hashed session tokens (SHA-256), literal NoSQL-safe filters, and `exportBackup()` (excluding password hash).
- Live verified against running Atlas cluster after server restart:
  - `GET /api/health` → `mongoConfigured: true`, `adminStorageBackend: "mongodb"`, `adminStorageOk: true`.
  - `GET /api/admin/status` → `storageBackend: "mongodb"`, `envLocked: true`.
  - `GET /api/admin/tickets` and `GET /api/admin/backup` return `401` when unauthenticated.

### P0 — Multi-Photo AI & AI Review Card
- `POST /api/ai/vision-multi` validation verified: rejects empty arrays (`400`), non-image/SVG MIME (`400`), and >6 photos (`400`).
- Live multi-photo generation tested with 3 textbook photos (2 Bengali + 1 Arabic with harakat): **HTTP 200 in 11.3s**, returning structured Bengali MCQs (including correct math fractions) and Arabic short questions with harakat preserved (note: one minor Bengali spelling typo from the free model reinforces keeping teacher review active before printing).
- UI verified with all 6 photos attached (`6/6 · 0.1 MB / 14 MB`), thumbnails, reorder controls, and removal (`6 → 5`).
- AI Review Card live-triggered via intercepted imperfect response: all 6 amber warnings surfaced before insertion (duplicate, 1-option MCQ, uncertain OCR, unbalanced math, marks mismatch), per-question delete works, Insert (`7 → 10`), Undo (`10 → 7`), and Discard verified.

### P0 — Chromium Print PDF & Word (`.docx`) Inspection
- Real Chromium `page.pdf({ preferCSSPageSize: true })` tested across **8 layouts** with Bengali, Arabic (RTL + harakat), and mixed-language papers — **0 blank trailing pages across every case**:
  - A4 Portrait (Bengali + math): 2 pages (`209.9×297.0mm`)
  - A4 Landscape 2-column (Bengali + math): 2 pages (`297.0×209.9mm`)
  - A4 Portrait + Teacher Answer Key (Bengali): 3 pages (`209.9×297.0mm`, P3 = answer key + marks summary table)
  - A5 Portrait (Arabic RTL + harakat): 2 pages (`148.2×209.9mm`)
  - A5 Landscape (Arabic RTL + harakat): 3 pages (`209.9×148.2mm`)
  - B5 Portrait (Mixed BN/EN/AR/Math): 1 page (`176.0×250.1mm`)
  - B5 Landscape 2-column (Mixed): 1 page (`250.1×176.0mm`)
  - 2-up A4 Landscape (Mixed): 1 page (`297.0×209.9mm`, dashed center fold line)
- Exported Word (`.docx`) XML verified:
  - `QA-A5-P-AR-RTL.docx`: `148×210mm` portrait (`w:w="8391" w:h="11906"`), 49 `<w:bidi>` tags, harakat preserved, `footer1.xml` intact (`"Prepared by thy teacher"`).
  - `QA-2-Up-A4-L.docx`: A4 landscape (`w:w="16838" w:h="11906"`), 52 `<w:bidi>` tags, 8 native `<m:oMath>` equations, harakat preserved, `footer1.xml` intact.

### P1 — Phone-First (`360×800`) End-to-End QA
- Verified in neutral charcoal dark mode with white isolated paper preview:
  - Home & Editor `scrollWidth === 360` (no horizontal overflow).
  - Bottom thumb bar (`Add`, `AI`, `Paper`, `Export`) accessible and unclipped.
  - Full-screen `MobileQuestionSheet` opens/closes cleanly on pencil tap.
  - Multi-photo AI drawer attaches/reorders/removes photos cleanly.
  - `Paper` preview tab renders crisp white A4 sheet with Bengali table, fractions, and CQ stem.
  - Word `.docx` download succeeds directly from the phone Export menu.
  - Zero non-HMR `pageerror` exceptions.

## Polish Fixes Verified (2027-01-02)
1. **Arabic default digits consistency**: `src/export/docx.ts` and `src/export/html.ts` now match `PaperPreview.tsx` (`useLocalDigits` defaults to Western digits for Arabic papers unless explicitly enabled). Confirmed in exported `R8-Polish-QA.docx` (`hasWestern50: true, hasIndic50: false`).
2. **AI Review Card duplicate notice**: `buildAIReviewIssues()` now drops redundant upstream `"Duplicate question detected..."` notices when the clearer item-level duplicate warning is emitted. Covered by updated golden check Section 20.
3. **React `key` prop warnings**: Added index fallback keys for CQ parts in `PaperEditorWorkspace.tsx` and `PaperPreview.tsx`. Confirmed `keyWarningsCount: 0` in live Chromium check with legacy id-less CQ parts.
4. **Mobile AI Assist modal backdrop & clearance**: Raised modal backdrop to `z-[60] bg-black/75` with safe-area bottom padding and `calc(100dvh-28px)` max height on mobile. Visually verified on `360×800` (`.playwright-cli/r8-mobile-ai-modal-360.png`).

## Remaining Human-Only Gates (Cannot Be Automated Here)
1. **Physical hardware printing**: Print A4/A5/B5 portrait, landscape, and 2-up A4 landscape samples at 100% scale on target school/madrasa printers and verify margins, Bengali conjuncts, Arabic harakat, and fold alignment.
2. **Desktop Microsoft Word visual check**: Open exported `.docx` files (especially Arabic RTL and 2-up A4 landscape with equations) in desktop Microsoft Word / LibreOffice Writer to verify pagination, fonts, and editable math rendering.
3. **Authenticated admin backup/restore rehearsal**: Sign in using `ADMIN_PASSCODE`, create a test ticket, export via `GET /api/admin/backup`, and verify restore/dedup behavior before live traffic.
4. **Production deploy & CI sign-off**: Run hosting-target CI checks and give explicit go/no-go approval for production deployment.
