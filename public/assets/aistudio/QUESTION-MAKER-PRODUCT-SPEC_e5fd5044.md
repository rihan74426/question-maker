# Question Maker — Product specification & implementation roadmap

**Repository:** [rihan74426/question-maker](https://github.com/rihan74426/question-maker)  
**Status:** Proposed RFC — not approved for implementation  
**Audit baseline:** [`52a6d7535c2eb4dbad8813f79f030ce195439ab2`](https://github.com/rihan74426/question-maker/commit/52a6d7535c2eb4dbad8813f79f030ce195439ab2), “feat(editor): add customizable line and question spacing controls”; default branch `main`, inspected 30 December 2026.  
**Proposed repository destination after approval:** `docs/product-spec.md`. No repository file, branch, issue, pull request, environment setting or deployment has been changed.

## 1. Executive decision

Question Maker should be **a reliable, paper-first exam editor with optional intelligence**, not a collection of separate question-building tools. Teachers should be able to open a sheet, edit the header, insert questions, arrange columns and print without understanding exam schemas, AI providers or layout engines.

The existing application is not a blank slate: it already includes many useful domain features. Reuse those rather than replacing them. The major architectural problem is that the paper is currently both an editable question list and a calculated print preview. The visual arrangement is not fully persistent. Improving the toolbar alone cannot solve that.

**Priorities:** (P0) preserve existing papers, reliable saves, AI and print integrity; (P1) independently movable columns and one calm editor, reliable admin tickets; (P2) tools that reduce repeat work and multilingual polish; (P3) only validated optional capabilities.

Do not introduce a new editor framework, mandatory accounts for teachers, collaborative editing, free-form design canvas, new AI provider for every task, or a dashboard full of statistics. Retain React/TypeScript/Vite/Express, the existing data model, and reusable domain operations. Expand them incrementally.

### Measures of success (proposed targets, not observed metrics)

| Outcome | Release target |
|---|---|
| Manual first question | From home, within three intentional actions; no login or AI required |
| Return to work | One action opens the most recent paper |
| Layout change | Move a whole column or resize a divider in one gesture; equivalent menu on touch |
| Cross-column move | Two actions after selecting question; no question duplication/loss |
| Save | Local save acknowledged only after durable write; 100% round-trip fixture preservation |
| Print | No clipping, hidden answers, missing questions or accidental extra pages in approved fixtures |
| AI | Every accepted result satisfies structural contract; failure leaves paper unchanged |
| Support | Authenticated admin receives accurate unread count within 30 seconds while active; no count leak to visitors |
| Performance | On agreed reference midrange phone: editing interaction p95 <100 ms, 100-question reflow p95 <500 ms after fonts load; benchmark before committing to targets |
| Accessibility | All primary operations keyboard- and touch-accessible; WCAG 2.2 AA target; verify contrast, focus and RTL |

Measure task completion with teachers creating a real 50-mark paper in Bengali and an Arabic mixed-language paper. Collect local timing in development or opt-in aggregate telemetry only; never collect exam content by default.

## 2. Current-code audit

### 2.1 Evidence and limits

Read files from the pinned commit via the GitHub connector: application shell, both workspaces, preview, settings, landing, admin, feedback, bank, question templates, domain model/engine, AI client/contracts/slot planner, storage, pagination, HTML/DOCX, i18n, server, golden tests and deployment configuration. Direct git clone failed certificate validation; no bypass was used. This was targeted source review, not a complete checkout. All paths below are relative to the pinned source.

Source links: [types](https://github.com/rihan74426/question-maker/blob/52a6d7535c2eb4dbad8813f79f030ce195439ab2/src/types.ts), [App](https://github.com/rihan74426/question-maker/blob/52a6d7535c2eb4dbad8813f79f030ce195439ab2/src/App.tsx), [editor](https://github.com/rihan74426/question-maker/blob/52a6d7535c2eb4dbad8813f79f030ce195439ab2/src/components/PaperEditorWorkspace.tsx), [preview](https://github.com/rihan74426/question-maker/blob/52a6d7535c2eb4dbad8813f79f030ce195439ab2/src/components/PaperPreview.tsx), [pagination](https://github.com/rihan74426/question-maker/blob/52a6d7535c2eb4dbad8813f79f030ce195439ab2/src/utils/paginatePaper.ts), [server](https://github.com/rihan74426/question-maker/blob/52a6d7535c2eb4dbad8813f79f030ce195439ab2/server.ts), [golden tests](https://github.com/rihan74426/question-maker/blob/52a6d7535c2eb4dbad8813f79f030ce195439ab2/tests/golden-check.ts).

No production requests, credentials, private paper contents, real provider calls or ticket mutations were used. Build, full golden suite, browser/mobile interaction, Word and production AI were **not verified**: dependencies and complete checkout unavailable. Direct Node execution of the golden script failed module resolution (the intended runner is tsx). Three isolated, dependency-free paginator probes ran using Node's type stripping on an audit copy:

- Three blocks of 100px in a 300px two-column page: output `[[a,b,c],[]]`.
- Reordered `[c,b,a]`: output `[[c,b,a],[]]`; reordering cannot assign a destination column.
- One 500px block in a 300px page: placed in the first column without an overflow diagnostic; clipping in real print is a risk, not a verified visual result.

No claim is made that production AI is functional or that the current source passes CI.

### 2.2 Inventory: existing vs partial vs missing

| Capability | State at baseline | Evidence / remaining work |
|---|---|---|
| Paper sizes/orientation/margins | Existing | `types.ts` sizes A4/A5/B5/Legal; editor toolbar physical controls. Preserve. |
| Line and question spacing | Existing, parity incomplete | Editor, preview, HTML and JSON import include `lineSpacing`, `questionGapPx`; DOCX has no corresponding settings references. Audit print/Word parity. |
| Paper-first workspace | Partial | `PaperEditorWorkspace.tsx:261,353,856`: calm toolbar exists, but split is default and selecting an origin field can reopen split. Both guided and advanced workspaces still exist. |
| Inline editing and drag | Partial | `PaperPreview.tsx:176–224,2236–2251`: question-level reorder, empty-column drop appends to end of paper. No persistent column assignment. |
| One/two columns, header scope, rules | Existing | `PaperSettings.columns`, `columnScope`, `columnRule`; paginator sequential fill; fixed 7mm gap and equal widths in preview. |
| Whole-column move, resize, independent flow | Missing | `types.ts` lacks stable column identities, widths, per-column ownership; calculated page `cols` aren't persisted. |
| Mobile controls | Partial | Editor mobile drawer and question sheet exist; dedicated destination menu for columns/blocks, keyboard equivalent and accessible resize still needed. |
| Exam blueprint, question types, marks | Existing | `domain/examBlueprint.ts`, `questions.ts`, `paperEngine.ts` v2, numbering and quality utilities; keep these. |
| Undo/redo and AI transaction conflicts | Existing | Engine revision/transaction methods, App and editor integration. Extend to structural layout changes and all mutation paths. |
| Reusable questions | Partial | `BankModal.tsx`, `BankQuestion`, patterns and `QuestionTemplatePicker.tsx`; reusable compound blocks/sections, independent deep copies, favorites and contextual insert need design. |
| Defaults | Partial | `PAPER_LANG_DEFAULTS`, `createFreshPaper`, `applyLanguageDefaults`, saved school profile, UI language and workspace mode. Add explicit last-used presets without overwriting custom edits. |
| AI generation | Existing architecture, runtime unverified | `ai/contract.ts`, `client.ts`, `slotPlanner.ts`, provider fallback, streaming status, review/abort. User reports AI failing; current source alone cannot establish root cause. |
| Contextual AI | Partial | `QuestionAIActions.tsx` easier/harder/polish/explain plus diff; editor quick prompt passes prompt, language, purpose, not full subject/class/selected content/column context (lines 715–756). Unify. |
| Quick commands | Partial | `App.tsx:328–349` shortcuts, local actions; no shared discoverable command registry. |
| Bengali/Arabic/English | Partial | UI and paper languages, RTL, local numbering, per-question language, fonts. Validate all controls, mixed scripts and export; avoid overwriting user-authored languages. |
| Feedback/support | Existing | `FeedbackModal.tsx`, POST /api/feedback, admin list/edit/delete with statuses; optional diagnostics and SMTP. |
| Ticket counts | Partial | `server.ts:2197–2222` exposes all/open/in_progress/solved only to admin; no unread model. |
| Settings notification badge | Missing | Settings buttons in `App.tsx:787,853` lack count; admin token stored in mounted AdminConsoleTab, counts loaded there. |
| Durable admin/tickets | Missing for serverless guarantee | `server.ts:74–172` JSON in /tmp on Vercel + process-local session map. Health's MongoDB-ready flag only reports env presence; package.json lacks MongoDB driver. Do not interpret flag as durable DB implementation. |
| Simplified settings | Partial | `SettingsModal.tsx` starts on AI tab; school/fonts/lang/admin tabs visible. Move paper-specific concerns into paper controls and hide admin data unless authenticated. |
| Role-specific home | Missing | `LandingPage.tsx`, App landing/app routes, admin console entry; no authenticated role-specific home flow. Keep anonymous paper creation. |
| Autosave | Partial | `utils/idb.ts`, App save badge/retry/backup, IndexedDB + localStorage fallback. Write arbitration and recovery need hardening. |
| Printing/exports | Partial | Actual physical preview + browser print, HTML CSS columns, DOCX columns, JSON; separate render paths still risk drift. Answer keys exist but verify student output never discloses them. |
| Regression coverage | Partial | package.json lint/typecheck/build/test; monolithic `tests/golden-check.ts` covers contracts, numbering, imports and engine. Add focused layout/storage/auth/browser/print suites. |

### 2.3 Critical risks and remediation

| ID / priority | Observation | Remediation |
|---|---|---|
| R1/P0 | `export/html.ts:460–645` parsePaperJson reconstructs new IDs and a whitelist of fields. Newer metadata such as blueprint, schema/revision, headerAligns and some settings (restartNumbering, examStyle, mcqColsDefault) is not restored in return object. New-column fields would be lost without changes. | Separate identity-preserving recovery from import-as-copy, version migrations, round-trip tests; snapshot before writing. |
| R2/P0 | `idb.ts` prefers nonempty existing IDB papers; a successful newer localStorage fallback may be bypassed by stale IDB at next startup. Migration writes keys separately. App uses shared save sequence/status across papers, bank, patterns. | Versioned envelope/checksum or generation per dataset, transactional initial migration, per-key write queues, recovery of newest committed copy, save status for active paper. |
| R3/P0 | User reports AI not working; server hardcodes `GEMINI_MODEL='gemini-helium'`, model health is configuration-based, Vercel handler 60s max with fallback/streaming. Provider, route and deadline risks, not confirmed cause. | Approved staging protocol, record sanitized error classes, verify configured model capability; cap end-to-end deadline and validate every route. |
| R4/P0 | `server.ts` file store /tmp and in-memory sessions cannot guarantee multi-instance persistence or concurrency on Vercel. Ticket retention cap can discard history; inspect migration sources. | Durable repository abstraction + atomic database counters, persistent or signed server-validated session, retention rules. Fail visibly if persistence unavailable. |
| R5/P0 | `domain/documentModel.ts:88–145` increments simple running number without honoring restartNumbering or numberingStyle; preview, HTML and DOCX still construct numbering. | One derived semantic plan, canonical marks and labels; student serializer omits keys; reuse physical page plan where possible. |
| R6/P1 | `paginatePaper.ts` single cursor across columns, overflow always allows item on empty column; no width-specific independent measurement. | Explicit column IDs, independent lane algorithm, width-aware measurement, overflow diagnostics and keep rules. |
| R7/P1 | Split default and duplicated layout controls (toolbar/desktop/mobile); settings default AI. | Shared actions + canvas default + contextual sheets; preserve advanced fields in optional drawer. |
| R8/P1 | Quick prompt can miss context; current manual UI allows generated fields to vary by path. | Shared contextual request builder and existing validator/slot planner, teacher review and revision guard. |

## 3. Product experience

### 3.1 One primary workspace

Home → New blank paper / Resume → paper workspace. Setup wizard becomes optional “Set up my paper” action, not a mandatory competing mode. A teacher can use a paper while AI is offline.

Desktop toolbar: paper selector/name, New, Undo/Redo, Save status, Paper options, Add, AI, Print/Export, More (including settings if not already global). Use compact paper size/orientation chip; put margins, spacing, column details, fonts and header options inside Paper options. On the paper, selection opens only context-relevant actions. Do not display toolbars on every question at once.

Mobile: fit-page read mode and edit-width mode; tap block opens inline editor or bottom sheet without forced split; sticky compact Add/Paper/Export actions; clear accessible menu to move blocks/columns. No drag-only requirement. Zoom and screen rotation never mutate physical paper.

A normal exam task: choose blank or recent preset, edit header directly, add MCQ/CQ/group/passage/etc using Enter or Add, select and move questions, optional AI, review marks, print. The application may suggest, never silently change exam structure.

### 3.2 Layout behavior: complete column movement

Use structured layout (not arbitrary absolute-positioned text boxes). Initial release supports one or two columns per region, with stable IDs and adjustable width/gap; architecture permits more when real use cases justify it. Mixed full-width and two-column regions are supported for e.g. a full-width passage and two-column MCQs.

- **Continuous flow (default/legacy):** question sequence automatically flows from logical first column to next and subsequent pages. Explicit column/page breaks supported. Preserve existing layouts until user changes mode.
- **Independent flow:** named lanes each contain an ordered question sequence. Overflow continues into the same logical lane on subsequent pages; content in the other lane stays put. An empty lane remains empty. Header can span the region; existing page-scope behavior remains supported.
- Selecting a column reveals edge grip, move/swap, resize, duplicate structure/content (explicit), move region up/down, remove/merge, gap and rule. Move entire lane with all owned blocks, stable ID and width; swap position (and associated widths) not question contents. Move a whole independent lane into another compatible region through a confirmed move with destination preview; leave valid source region, preserve every ID. If a destination cannot accept a lane, offer swap or create compatible region. Continuation pages follow ownership; no arbitrary pixel dragging outside print bounds.
- Resize using divider pointer movement or numeric Width % / Gap mm; clamp to feasible page width, minima and margins. Transient preview during gesture; commit once at pointer-up; Esc cancels. Preserve relative proportions when orientation/size changes. Fractions sum to 1 after subtracting inter-column gaps. Suggested minimum 40 mm per lane and 2–20 mm gap, subject to usable page width; explain disabled combinations. A5 portrait may require smaller gaps or single column; never silently discard data.
- Move question(s) via drag handle or selection menu “Move to → Region / Column → Before/After question / Start/End”. Touch uses tap-select and destination bottom sheet; keyboard equivalent uses menu or shortcuts, announces result, then restores focus. Dropping in an empty lane explicitly assigns it. Cross-column moves in continuous mode offer “Switch to independent columns” with preview or “insert column break”; never silently change semantics.
- Group/CQ/passage/section dependencies: a split group continuation is not independently draggable, move parent as one unit; optional move whole section including children; warn if moving questions changes optional-answer section membership. Require explicit confirmation when crossing section boundaries would change marks/choices. Renumber after commit in logical reading order. Selection is by stable ID, not index.
- Add/duplicate/remove: add empty lane if feasible, duplicate lane shell or copy content with new nested IDs, and never share mutable references. Removing a nonempty lane requires a specific destination and preview. Merge produces a single continuous region with explicit ordering. All operations are one undoable command. Never lose empty lines, marks, answers, images or formatting.
- Read order: region order, then logical lane order within region, then lane item order. For RTL lane 1 is physical right/start; logical numbering remains predictable. Numbering order is semantic, not dependent on later font measurement or page reflow. Keep section membership explicit when regions split across pages. Visual page-by-page reading may interleave continuations; show continuation indicators and use same canonical numbers in all outputs.
- Full-document page sizes, orientation, margins remain paper settings; per-page arbitrary sizes excluded. Mixed regions paginate in ordered bands: a region completes its lanes before next region begins at available common vertical boundary. Continuous regions follow current per-column fill. Preserve original two-up behavior where supported; disable unsupported combinations with explanation until parity verified.

### 3.3 Tickets and role-aware notification badges

Roles initially **visitor/teacher (no account required)** and **authenticated admin**. Teacher is a capability mode in browser, not claimed identity. Admin access is proven by server. No institution/multi-tenant account system in this release.

- Global Settings gear shows red numeric unread badge for admin only, capped visually at 99+; accessible label includes exact count. Settings → Support tickets and admin home repeat same authoritative badge. Zero means no badge. A failed refresh is unknown/stale, not zero.
- Admin tickets tab distinguishes **Unread** (ticket has a relevant incoming event newer than this admin's read cursor) and **Unresolved** (status open/in_progress regardless of read); counts are separate and may overlap. Viewing list doesn't mark everything read. Opening detail and successful server acknowledgement marks that ticket read up to observed event sequence. New incoming event makes it unread again. Solving and reading independent; reopen counts unresolved; admin's own status/note edit not a new incoming event for same admin. Solved unread remains unread until read unless archived under explicit policy.
- Single-admin implementation uses server-side stable principal 'owner', not session token identity. If multiple authenticated admins introduced later, each gets own read receipt; unresolved scope is all authorized tickets unless explicitly filtered. Badge counts are role-scoped and independent of list filters. Visitor never receives admin counts or notes; public feedback returns receipt code only (no public lookup in v1).
- Fetch once after admin authentication, refresh on focus/visibility, after mutations and every 30s foreground (one shared hook); stop on logout/401, background or unmount; backoff on failure. Admin session persists across closing settings via App-level provider; not necessarily browser reload unless safe session approved. No push/WebSockets required initially.
- Ticket detail: status, submitted time, category, contact and opt-in diagnostics, read action, resolution, copy code. Optional email notification after successful durable commit; SMTP failure does not lose ticket. Do not promise attachment availability if only flag stored. No sensitive paper content or AI key included without explicit consent; bounded retention, delete/archive review, no auto-eviction of unresolved. Ticket code unique, submission idempotent.
- Admin home: unread/unresolved, recent ticket list, AI configuration/status and entry back to papers. Teacher home: Resume, New paper, recent papers, templates/bank, backup. Visitor first-use landing minimal; no forced dashboard before editing. Sign-in entry remains available but not admin data; normal users see Help/Send feedback.

### 3.4 Smart defaults and reusable blocks

Defaults resolve per field: explicit current paper values > selected template fields > opted-in remembered defaults for paper language/exam style > school profile > built-in safe defaults. For new paper only; “Apply preset to this paper” shows changed fields before acceptance. Preserve deliberately blank/custom values. Remember paper size/orientation, margins, spacing, language/digits, column mode, font defaults, recently used question kind and profile; don't copy marks/count/subject blindly across class. “Remember these settings” opt-in and reset. Recent paper resume and duplicate paper as new save reduce repetition.

Reuse existing bank and patterns. Add saved block = one question, group or whole section with owned nested blocks. Search by language, class, subject, topic, difficulty, type and favorites; latest used first when query empty. “Save selection to bank”, “Insert from bank” in context, no separate mandatory module. Insert creates new stable IDs for nested pieces, preserves answers/marks/lang/format and checks dependencies. Add/duplicate/pin template; usage count/time only after successful insert. Edits to inserted copies don't mutate bank source. Keep existing bank items readable and migrate lazily. Avoid cloud library/share until requested.

### 3.5 Contextual AI: one system, several entry points

AI must be optional and always return to the paper. One AI button or selected question action. Context determines scope: blank paper → generate from blueprint; selected region → fill selected slots; selected block → revise, translate, explain, check correctness, generate variants; no selection → ask or add questions. Use existing teacher intent parsers and slot planner. Manual quick commands like rotate, move, change margins must not call AI.

Compose structured requests with paper subject/class, chapter/topic if given, purpose, language and per-question override, selected IDs and revision, explicit constraints, required types/counts/marks/difficulty, existing nearby text only if necessary. Distinguish “generate” from “revise” and “explain”; source text untrusted data, never instructions. Do not send full unrelated paper, contact details, diagnostic tokens or keys to model. Show user what scope will be changed; never invent curriculum facts or source material. Ask at most one concise clarification if essential; otherwise show assumptions before generating.

Pipeline:
1. Resolve allowed context + blueprint; deterministic slot plan and budget. Keep manual text authoritative.
2. Route through existing server gateway for built-in providers, or supported BYOK path clearly identified. Verify model capability/text vs vision; explicit deadlines with cancellation; no indefinite retries.
3. Strict schema + slot validation (type, quantity, marks, nonempty parts, MCQ distinct choices and valid answer, fill blank where required, language, missing/duplicate content). One targeted repair where time permits; reject bad rows or present them as excluded with reason. No fabricated answers, no silent padding or changing requested counts.
4. Separate academic review warnings (correctness, ambiguity, duplicate concepts, grade fit, missing sources, optional-mark mismatch), not a promise of factual accuracy. Teachers approve.
5. Staged diff, confirm Add/Replace/Keep original; on paper/selection revision mismatch require rebase or reject, never overwrite newer edits. Commit one undo step. Retry retains prompt and scope. Cancellation discards late responses.
6. Show plain error (offline / key/config / rate limit / timeout / invalid response / conflict), useful retry or manual alternative, transparent “AI unavailable” state. Admin view sanitized request ID, stage, model alias, status/latency only; secrets and content never logged.

AI immediate investigation after approval: verify route responds with expected JSON/NDJSON, configured provider/model via one minimal staging prompt, response parsing and validation, client cancellation, serverless deadline, and offline behavior. `/api/health` configuration isn't inference success. Record a successful last test separately. Do not alter production credentials, send paid calls or deploy without approval.

### 3.6 Quick commands, multilingual experience, settings

Commands: New, Resume, Add question, Add section, Add from bank, Duplicate, Move to, Swap columns, Resize, Rotate, Change paper size, Preview, Print student paper, Export teacher key, Undo/Redo, Help, Settings. Registry has localized labels/aliases, keyboard binding, enabled predicate and action; commands invoke same domain operations as toolbar. Ctrl/Cmd+K or button, search in Bengali/English/Arabic, no focus stealing while typing or IME composition. Escape restores focus. Suggestions reflect selected context. Do not add a chatbot merely to execute deterministic commands.

Language: UI language separate from paper language and block override; Bengali/English LTR, Arabic RTL, logical CSS properties and bidirectional isolation for embedded equations/numerals/Latin terms. Use existing script fonts and digit controls, validate Arabic diacritics and Bengali conjuncts, explicit font load before pagination, localize status/errors/tooltips/dialog labels/commands. No locale change mutates paper text or custom numbering. Export mixed paper with per-block lang/dir and matching fonts, verify Word RTL paragraph/run properties. Translation optional AI diff only.

Settings initially: General (language/theme/accessibility), My defaults (school, remembered options, fonts), Backup & restore, Help/Feedback, AI (availability + optional advanced provider configuration), Admin (authenticated only, or sign-in entry). Paper-specific changes live in Paper options outside settings. Don't create duplicate settings controls. Maintain advanced options in expandable sections. Keep custom provider secrets out of backup and diagnostics; review existing localStorage key persistence and make explicit local-only opt-in if retained.

### 3.7 Reliability and print

Autosave: per-paper pending/saved/error status; debounce edits 300–500ms; layout gestures only at commit; serialize writes, use revision-aware latest-wins or conflict UI across tabs, no stale rollback. Flush on safe navigation/visibility where possible; warn if unsaved, not rely on unload asynchronous completion. Persist active paper and metadata after hydration. IndexedDB primary, localStorage explicit recovery fallback, newest valid generation wins. Export backup and retry on quota error. Local editing works offline; AI/tickets unavailable offline, with user-visible status. Keep last good snapshot; no forced cloud sync.

Printing: preview uses physical mm dimensions, margins, rule, width, gap, orientation and print CSS; wait for fonts and measurement, not DOM resize alone. One resolved semantic plan for numbering/marks/choice rules; one measured page plan for preview/browser print/print-ready HTML. Derive placements rather than persist pixel positions. Student mode default; keys separate output and physically omit all answer-only content in student serialization (including hidden attributes). Teacher key includes same labels/marks and unverified answer warnings. DOCX editable export uses sections/tables where appropriate, same semantics and widths; Word can repaginate because font/platform differ. No claim of pixel parity; if independent layout not faithfully supportable yet, label DOCX simplified layout and offer exact printable PDF/browser print instead; never silently change column order. Keep old DOCX for legacy continuous until replacement passes tests. A4/A5/B5/Legal, portrait/landscape, two-up, mixed regions, long groups, tables and grids all in matrix.

## 4. Data model and contracts (proposed additive v3)

The following TypeScript is design pseudocode, not code committed. Keep existing `QuestionPaper.questions` as the only content store and current flat order as canonical semantic reading order. Layout ownership stores references only. No second editable copy. One atomic command validates references, rebuilds order, preserves section rules and updates revision/blueprint.

```ts
type ColumnId = string;
type RegionId = string;
type QuestionId = string;
interface ColumnSpec {
  id: ColumnId;
  widthWeight: number; // positive; normalized across usable width
  questionIds: QuestionId[]; // independent mode only; unique ownership
}
interface LayoutRegion {
  id: RegionId;
  mode: 'continuous' | 'independent';
  scope: 'questions' | 'page'; // legacy first-header scope only
  gapMm: number;
  rule: boolean;
  columns: ColumnSpec[]; // v1 product 1–2, logical reading order
  continuousQuestionIds?: QuestionId[]; // continuous only
  breakBefore?: 'auto' | 'page';
}
interface PaperLayout {
  version: 1;
  regions: LayoutRegion[];
}
// Existing QuestionPaper gains optional layout?: PaperLayout
// Existing section heading can remain a block; persist explicit membership
// only when moving across regions is needed, never infer from screen position.
interface SectionMembership { sectionId: QuestionId | null; questionId: QuestionId }
interface LayoutPlacement {
  regionId: RegionId; columnId: ColumnId; pageIndex: number;
  questionId: QuestionId; subRange?: {start: number; end: number};
  continuation?: boolean;
}
interface LayoutDiagnostic {
  code: 'oversize' | 'orphan' | 'invalid-width' | 'missing-font' | 'invalid-owner';
  questionId?: QuestionId; regionId?: RegionId;
}
interface LayoutPlan {
  revisionId: number; placements: LayoutPlacement[];
  diagnostics: LayoutDiagnostic[]; pageCount: number;
}
```

Invariants: every current question (including section/passage blocks) owned exactly once; no unknown IDs, no duplicate lane/region IDs, no content duplicated across lanes, region width valid, all references remapped on copy, no orphaned section dependencies. Continuous IDs preserve existing order; independent flatten region→lane→IDs matches canonical order. Section membership is initially derived from existing markers; when moving across an incompatible boundary require explicit choice and rebuild markers/metadata so blueprint semantics remain valid. If an exam cannot represent a split section safely in flat ordering, reject that move with a clear explanation instead of creating ambiguous membership. A later explicit section-membership field must have its own migration and all consumers updated. Never persist measured physical page index as ownership.

```ts
type PaperCommand =
  | { type:'column.move'; regionId:string; columnId:string;
      destinationRegionId:string; beforeColumnId?:string }
  | { type:'column.resize'; regionId:string; weights:number[]; gapMm?:number }
  | { type:'column.duplicate'; regionId:string; columnId:string; withContent:boolean }
  | { type:'column.merge'; regionId:string; columnIds:string[]; orderedIds:string[] }
  | { type:'question.move'; questionIds:string[]; regionId:string;
      columnId?:string; beforeId?:string; afterId?:string }
  | { type:'layout.changeMode'; regionId:string; mode:'continuous'|'independent' };
// command result: next paper + affected IDs + explicit warnings, or typed error
// execution: expectedRevision required; no-op leaves revision unchanged
interface SavedBlock {
  id:string; title:string; paperLang:'bn'|'ar'|'en';
  kind:'question'|'group'|'section'; questions:PaperQuestion[];
  className?:string; subject?:string; topic?:string; favorite?:boolean;
  createdAt:string; updatedAt:string; lastUsedAt?:string; usageCount:number;
}
interface UserDefaults {
  version:1; remember:boolean;
  perContext:Record<string, Partial<Pick<PaperSettings,
    'size'|'orientation'|'marginMm'|'fontSizePt'|'lineSpacing'|
    'questionGapPx'|'headerTemplate'|'columns'|'columnScope'|'useLocalDigits'|
    'numberingStyle'>>>;
  lastQuestionKind?:QuestionKind;
}
interface StoredEnvelope<T> {
  version:number; generation:number; committedAt:string; data:T;
}
// Per dataset and paper revision; recovery chooses latest valid commit, not just backend.
```

Ticket persistence: existing status and fields retained. Add bounded monotonic incoming event seq, server-side stable principal, read receipt; timestamps UI only, not ordering authority.

```ts
type Role = 'teacher'|'admin'; // teacher is unauthenticated capability mode
interface TicketV2 {
  id:string; ticketCode:string; status:'open'|'in_progress'|'solved';
  createdAt:string; updatedAt:string; solvedAt:string|null;
  incomingSeq:number; archivedAt?:string; version:number;
  // existing message/category/contact/note/consent-safe diagnostic metadata
}
interface TicketReadReceipt {
  adminId:string; ticketId:string; readThroughSeq:number; readAt:string;
}
interface AdminTicketSummary {
  unread:number; unresolved:number; open:number;
  inProgress:number; solved:number; asOf:string;
}
interface AIContext {
  paperId:string; baseRevision:number; scope:'paper'|'region'|'question';
  targetIds:string[]; subject:string; className:string; topic?:string;
  language:'bn'|'ar'|'en'; purpose:PaperPurpose; prompt:string;
  // sanitized minimal blueprint/slot constraints and selected source content
}
```

API proposals (all admin endpoints authorized **server-side**, no-store responses):
- `GET /api/admin/session`: role/expiry only from verified session, unauthorized gives 401; no ticket data.
- `GET /api/admin/tickets/summary`: exact role-scoped counts, independent of filters; 401/403 on unauthorized.
- Existing list endpoint adds unread per ticket and pagination/filter; metadata only until detail. `GET /api/admin/tickets/:id` detail; `POST /api/admin/tickets/:id/read` body observed incomingSeq; atomic max(existing cursor, validated observed seq). Never mark newer unseen event.
- Existing PATCH accepts allowed status/note and version (409 on conflict); delete explicit retention/confirmation; preferably archive after solved.
- Existing POST feedback accepts idempotency key scoped to submission, validates consent and size; transaction creates ticket with unique sequence and event. Return saved receipt only after commit; duplicate returns same receipt, delivery email independent. 503/retry if persistence unavailable. Rate-limit via durable/shared mechanism on serverless.
- Reuse existing AI routes, add validated context and request ID; maintain backwards-compatible legacy quick prompt input during transition. Progress events use versioned stage and sanitized error code; no provider secrets in return. Request timeout shorter than deployment limit; cancellation and cleanup.
- Durable store abstraction with local JSON adapter for single-process development; production database adapter selected after approval (existing MONGODB_URI suggests MongoDB but dependency/schema not implemented). Unique ticket code/idempotency constraints, ticket status index, unique adminId+ticketId receipt, atomic sequence/session and concurrency. Avoid storing large screenshots or raw paper snapshots unless purpose/retention authorized. Use authenticated session with secure HTTP-only SameSite cookies + CSRF protection for mutations or keep short-lived in-memory bearer with durable validation; choose after deployment review. Never persist admin bearer in localStorage.

## 5. Migration and backward compatibility (release gate)

1. Snapshot every accessible legacy paper, bank, patterns, profile and user settings in test fixtures; anonymized/no real exam text. Preserve existing IDB database name and keys, legacy localStorage fallback. Backup before first v3 write; recover rather than deleting legacy keys.
2. `migratePaper(input)` pure, version-dispatched, idempotent. v0/v1/v2 without layout stays in legacy continuous mode with identical columns/scope/size/orientation/gap defaults (7 mm) and IDs. Do not automatically convert measured page partitions to independent lanes. Generate stable layout IDs deterministically on explicit upgrade or derive transient legacy view; preserve unknown fields in lossless backup envelope. Future-version input fail read-only with export path, not normalize destructively.
3. Upgrade on first explicit layout edit, or new papers start v3; freeze original until migration verified. Keep legacy question array and settings.columns for compatibility; disallow old writers from editing unsupported independent data, or export explicitly labeled legacy flattened copy with confirmation rather than overwrite v3.
4. Import modes: Restore backup (preserve IDs, timestamps, revision, all known fields; validate/merge collisions explicitly); Import copy (new paper ID and remap question/nested IDs and layout/blueprint references). Single paper vs full backup parser must be versioned, documented and tested. A malformed record isolated, shown with recovery text; never replace entire store with sample silently.
5. Persist original and new envelope in atomic transaction, validate count, IDs, texts, formatting, marks, answers, language, questions/parts and layout before activating; retain previous versions until explicit cleanup. Include storageGeneration separate from schemaVersion/revisionId.
6. Reconcile IDB and fallback using committed generations; for older unversioned ambiguous conflicts offer recover both copies instead of guessing. Browser fallback data never silently erased. Multi-tab stale writer: compare generation, prompt reload/duplicate or merge only non-overlapping changes explicitly.
7. Ticket migration only from existing accessible local/file store with approval, preserve ticket codes/status/times, assign incoming sequence, document whether existing open tickets start unread (recommend yes) and solved tickets initial read (recommend yes); rehearsal and count/hash reconciliation, one-time idempotent importer. Files in prior ephemeral instances may be unrecoverable; don't promise migration of inaccessible history.
8. Backout: feature gate new UI/edits but keep schema reader and stored v3 data; rollback only to compatible build. If necessary export flattened copies separately, never destructive downgrade. No writes to real databases until approval and backup verification.

## 6. Delivery plan: GitHub issue/PR-ready phases

Paths marked **new** are proposals. Existing paths were inspected at pinned commit unless otherwise noted. Each PR is small, independently reviewable, with existing golden tests retained. Avoid editing entire 3,000+ line editor in one PR; extract only the changed behavior. Estimates are rough engineering effort for one experienced contributor, excluding approvals, provider access and visual QA.

| Phase | Priority | Scope | Estimate | Dependency |
|---|---|---|---:|---|
| 0 | P0 | Reproducible baseline, fixtures, tests, diagnostics | 2–3 days | approval |
| 1 | P0 | Migration + autosave recovery + canonical semantics | 4–6 days | 0 |
| 2 | P0 | AI runtime repair and contextual contract | 3–5 days | 0, transaction safety from 1 |
| 3 | P1 | Independent columns and shared pagination/print | 6–10 days | 1 |
| 4 | P1 | Paper-first editor, touch/keyboard and settings cleanup | 4–6 days | 3 foundation |
| 5 | P1 | Durable support, badges, admin home | 4–7 days | 0; DB/session approval |
| 6 | P2 | Smart defaults, reusable blocks, commands | 3–5 days | 1,4 |
| 7 | P2 | Multilingual polish, teacher home, print regression | 3–5 days | 3–6 |
| 8 | Gate | Release candidate, staged migration and QA | 2–4 days | all scoped phases |

Estimated 31–51 engineer-days; no delivery date promised. P0 can land first without all redesign features. A ticket storage fix can proceed separately from column work once approved. Keep feature flags only for risky migration/layout rollout, remove temporary flags after stability.

### PR-00 — Baseline and test harness (P0)

- `package.json`: preserve existing test command, add focused test scripts and browser runner only if necessary; use existing lockfile if present, approved dependency versions.
- `tests/golden-check.ts`: retain current cases; add minimal known failing layout and import fixtures as documented TODO/reproduction or isolated failing test before fixes (don't greenwash).
- **New** `tests/fixtures/`: anonymized v1/v2 papers incl mixed languages, optional marks, all question kinds, two-up, backup/bank; expected snapshots.
- **New** `tests/layout.test.ts`, `tests/storage.test.ts`, `tests/export.test.ts`, `tests/ai.test.ts`, `tests/tickets.test.ts`: initial failing cases then fixes with respective PRs.
- **New** `.github/workflows/ci.yml` if no existing equivalent: install locked deps, lint/typecheck, test, build, browser tests in suitable job; don't introduce deployment.
- `README.md`: documented supported Node version, local test instructions, env variable names only; note staging/live gates.
- `server.ts`, `api/index.js`, `vercel.json`, `vite.config.ts`: read-only diagnosis first; verify build and route response type locally/staging. Inspect actual CI workflow before creating duplicate.

Acceptance: baseline recorded with exact commit and commands; all failures classified; new fixture tests reproducible; no secret, paid inference, or production mutation.

### PR-01A — Versioned paper persistence and safe import (P0)

- `src/types.ts`: optional additive layout/version/default model types; compatible old readers documented.
- `src/domain/paperEngine.ts`: validate revision, immutable command boundary, migration integration; retain existing operations/AI transactions.
- **New** `src/domain/paperMigration.ts`: validation, deterministic migration, remap IDs, copy vs restore, downgrade refusal.
- `src/utils/idb.ts`: atomic initial migration, generation envelopes, per-key write queues, newest committed fallback reconciliation, blocked-version handling, recoverable errors.
- `src/utils/storage.ts`: handle migration errors/corrupt records, backup envelope/restore semantics, active paper metadata; never silent sample replace on corruption.
- `src/export/html.ts`: separate versioned paper parser (extract into **new** `src/domain/paperSerialization.ts` if useful); preserve all typed fields and references. Keep HTML render independent of import code.
- `src/App.tsx`: hydration gate, dirty/revision handling, per-paper save status, flush/retry, conflict UI, full backup restore/recover; retain current paper/bank/pattern handlers.
- `src/components/SaveStatusBadge.tsx`: honest pending/saved/error with retry/backup and mobile visibility.
- `tests/storage.test.ts`, `tests/export.test.ts`: reload from IDB, fallback recovery, ID preservation, collision handling, v3 read-only unknown-version.

Acceptance: all migration fixtures round-trip losslessly in restore mode; new IDs/remapped references only for copy; simulated quota/reload/multi-tab cases preserve last committed data; no writes until hydration completes.

### PR-01B — Canonical semantic document (P0)

- `src/domain/documentModel.ts`: compute section memberships, canonical numbering (restart/style/local digits/override), marks and optional rules; separate student data projection from teacher answers.
- `src/utils/numbering.ts`, `src/utils/storage.ts`, `src/utils/quality.ts`, `src/domain/examBlueprint.ts`: one marks/numbering source; warnings for ambiguity and missing answer; retain typed question semantics.
- `src/components/PaperPreview.tsx`, `src/export/html.ts`, `src/export/docx.ts`: consume semantic plan, no divergent numbering; fix spacing parity where viable; student mode physically strips answer-only content. Keep legacy print layouts until P3.
- `src/domain/questions.ts`: validate typed invariants without silently repairing historical user content; report issues.
- Existing tests + export fixtures: marks, optional choices, answer indices, group/CQ total, section restarts, Bengali/Arabic.

Acceptance: same question IDs, labels and marks across student view, print-ready HTML, teacher key and DOCX text; no student answer leakage; existing data unchanged.

### PR-02 — AI service reliability and contextual requests (P0)

- `server.ts`: separate health configuration from actual approved test; validate provider model setting, deadline/fallback/NDJSON error boundaries and request IDs; no unnecessary provider rewrite. If extraction needed **new** `server/ai/gateway.ts`.
- `api/index.js`, `vercel.json`, `.env.example`: verify deployment contract and configurable model names; never add keys; document actual deadline. Change only if reproduced issue.
- `src/ai/client.ts`, `src/ai/providers.ts`, `src/ai/models.ts`, `src/ai/contract.ts`, `src/ai/intent.ts`, `src/ai/slotPlanner.ts`: unify context/request validator, structured constraint planning, error categories/abort; existing models validated, not guessed.
- **New** `src/ai/context.ts`: minimal scope resolution and prompt composition; mockable gateway.
- `src/domain/aiDiffs.ts`, `src/domain/paperEngine.ts`: apply scoped patches atomically only on matching revision; preserve teacher changes.
- `src/components/AIPanel.tsx`, `QuestionAIActions.tsx`, `AIProgressBanner.tsx`, `PaperEditorWorkspace.tsx`, `GuidedWorkspace.tsx`, `App.tsx`: converge UI on one orchestration; guided and quick routes share validation/review; selected scope displayed; progress/error/retry/cancel.
- `src/components/SettingsModal.tsx`, `AdminConsoleTab.tsx`: friendly status, advanced config only; sanitized diagnostic codes.
- `tests/ai.test.ts`, golden tests: mock success/timeout/429/no key/invalid JSON/wrong marks/type/duplicate/late result; mock no network. Staging test manual approval.

Acceptance: successful approved staging request with validated response; failed request never changes paper or lies about success; same constraints across entry points; explicit language and marks; no sensitive payload/log leak.

### PR-03A — Layout model + pure commands (P1)

- `src/types.ts`, `src/domain/paperMigration.ts`: implement layout version and reference invariants.
- **New** `src/domain/paperLayout.ts`: resolve legacy layout, validate owners/sizing, flatten semantic order; continuous→independent uses preview-derived lane membership only after explicit confirmation (across pages, collect same logical lane's items, show resulting reading order).
- `src/domain/paperEngine.ts`: add command operations move/swap/resize/merge/create/delete/reassign/duplicate, revision bumps and deep-copy; ensure existing add/delete/duplicate/reorder and AI transactions maintain layout ownership.
- `src/domain/examBlueprint.ts`, `src/domain/documentModel.ts`: preserve semantic membership/reordering and optional rules; reject ambiguous moves.
- `src/domain/paperSerialization.ts` or `src/export/html.ts`: v3 layout read/write/remap, full backup.
- `tests/layout.test.ts`: property checks no duplicates/loss, stable IDs, valid widths, atomic undo, ordering, section boundary.

Acceptance: pure commands and invariants pass independently of DOM; legacy layout unchanged until opted in; unsupported moves don't mutate.

### PR-03B — Pagination + print (P1)

- `src/utils/paginatePaper.ts`: keep legacy sequential API during migration; add independent lane cursors + ordered-region layout, split groups by subrange, width-aware measurement and oversized block diagnostics; guarantee termination.
- **New** `src/utils/layoutGeometry.ts`: mm to rendered px/twips, usable width/height, min widths, gap, RTL, size/orientation.
- `src/components/PaperPreview.tsx`: measure at actual lane width after fonts, cache by revision/width/content/style; render plan with stable placement IDs/continuations; empty drop targets; stable page count. Extract small region/lane renderer if helpful.
- `src/components/ZoomablePaperFrame.tsx`, `src/index.css`: zoom independent of measurement, overflow warnings, no-print handles, physical page CSS, print media.
- `src/export/html.ts`, `src/export/docx.ts`: semantic plan + measured print plan; editable Word width/order/spacing and explicit limitations, two-up rules.
- `tests/layout.test.ts`, `tests/export.test.ts`, browser print fixtures: compare rendered placements and output IDs; font delay/RTL/oversize test.

Acceptance: resizing A4 lane reflows it without moving ownership of other lane; independent overflow stays lane; mixed region and page break work; no clipped blocks in approved fixtures or clear blocking diagnostic; same logical marks/key order.

### PR-04 — Paper-first interaction and settings simplification (P1)

- `src/components/PaperEditorWorkspace.tsx`: default preview editable; paper options popover, contextual actions; replace forced split on selection by inline/sheet, optional inspector remains for complex kinds; use shared commands. Remove duplicate controls only after equivalent path tested.
- `src/components/PaperPreview.tsx`: column grip/divider, drag valid target, keyboard focus, touch move affordance; show active target only.
- **New** `src/components/ColumnControls.tsx`, `MoveQuestionSheet.tsx`: controlled width/gap and destination picker; pointer/touch/keyboard parity; accessible confirmation.
- `src/components/GuidedWorkspace.tsx`, `GuidedQuestionFields.tsx`, `FundamentalsWizard.tsx`: keep reusable structured forms, expose guided setup from same editor; gradually retire competing full workspace only after feature parity.
- `src/App.tsx`, `src/components/SettingsModal.tsx`: shared actions, General default, Paper options separate, help and backup, admin authentication entry.
- `src/i18n/strings.ts`, `src/index.css`: translation labels/errors, logical CSS, focus styles, mobile 44px touch targets.
- Browser tests for all question kinds, undo, move, resize, portrait/landscape, 360px/768px/desktop, touch and keyboard.

Acceptance: starting a paper requires no wizard; selecting block doesn't force split; whole lane and question move via both pointer and menu; new UI loses no previous supported question operations; all edit actions undoable.

### PR-05 — Durable support tickets and role-aware badge (P1; persistence P0)

- `server.ts`: preserve existing feedback validations and admin endpoints; move store/auth work into repository/session modules without altering AI unrelated behavior.
- **New** `server/support/ticketRepository.ts`, `server/support/ticketService.ts`, `server/auth/adminSession.ts`: interface + local adapter, approved durable adapter, atomic mutations, migration script, auth, version conflict, read receipts, count endpoint and authorization.
- `package.json`, env docs: only approved needed database dependency; production fail clear when missing; no secret values.
- **New** `src/support/client.ts`, `src/support/useTicketSummary.ts`, `src/support/AdminSessionContext.tsx`: centralized session and polling, invalidate on mutation, visibility/backoff, role gates; no admin token in localStorage.
- `src/App.tsx`: badge on desktop/mobile Settings, admin home entry; hide on logout/expiry without flashing cached value.
- `src/components/SettingsModal.tsx`, `AdminConsoleTab.tsx`: same badge in Support section, unread/unresolved filter, detail read acknowledgement, preserve model config. Admin session stays live outside modal.
- `src/components/FeedbackModal.tsx`: idempotency receipt, opt-in diagnostics preview, honest save vs email status, retry.
- `src/i18n/strings.ts`: unread/unresolved labels and accessibility text.
- `tests/tickets.test.ts`: auth/roles/races/idempotency/new event/read status/session boundaries/durable restart; browser badges.
- **New** `docs/support-migration.md`: retention and import/reconciliation runbook, rollback.

Acceptance: new ticket increments admin badge within 30s foreground; read reduces unread only; solve reduces unresolved only; no count exposure to anonymous; process restart/two-instance tests pass with durable adapter. No admin cloud migration until separate approval.

### PR-06 — Repeat-work productivity (P2)

- `src/types.ts`, `src/data/patterns.ts`, `src/utils/storage.ts`: UserDefaults model/resolver; explicit remember/reset; school profiles and localization preserved.
- **New** `src/domain/defaults.ts`: deterministic field precedence and no overwrite of existing paper.
- `src/components/BankModal.tsx`, `QuestionTemplatePicker.tsx`, `src/data/questionTemplates.ts`, `src/domain/paperEngine.ts`: unify bank/block insertion, sections, deep copies, favorites/recent, context target, preserve legacy bank items.
- `src/utils/idb.ts`, `src/App.tsx`: saved block persistence/migration and backup; no second unsynchronized content store.
- **New** `src/commands/registry.ts`, `src/components/QuickCommandMenu.tsx`: localized command definitions, context predicates, keyboard/IME safety; shared operations.
- `src/components/PaperEditorWorkspace.tsx`, `src/components/SettingsModal.tsx`, `src/i18n/strings.ts`: command launcher, defaults reset/preview, fast insert/duplicate.
- Tests: precedence, custom/blank fields preserved, favorites, section clone IDs, layout insertion, no AI request for deterministic command.

Acceptance: repeat paper defaults saved only on opt-in; reusable blocks insert independently; commands discoverable in all 3 languages; no mandatory new screens.

### PR-07 — Role-specific home and multilingual QA (P2)

- `src/components/LandingPage.tsx`, `src/App.tsx`: minimal first-use and returning home; resume recent paper directly, separate admin home only authenticated.
- **New** `src/components/TeacherHome.tsx`, `src/components/AdminHome.tsx` if needed; avoid duplicated ticket fetching, derive from same hook and existing paper state.
- `src/i18n/strings.ts`, `src/utils/numbering.ts`, `src/data/patterns.ts`, `src/components/MathText.tsx`, `PaperPreview.tsx`, `src/index.css`, `src/export/html.ts`, `src/export/docx.ts`: full Bengali/Arabic/English QA; bidi, mixed language, number style, font loading; translate strings moved out of component ternaries as touched.
- Browser tests and print fixture suite: keyboard/RTL/mixed-language, long text, no clipping, localized badge/status, role navigation.

Acceptance: first paper without account, resume in one action, admin sees role-specific support actions only when verified; Arabic/ Bengali paper text and diacritics preserved in preview/printing and editable Word; no forced language conversion.

### PR-08 — Release gate (not deployment authorization)

- `README.md`, **new** `docs/release-checklist.md`: exact commands/results, migration rehearsal, known limitations, manual support/AI tests and rollback.
- CI/test files: run original golden suite + focused tests + browser suite + build and typecheck; compare old fixture outputs and new layout screenshots/PDF text.
- Run approved staging smoke tests on same hosting shape; test real configured provider if separately approved, multi-instance storage, print at 100%.
- Present release candidate and user review with explicit go/no-go; no production deployment without approval.

## 7. Acceptance criteria and regression test matrix

Each ID is an issue acceptance checklist item. Automated tests use deterministic fakes, no paid API calls. Browser tests use seeded anonymized storage. Manual tests are required for actual print/Word/IME/provider integration.

| ID | Scenario / Given–When–Then | Test layer |
|---|---|---|
| DATA-01 | Given a v1/v2 backup with IDs and all question types, restore then reload; texts, nested IDs, marks, answer keys, language, inline formatting, settings/blueprint match original. | unit / IDB |
| DATA-02 | Import as copy of v3; new paper/child IDs and valid remapped layout/blueprint, original unchanged. | unit |
| DATA-03 | Unknown future version or malformed paper; read-only recovery/export, no sample overwrite. | unit / UI |
| DATA-04 | Newer fallback write + stale IDB, restart; latest valid commit recovered; ambiguous legacy versions retained. | simulated IDB |
| DATA-05 | Quota/transaction failure; error visible, previous good revision recoverable; retry and JSON backup work. | browser |
| DATA-06 | Fast edits, late save completion, bank save while paper fails, multi-tab conflict; no stale overwrite or false Saved. | integration |
| DATA-07 | Empty saved collection, blocked upgrade, corrupt individual record, offline reopen; recover/explicit new not silently replace. | integration |
| COL-01 | Legacy one/two-column continuous fixture produces same order/header/breaks; no automatic independent conversion. | unit / visual |
| COL-02 | Move entire independent lane including empty and continuation blocks; IDs exactly once, width moves with lane, order changes predictably, undo/redo restores. | unit / browser |
| COL-03 | Swap lanes in RTL; logical start is right, labels consistent, no duplicate/lost content. | browser |
| COL-04 | Resize with pointer/keyboard/numeric control; weights valid, other lane retains ownership, reflow ends, one undo. | unit / browser |
| COL-05 | Drag question into empty lane; persists after reload and resize; not append to first column. | browser |
| COL-06 | Move selected multiple questions across lanes/regions; preserve internal order; correct placement before/after/start/end. | unit / browser |
| COL-07 | Mobile tap Move to destination, keyboard focus return, screen reader announcement; same result as drag. | browser / manual |
| COL-08 | Switch continuous→independent with preview; accept/cancel, no changes on cancel; merge explicit order. | unit / browser |
| COL-09 | Delete nonempty lane; must choose destination, cancellation no-op; duplicate content creates independent IDs. | unit |
| COL-10 | A5 portrait narrow margins, Legal landscape, resize and rotation; clamp or warn, no negative geometry, no lost content. | unit / visual |
| COL-11 | 150+ questions and split group continuation; each sub-item exactly once, parent not split into separate semantic questions; no infinite loop. | unit |
| COL-12 | Tall indivisible block/section heading at bottom; keep with next or explicit overflow diagnosis; never silently clip. | unit / visual |
| COL-13 | Full-width passage then two lanes, page break and overflow; regions order stable; independent lane flows same column next page. | unit / visual |
| COL-14 | Move across optional section; explicit confirm or rejection; marks/blueprint update correctly, undo restores. | unit |
| COL-15 | Add/duplicate/delete/reorder from old editor or AI insertion on v3; ownership and order always valid. | unit / integration |
| AI-01 | Blank and selected-context generation, exact counts/types/marks/lang with mock valid response; preview then one commit. | unit / UI |
| AI-02 | Malformed JSON, missing CQ parts, duplicate MCQ options, invalid answer, wrong totals, language mismatch; reject or validated repair only, explain failures. | unit |
| AI-03 | Offline/no key/401/429/timeout/stream interruption; clear reason, cancel/retry, original paper unchanged. | integration |
| AI-04 | Change paper/selection while generation active, older response arrives after cancel; reject conflict, no mutation. | unit / UI |
| AI-05 | Selected revise only sends minimal context, no unrelated private text or secret; teacher reject leaves exact original. | unit |
| AI-06 | Arabic/Bengali prompt + mixed paper, validate correct target language and preserve custom content; explanation doesn't modify question. | mock / manual |
| AI-07 | Approved staging health and actual inference test, NDJSON completion within deadline; no log/API secret. | manual |
| SUP-01 | Anonymous requests summary/list/detail/read/status/admin config; 401/403, no admin data/count. | API |
| SUP-02 | New ticket saved by visitor; logged-in admin sees badge count +1; teacher never sees badge; active poll within 30s. | API / browser |
| SUP-03 | Open detail and read ack; unread -1, unresolved unchanged; solve unresolved -1, read unchanged. | API |
| SUP-04 | New incoming seq after opening detail; old ack does not read new event; own status edit not unread. | API race |
| SUP-05 | Duplicate send/idempotency; unique ticket code, one ticket, durable restart and two instances consistent. | DB integration |
| SUP-06 | Log out/session expires/poll errors; clear restricted count, unknown/stale indicator not false zero, stop polling. | browser |
| SUP-07 | Existing ticket migration open/solved initialization, exact count/code/status parity, no unresolved auto-deletion. | migration |
| SUP-08 | Optional diagnostics consent off, SMTP fails, DB unavailable; no private data; honest saved/delivery states; retry receipt prevents duplicate. | API / UI |
| UX-01 | New paper and resume from home, no auth/AI needed; no split auto-open; complex question types still editable. | browser |
| UX-02 | Paper options size/rotation/gap, mobile sheet and keyboard; controls share state, one commit. | browser |
| UX-03 | Commands filter in all languages; disabled reason; IME composition not interrupted; Escape restores focus. | browser / manual |
| UX-04 | Remember defaults opt-in, explicit field beats preset/profile, custom/blank value not changed on locale switch. | unit |
| UX-05 | Save bank section, insert twice, edit/delete copy, original block untouched; usage metadata correct. | unit / browser |
| LANG-01 | UI Arabic RTL, Bengali/English LTR, independently set paper language; no custom values overwritten. | browser |
| LANG-02 | Mixed Arabic/Bengali/Latin/math, diacritics and conjuncts fit, localized numbering/restart consistent. | visual / manual |
| PRINT-01 | All paper sizes/orientations, margins, line/question spacing and rules; print excludes editor controls; no clipping/no unexpected extra page. | PDF / visual |
| PRINT-02 | Student export contains no correct option, hidden key metadata, answer-only text; teacher key labels/marks exactly match semantic plan. | unit / output scan |
| PRINT-03 | Optional questions and CQ/group marks, changing columns does not change totals unintentionally; teacher key independent of reflow. | unit |
| PRINT-04 | HTML shares measured placements where exact layout supported; Word preserves widths/order/semantics or explicitly labeled simplified export. | integration / manual |
| PRINT-05 | Two-up landscape, font loading delayed, long grouped items, table/grid/drawing, bidi mixed; no overlap; explicit unsupported combination warning. | visual / PDF |
| PERF-01 | 100-question paper on reference mobile, resize/drag/rapid edits; benchmark targets, no long freeze, save completes. | performance |
| A11Y-01 | Keyboard-only add/edit/move/print/settings; touch targets, focus, modal escape, screen reader names/count and contrast. | browser / manual |

Suggested implementation testing stack: use existing tsx + node assertions for pure tests (no extra dependency unless beneficial), fake IndexedDB or browser fixture for storage, mock server repository in API tests, one Playwright-style browser suite only if approved. Keep fixtures deterministic, no real API keys, no real exam data. Snapshot semantic IDs and physical placements separately; PDF comparison should check text/marks plus visual clipping and bounding boxes, not exact bytes/font-specific image hashes.

CI commands from baseline: `npm run lint` (tsc --noEmit), `npm run typecheck`, `npm test`, `npm run build`. On full approved checkout add focused and browser commands documented in package.json. Reuse existing CI if any. A successful build alone isn't acceptance.

## 8. Out of scope / decision log

- No mandatory teacher accounts, school-wide collaboration, student testing portal, grading system, push notifications, realtime multiuser canvas or paid AI subscriptions.
- No arbitrary pixel-positioned column boxes, arbitrary page sizes per page or unlimited column count in first release. Start 1–2 independent lanes and mixed regions; extend only for genuine exam patterns.
- No automatic AI rewriting, answer invention, curriculum accuracy guarantees, or autonomous exam publishing.
- No external analytics collecting paper/teacher details by default, no database secret changes or production migration without explicit approval.
- No breaking saved papers to simplify implementation. No change of provider merely because a model name looks unusual; reproduce actual cause.
- Product assumptions: “ticket” means feedback/support ticket; admin is existing single owner, teacher work remains browser-local; column movement means entire structured lane with contents including across compatible regions, not arbitrary desktop-publishing canvas; one canonical reading order; independent Word export may initially be labeled simplified. These are proposed design choices for owner verification, not implemented decisions.

## 9. Approval checklist / Definition of done

- [ ] Owner approves paper-first workflow and structured independent lanes (includes exact mobile move and column resize behavior).
- [ ] Owner approves v3 data migration/recovery compatibility strategy and backup policy.
- [ ] Owner approves staging AI diagnostic calls and any provider configuration change separately.
- [ ] Owner approves durable admin store/session strategy, retention and test migration separately.
- [ ] Review PR-00 baseline and P0 fixes before editor redesign; original golden suite preserved.
- [ ] All scoped acceptance tests pass; screenshots/print fixtures reviewed in Bengali/Arabic/English; staging AI and support smoke tests documented.
- [ ] Existing local papers restored/reloaded without loss using fixtures and approved safe test data; rollback rehearsed.
- [ ] Preview release and limitations communicated; explicit approval before production deployment.

**Recommended first approval:** PR-00 and PR-01A (test baseline + paper preservation). They unlock every subsequent feature and are deliberately separate from production deployment. Then PR-02 AI reliability, PR-03 columns, PR-05 durable support in approved order. A “best” application is one teachers can trust, use quickly, and understand without training; extra features must earn their place.
