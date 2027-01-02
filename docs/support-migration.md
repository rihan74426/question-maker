# Support Tickets Durable Storage Migration Runbook

## Current Status (Verified 2027-01-01)
- **Durable adapter implemented**: `src/support/store.ts` provides `MongoSupportStore` when `MONGODB_URI` is configured (with `FileSupportStore` local atomic-JSON fallback only when `MONGODB_URI` is unset).
- **Live Atlas health verified**: `GET /api/health` runs a real database ping and reports `adminStorageBackend: "mongodb"`, `adminStorageOk: true`, and `GET /api/admin/status` reports `storageBackend: "mongodb"`.
- **Indexes & constraints enforced automatically on initialization**:
  - `tickets.id` (unique)
  - `tickets.ticketCode` (unique)
  - `tickets.idempotencyKey` (unique, sparse)
  - `tickets.status` and `tickets.createdAt` (query/summary indexes)
  - `admin_sessions.tokenHash` (unique — raw session tokens are never stored; SHA-256 hashes only)
  - `admin_sessions.expiresAt` (TTL index, `expireAfterSeconds: 0`)
- **Concurrency & safety guarantees**:
  - Atomic `nextTicketSeq` counter (`$inc`).
  - Optimistic concurrency on `PATCH /api/admin/tickets/:id` (`{ id, version }`, returns `409 Conflict` on mismatch).
  - Atomic monotonic read watermark (`$max: { readThroughSeq }`) via `POST /api/admin/tickets/:id/read`.
  - Strict literal query filters (NoSQL injection safe).
  - `GET /api/admin/backup` (protected by `requireAdmin`) exports tickets, counters, and metadata **excluding** `adminPasswordHash`.
- **Legacy migration helper**: `planSupportMigration()` in `src/support/store.ts` deduplicates legacy JSON exports by `id`, `ticketCode`, and `idempotencyKey`, advances `nextTicketSeq`, initializes `incomingSeq`/`version`/`readThroughSeq`, and is covered by golden check Section 23.

## Rehearsal & Rollback Procedure (Human Operator Step)
1. **Export pre-cutover backup**: Authenticate as admin (`ADMIN_PASSCODE`) and download `GET /api/admin/backup` (plus retain any prior local JSON file read-only).
2. **Verify counts after any migration**: Compare total ticket count and per-status counts (`open`, `in_progress`, `solved`) via `GET /api/admin/tickets/summary` before and after migration.
3. **Check persistence across restarts**: Submit one test ticket, restart/redeploy the server, and verify the ticket and admin session remain intact.
4. **Rollback plan**: Retain the read-only JSON backup until production writes are verified across two consecutive restarts/deployments.
5. **Security note**: Keep `MONGODB_URI`, `ADMIN_PASSCODE`, and provider API keys strictly in server environment variables (never in client code or `localStorage`).
