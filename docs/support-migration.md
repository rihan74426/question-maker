# Support Tickets Durable Storage Migration Runbook

## Current Status
- Single-process development uses the atomic local JSON store (`server.ts`: `readAdminStore` / `writeAdminStore`).
- Tickets now carry backward-compatible optional fields:
  - `incomingSeq`: monotonic incoming event sequence (defaults to `1` for legacy records)
  - `readThroughSeq`: monotonic admin read receipt watermark (`0` for unread open/in-progress legacy records; `incomingSeq` for already solved records)
  - `version`: optimistic concurrency version incremented on each `PATCH /api/admin/tickets/:id` (returns `409 Conflict` on mismatch)
- Admin summary counts are served via `GET /api/admin/tickets/summary` (server-side `requireAdmin`, `no-store`).
- Read acknowledgements are served via `POST /api/admin/tickets/:id/read` with atomic `Math.max(currentRead, observedSeq)`.

## Production Database Cutover (Requires Approval)
Before deploying across multiple serverless instances (e.g., Vercel):
1. Select a durable database adapter (MongoDB via `MONGODB_URI`, Postgres/Cloud SQL, or Firestore).
2. Create unique constraints/indexes:
   - `tickets.ticketCode` (unique)
   - `tickets.idempotencyKey` (unique sparse, scoped to feedback submissions)
   - `tickets.status` (index for summary counts)
   - `ticketReadReceipts.(adminId, ticketId)` (unique compound)
3. Rehearse a one-time idempotent migration from any accessible local JSON backup:
   - Preserve exact `id`, `ticketCode`, `status`, `createdAt`, `updatedAt`, `solvedAt`, `adminNote`.
   - Assign `incomingSeq = 1`, `version = 1`.
   - Initialize `readThroughSeq = status === 'solved' ? 1 : 0`.
   - Compare total counts and per-status counts before flipping traffic.
4. Keep admin sessions in HTTP-only `SameSite` cookies or a durable session store (never `localStorage`).
5. Rollback plan: retain the JSON export backup read-only until production writes are verified across two consecutive restarts.
