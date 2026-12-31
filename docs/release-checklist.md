# Question Maker — Release Candidate Checklist

## Automated Checks Verified
- `npm test` (`tsx tests/golden-check.ts`): Sections 1–18 passing, including:
  - Lossless JSON `restore` vs fresh-ID `copy` (including `B5`, `layout`, `blueprint`, `headerAligns`, `lineAligns`, `breakBefore`, spacing, and question metadata)
  - Versioned storage envelopes (`generation`, `committedAt`) & stale-IndexedDB vs newer-`localStorage` recovery
  - Canonical document numbering (`restartNumbering`, `numberingStyle`) & physical omission of answer fields in `'student'` mode
  - Pure paper migrations (`migratePaper`, idempotency, future-version read-only guard)
  - Pure column layout engine (`continuous` ↔ `independent`, resize/gap, swap, cross-column question moves, invariant validation, revision guard)
  - Weighted layout geometry & independent lane pagination (overflow stays in owning lane, oversize diagnostic emitted, termination guaranteed)
  - Contextual AI payload builder & sanitized error classifier
  - Opt-in `UserDefaults` context precedence & localized `QuickCommandMenu` filtering
- `npm run lint` (`tsc --noEmit`): 0 errors
- `npm run build` (`vite build`): green

## Implemented Modules
- **PR-01A / 01B**: `src/export/html.ts` (`parsePaperJson`), `src/utils/idb.ts`, `src/domain/documentModel.ts`, `src/export/unifiedExport.ts`, `src/domain/paperMigration.ts`
- **PR-02**: `src/ai/context.ts` (keeps existing OpenRouter/Gemma fallback intact)
- **PR-03A / 03B**: `src/domain/paperLayout.ts`, `src/domain/paperEngine.ts`, `src/utils/layoutGeometry.ts`, `src/utils/paginatePaper.ts` (`paginateIndependentLayout`), `src/components/PaperPreview.tsx`
- **PR-04**: `src/components/ColumnControls.tsx`, `src/components/MoveQuestionSheet.tsx`, wired into `src/components/ZoomablePaperFrame.tsx` & `src/components/PaperEditorWorkspace.tsx`
- **PR-05**: `server.ts` (`/api/admin/tickets/summary`, `POST /api/admin/tickets/:id/read`, optimistic `version` 409 conflict), `src/support/client.ts`, `docs/support-migration.md`
- **PR-06**: `src/domain/defaults.ts`, `src/commands/registry.ts`, `src/components/QuickCommandMenu.tsx` (`Ctrl/Cmd+K` in editor)

## Remaining Manual / Approval Gates (Not Executed Automatically)
1. **Production support database**: Select and approve MongoDB, Postgres/Cloud SQL, or Firestore before multi-instance serverless deployment (`docs/support-migration.md`).
2. **Live staging AI smoke test**: Run an approved live provider check on the hosting target to confirm quotas and latency.
3. **Physical print QA**: Verify A4/A5/B5 portrait and landscape outputs at 100% scale with Bengali, Arabic, and mixed-language papers.
4. **Deployment**: Release candidate requires explicit go/no-go approval before production deploy.
