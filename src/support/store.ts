import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { MongoClient, type Collection, type Db } from 'mongodb';
import {
  DEFAULT_TEXT_FALLBACK_MODELS,
  DEFAULT_VISION_FALLBACK_MODELS,
  normalizeModelList,
} from '../ai/models.ts';

export type TicketStatus = 'open' | 'in_progress' | 'solved';

export interface ReportTicket {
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

export interface AdminConfigRecord {
  textModels?: string[];
  visionModels?: string[];
  adminPasswordHash?: string;
}

export interface AdminStoreData extends AdminConfigRecord {
  nextTicketSeq: number;
  tickets: ReportTicket[];
}

export interface TicketListCounts {
  all: number;
  open: number;
  in_progress: number;
  solved: number;
  unread: number;
}

export interface TicketSummary {
  unread: number;
  unresolved: number;
  open: number;
  inProgress: number;
  solved: number;
  asOf: string;
}

export interface CreateTicketInput {
  id: string;
  type: string;
  message: string;
  contact: string;
  diagnosticsSummary?: ReportTicket['diagnosticsSummary'];
  hasPaperSnapshot: boolean;
  hasScreenshot: boolean;
  idempotencyKey?: string;
  nowIso: string;
}

export interface CreateTicketResult {
  ticket: ReportTicket;
  duplicate: boolean;
}

export interface UpdateTicketInput {
  id: string;
  expectedVersion?: number;
  status?: TicketStatus;
  adminNote?: string;
  nowIso: string;
}

export type UpdateTicketResult =
  | { kind: 'ok'; ticket: ReportTicket }
  | { kind: 'not_found' }
  | { kind: 'conflict'; currentVersion: number };

export interface MigrationPlan {
  totalSource: number;
  totalNormalized: number;
  dedupedCount: number;
  byStatus: Record<TicketStatus, number>;
  nextTicketSeq: number;
  tickets: ReportTicket[];
}

export const MAX_TICKETS = 500;
export const ADMIN_SESSION_TTL_MS = 12 * 60 * 60 * 1000;

export function hashSessionToken(token: string): string {
  return crypto.createHash('sha256').update(token, 'utf8').digest('hex');
}

export function getTicketIncomingSeq(t: Pick<ReportTicket, 'incomingSeq'>): number {
  return typeof t.incomingSeq === 'number' && Number.isFinite(t.incomingSeq) && t.incomingSeq > 0
    ? Math.floor(t.incomingSeq)
    : 1;
}

export function getTicketReadSeq(t: Pick<ReportTicket, 'incomingSeq' | 'readThroughSeq' | 'status'>): number {
  if (typeof t.readThroughSeq === 'number' && Number.isFinite(t.readThroughSeq) && t.readThroughSeq >= 0) {
    return Math.floor(t.readThroughSeq);
  }
  return t.status === 'solved' ? getTicketIncomingSeq(t) : 0;
}

export function getTicketVersion(t: Pick<ReportTicket, 'version'>): number {
  return typeof t.version === 'number' && Number.isFinite(t.version) && t.version >= 1
    ? Math.floor(t.version)
    : 1;
}

export function isTicketUnread(t: Pick<ReportTicket, 'incomingSeq' | 'readThroughSeq' | 'status'>): boolean {
  return getTicketReadSeq(t) < getTicketIncomingSeq(t);
}

export function enrichTicket(t: ReportTicket): ReportTicket & {
  incomingSeq: number;
  readThroughSeq: number;
  version: number;
  unread: boolean;
} {
  const incomingSeq = getTicketIncomingSeq(t);
  const readThroughSeq = getTicketReadSeq(t);
  const version = getTicketVersion(t);
  return {
    ...t,
    incomingSeq,
    readThroughSeq,
    version,
    unread: readThroughSeq < incomingSeq,
  };
}

export function computeTicketCounts(tickets: ReportTicket[]): TicketListCounts {
  const counts: TicketListCounts = {
    all: tickets.length,
    open: 0,
    in_progress: 0,
    solved: 0,
    unread: 0,
  };
  for (const t of tickets) {
    if (t.status === 'open') counts.open += 1;
    else if (t.status === 'in_progress') counts.in_progress += 1;
    else if (t.status === 'solved') counts.solved += 1;
    if (isTicketUnread(t)) counts.unread += 1;
  }
  return counts;
}

export function computeTicketSummary(tickets: ReportTicket[], nowIso = new Date().toISOString()): TicketSummary {
  const counts = computeTicketCounts(tickets);
  return {
    unread: counts.unread,
    unresolved: counts.open + counts.in_progress,
    open: counts.open,
    inProgress: counts.in_progress,
    solved: counts.solved,
    asOf: nowIso,
  };
}

/**
 * Pure helper normalizing legacy JSON backup records for idempotent MongoDB cutover.
 */
export function normalizeLegacyTicket(raw: Partial<ReportTicket>): ReportTicket {
  const status: TicketStatus =
    raw.status === 'in_progress' || raw.status === 'solved' ? raw.status : 'open';
  const incomingSeq = getTicketIncomingSeq(raw);
  const readThroughSeq =
    typeof raw.readThroughSeq === 'number' && Number.isFinite(raw.readThroughSeq) && raw.readThroughSeq >= 0
      ? Math.floor(raw.readThroughSeq)
      : status === 'solved'
      ? incomingSeq
      : 0;
  const nowIso = new Date().toISOString();
  const id = typeof raw.id === 'string' && raw.id.trim() ? raw.id.trim() : `t_${crypto.randomBytes(8).toString('hex')}`;
  const ticketCode = typeof raw.ticketCode === 'string' && raw.ticketCode.trim() ? raw.ticketCode.trim() : `TKT-${id.slice(-5).toUpperCase()}`;
  const idem = typeof raw.idempotencyKey === 'string' && raw.idempotencyKey.trim()
    ? raw.idempotencyKey.trim().slice(0, 80)
    : undefined;

  return {
    id,
    ticketCode,
    type: typeof raw.type === 'string' ? raw.type : 'other',
    message: typeof raw.message === 'string' ? raw.message : '',
    contact: typeof raw.contact === 'string' ? raw.contact : '',
    status,
    adminNote: typeof raw.adminNote === 'string' ? raw.adminNote : '',
    createdAt: typeof raw.createdAt === 'string' && raw.createdAt ? raw.createdAt : nowIso,
    updatedAt: typeof raw.updatedAt === 'string' && raw.updatedAt ? raw.updatedAt : nowIso,
    solvedAt: status === 'solved' ? (typeof raw.solvedAt === 'string' ? raw.solvedAt : nowIso) : null,
    smtpSent: Boolean(raw.smtpSent),
    diagnosticsSummary: raw.diagnosticsSummary,
    hasPaperSnapshot: Boolean(raw.hasPaperSnapshot),
    hasScreenshot: Boolean(raw.hasScreenshot),
    incomingSeq,
    readThroughSeq,
    version: getTicketVersion(raw),
    ...(idem ? { idempotencyKey: idem } : {}),
  };
}

/**
 * Deduplicates by id, ticketCode, and idempotencyKey for safe repeatable migrations.
 */
export function planSupportMigration(source: Partial<AdminStoreData>): MigrationPlan {
  const rawTickets = Array.isArray(source.tickets) ? source.tickets : [];
  const seenIds = new Set<string>();
  const seenCodes = new Set<string>();
  const seenIdem = new Set<string>();
  const normalized: ReportTicket[] = [];
  let maxSeq =
    typeof source.nextTicketSeq === 'number' && Number.isInteger(source.nextTicketSeq) && source.nextTicketSeq >= 1001
      ? source.nextTicketSeq
      : 1001;

  const byStatus: Record<TicketStatus, number> = { open: 0, in_progress: 0, solved: 0 };
  for (const item of rawTickets) {
    if (!item || typeof item !== 'object') continue;
    const t = normalizeLegacyTicket(item);
    if (seenIds.has(t.id) || seenCodes.has(t.ticketCode)) continue;
    if (t.idempotencyKey && seenIdem.has(t.idempotencyKey)) continue;
    seenIds.add(t.id);
    seenCodes.add(t.ticketCode);
    if (t.idempotencyKey) seenIdem.add(t.idempotencyKey);
    const match = t.ticketCode.match(/^TKT-(\d+)$/);
    if (match) {
      const n = Number(match[1]);
      if (Number.isInteger(n) && n >= maxSeq) maxSeq = n + 1;
    }
    byStatus[t.status] += 1;
    normalized.push(t);
  }

  return {
    totalSource: rawTickets.length,
    totalNormalized: normalized.length,
    dedupedCount: rawTickets.length - normalized.length,
    byStatus,
    nextTicketSeq: maxSeq,
    tickets: normalized,
  };
}

function createEmptyStore(): AdminStoreData {
  return {
    nextTicketSeq: 1001,
    tickets: [],
  };
}

function sanitizeTicketCodeFallback(id: string): string {
  return `TKT-${id.replace(/[^a-zA-Z0-9]/g, '').toUpperCase().slice(-5)}`;
}

// =====================================================================
// File-backed fallback store (used when MONGODB_URI is not configured)
// =====================================================================
function resolveFileStorePath(baseDir: string): { dataDir: string; storePath: string } {
  const isVercel = Boolean(
    process.env.VERCEL || process.env.VERCEL_ENV || process.env.AWS_LAMBDA_FUNCTION_NAME
  );
  const dataDir = isVercel ? path.join(os.tmpdir(), 'qpm-data') : path.resolve(baseDir, '.data');
  const storePath = path.resolve(dataDir, 'admin-store.json');
  return { dataDir, storePath };
}

class FileSupportStore {
  private readonly dataDir: string;
  private readonly storePath: string;
  private readonly sessions = new Map<string, number>();

  constructor(baseDir: string) {
    const resolved = resolveFileStorePath(baseDir);
    this.dataDir = resolved.dataDir;
    this.storePath = resolved.storePath;
  }

  private assertConfined(): void {
    if (!this.storePath.startsWith(this.dataDir + path.sep)) {
      throw new Error('Store path escapes confined data directory');
    }
  }

  private read(): AdminStoreData {
    this.assertConfined();
    try {
      if (!fs.existsSync(this.storePath)) return createEmptyStore();
      const raw = fs.readFileSync(this.storePath, 'utf8');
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

  private write(data: AdminStoreData): void {
    this.assertConfined();
    fs.mkdirSync(this.dataDir, { recursive: true });
    const tmpPath = path.resolve(
      this.dataDir,
      `.admin-store.${process.pid}.${crypto.randomBytes(6).toString('hex')}.tmp`
    );
    if (!tmpPath.startsWith(this.dataDir + path.sep)) {
      throw new Error('Temp store path escapes confined data directory');
    }
    fs.writeFileSync(tmpPath, JSON.stringify(data, null, 2), 'utf8');
    fs.renameSync(tmpPath, this.storePath);
  }

  getBackendKind(): 'file' {
    return 'file';
  }

  async ping(): Promise<{ ok: boolean; backend: 'file' }> {
    return { ok: true, backend: 'file' };
  }

  async getConfig(): Promise<AdminConfigRecord> {
    const store = this.read();
    return {
      textModels: store.textModels,
      visionModels: store.visionModels,
      adminPasswordHash: store.adminPasswordHash,
    };
  }

  async setModels(textModels: string[], visionModels: string[]): Promise<void> {
    const store = this.read();
    store.textModels = textModels;
    store.visionModels = visionModels;
    this.write(store);
  }

  async setAdminPasswordHash(hash: string): Promise<void> {
    const store = this.read();
    store.adminPasswordHash = hash;
    this.write(store);
  }

  async issueSession(): Promise<{ token: string; expiresAt: number }> {
    const now = Date.now();
    for (const [k, exp] of this.sessions.entries()) {
      if (exp <= now) this.sessions.delete(k);
    }
    const token = crypto.randomBytes(32).toString('hex');
    const expiresAt = now + ADMIN_SESSION_TTL_MS;
    this.sessions.set(hashSessionToken(token), expiresAt);
    return { token, expiresAt };
  }

  async verifySession(token: string): Promise<boolean> {
    if (!token) return false;
    const key = hashSessionToken(token);
    const expiresAt = this.sessions.get(key);
    if (!expiresAt || expiresAt <= Date.now()) {
      this.sessions.delete(key);
      return false;
    }
    return true;
  }

  async revokeSession(token: string): Promise<void> {
    if (!token) return;
    this.sessions.delete(hashSessionToken(token));
  }

  async createTicket(input: CreateTicketInput): Promise<CreateTicketResult> {
    const store = this.read();
    if (input.idempotencyKey) {
      const existing = store.tickets.find((t) => t.idempotencyKey === input.idempotencyKey);
      if (existing) return { ticket: existing, duplicate: true };
    }
    const ticketCode = `TKT-${store.nextTicketSeq}`;
    store.nextTicketSeq += 1;
    const newTicket: ReportTicket = {
      id: input.id,
      ticketCode,
      type: input.type,
      message: input.message,
      contact: input.contact,
      status: 'open',
      adminNote: '',
      createdAt: input.nowIso,
      updatedAt: input.nowIso,
      solvedAt: null,
      smtpSent: false,
      incomingSeq: 1,
      readThroughSeq: 0,
      version: 1,
      ...(input.idempotencyKey ? { idempotencyKey: input.idempotencyKey } : {}),
      diagnosticsSummary: input.diagnosticsSummary,
      hasPaperSnapshot: input.hasPaperSnapshot,
      hasScreenshot: input.hasScreenshot,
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
    this.write(store);
    return { ticket: newTicket, duplicate: false };
  }

  async markTicketSmtpSent(id: string): Promise<void> {
    const store = this.read();
    const saved = store.tickets.find((t) => t.id === id);
    if (saved) {
      saved.smtpSent = true;
      this.write(store);
    }
  }

  async getSummary(): Promise<TicketSummary> {
    return computeTicketSummary(this.read().tickets);
  }

  async listTickets(statusFilter: string): Promise<{ tickets: Array<ReturnType<typeof enrichTicket>>; counts: TicketListCounts }> {
    const tickets = this.read().tickets;
    const counts = computeTicketCounts(tickets);
    const filtered =
      statusFilter === 'open' || statusFilter === 'in_progress' || statusFilter === 'solved'
        ? tickets.filter((t) => t.status === statusFilter)
        : statusFilter === 'unread'
        ? tickets.filter((t) => isTicketUnread(t))
        : tickets;
    return { tickets: filtered.map(enrichTicket), counts };
  }

  async markTicketRead(id: string, observedSeq?: number): Promise<{ id: string; incomingSeq: number; readThroughSeq: number; unread: boolean } | null> {
    const store = this.read();
    const ticket = store.tickets.find((t) => t.id === id);
    if (!ticket) return null;
    const incomingSeq = getTicketIncomingSeq(ticket);
    const currentRead = getTicketReadSeq(ticket);
    const clamped =
      typeof observedSeq === 'number' && Number.isFinite(observedSeq)
        ? Math.max(0, Math.min(incomingSeq, Math.floor(observedSeq)))
        : incomingSeq;
    ticket.incomingSeq = incomingSeq;
    ticket.readThroughSeq = Math.max(currentRead, clamped);
    this.write(store);
    return {
      id: ticket.id,
      incomingSeq: ticket.incomingSeq,
      readThroughSeq: ticket.readThroughSeq,
      unread: isTicketUnread(ticket),
    };
  }

  async updateTicket(input: UpdateTicketInput): Promise<UpdateTicketResult> {
    const store = this.read();
    const ticket = store.tickets.find((t) => t.id === input.id);
    if (!ticket) return { kind: 'not_found' };
    const currentVersion = getTicketVersion(ticket);
    if (input.expectedVersion !== undefined && Math.floor(input.expectedVersion) !== currentVersion) {
      return { kind: 'conflict', currentVersion };
    }
    if (input.status !== undefined) {
      ticket.status = input.status;
      ticket.solvedAt = input.status === 'solved' ? input.nowIso : null;
    }
    if (input.adminNote !== undefined) {
      ticket.adminNote = input.adminNote;
    }
    ticket.version = currentVersion + 1;
    ticket.updatedAt = input.nowIso;
    this.write(store);
    return { kind: 'ok', ticket: enrichTicket(ticket) };
  }

  async deleteTicket(id: string): Promise<boolean> {
    const store = this.read();
    const before = store.tickets.length;
    store.tickets = store.tickets.filter((t) => t.id !== id);
    if (store.tickets.length === before) return false;
    this.write(store);
    return true;
  }

  async exportBackup(): Promise<AdminStoreData> {
    const store = this.read();
    // Never export raw password hash in backups unless migrating locally
    return {
      textModels: store.textModels,
      visionModels: store.visionModels,
      nextTicketSeq: store.nextTicketSeq,
      tickets: store.tickets.map(normalizeLegacyTicket),
    };
  }
}

// =====================================================================
// MongoDB Atlas durable store (serverless-safe singleton + unique indexes)
// =====================================================================
interface MetaDoc extends AdminConfigRecord {
  _id: string;
  nextTicketSeq?: number;
}

interface SessionDoc {
  tokenHash: string;
  expiresAt: Date;
  createdAt: Date;
}

const globalMongo = globalThis as typeof globalThis & {
  __qpmMongoClientPromise?: Promise<MongoClient>;
  __qpmMongoIndexesReady?: Promise<void>;
};

class MongoSupportStore {
  private readonly uri: string;
  private readonly dbName: string;

  constructor(uri: string, dbName: string) {
    this.uri = uri;
    this.dbName = dbName || 'question_maker';
  }

  getBackendKind(): 'mongodb' {
    return 'mongodb';
  }

  private async getDb(): Promise<Db> {
    if (!globalMongo.__qpmMongoClientPromise) {
      const client = new MongoClient(this.uri, {
        maxPoolSize: 5,
        serverSelectionTimeoutMS: 5000,
        connectTimeoutMS: 5000,
      });
      globalMongo.__qpmMongoClientPromise = client.connect().catch((err) => {
        globalMongo.__qpmMongoClientPromise = undefined;
        throw err;
      });
    }
    const client = await globalMongo.__qpmMongoClientPromise;
    const db = client.db(this.dbName);

    if (!globalMongo.__qpmMongoIndexesReady) {
      globalMongo.__qpmMongoIndexesReady = (async () => {
        const tickets = db.collection<ReportTicket>('tickets');
        await tickets.createIndex({ id: 1 }, { unique: true });
        await tickets.createIndex({ ticketCode: 1 }, { unique: true });
        await tickets.createIndex({ idempotencyKey: 1 }, { unique: true, sparse: true });
        await tickets.createIndex({ status: 1 });
        await tickets.createIndex({ createdAt: -1 });

        const sessions = db.collection<SessionDoc>('admin_sessions');
        await sessions.createIndex({ tokenHash: 1 }, { unique: true });
        await sessions.createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 });
      })().catch((err) => {
        globalMongo.__qpmMongoIndexesReady = undefined;
        throw err;
      });
    }
    await globalMongo.__qpmMongoIndexesReady;
    return db;
  }

  private async collections(): Promise<{
    tickets: Collection<ReportTicket>;
    meta: Collection<MetaDoc>;
    sessions: Collection<SessionDoc>;
  }> {
    const db = await this.getDb();
    return {
      tickets: db.collection<ReportTicket>('tickets'),
      meta: db.collection<MetaDoc>('admin_meta'),
      sessions: db.collection<SessionDoc>('admin_sessions'),
    };
  }

  async ping(): Promise<{ ok: boolean; backend: 'mongodb'; error?: string }> {
    try {
      const db = await this.getDb();
      await db.command({ ping: 1 });
      return { ok: true, backend: 'mongodb' };
    } catch (err) {
      return {
        ok: false,
        backend: 'mongodb',
        error: err instanceof Error ? err.message : 'MongoDB ping failed',
      };
    }
  }

  async getConfig(): Promise<AdminConfigRecord> {
    const { meta } = await this.collections();
    const doc = await meta.findOne({ _id: 'config' });
    if (!doc) return {};
    return {
      textModels: Array.isArray(doc.textModels)
        ? normalizeModelList(doc.textModels, DEFAULT_TEXT_FALLBACK_MODELS)
        : undefined,
      visionModels: Array.isArray(doc.visionModels)
        ? normalizeModelList(doc.visionModels, DEFAULT_VISION_FALLBACK_MODELS)
        : undefined,
      adminPasswordHash:
        typeof doc.adminPasswordHash === 'string' && doc.adminPasswordHash.includes(':')
          ? doc.adminPasswordHash
          : undefined,
    };
  }

  async setModels(textModels: string[], visionModels: string[]): Promise<void> {
    const { meta } = await this.collections();
    await meta.updateOne(
      { _id: 'config' },
      { $set: { textModels, visionModels }, $setOnInsert: { nextTicketSeq: 1001 } },
      { upsert: true }
    );
  }

  async setAdminPasswordHash(hash: string): Promise<void> {
    const { meta } = await this.collections();
    await meta.updateOne(
      { _id: 'config' },
      { $set: { adminPasswordHash: hash }, $setOnInsert: { nextTicketSeq: 1001 } },
      { upsert: true }
    );
  }

  async issueSession(): Promise<{ token: string; expiresAt: number }> {
    const { sessions } = await this.collections();
    const token = crypto.randomBytes(32).toString('hex');
    const expiresAtMs = Date.now() + ADMIN_SESSION_TTL_MS;
    await sessions.insertOne({
      tokenHash: hashSessionToken(token),
      createdAt: new Date(),
      expiresAt: new Date(expiresAtMs),
    });
    return { token, expiresAt: expiresAtMs };
  }

  async verifySession(token: string): Promise<boolean> {
    if (!token) return false;
    const { sessions } = await this.collections();
    const tokenHash = hashSessionToken(token);
    const doc = await sessions.findOne({ tokenHash });
    if (!doc) return false;
    if (doc.expiresAt.getTime() <= Date.now()) {
      await sessions.deleteOne({ tokenHash });
      return false;
    }
    return true;
  }

  async revokeSession(token: string): Promise<void> {
    if (!token) return;
    const { sessions } = await this.collections();
    await sessions.deleteOne({ tokenHash: hashSessionToken(token) });
  }

  private async nextTicketCode(): Promise<string> {
    const { meta } = await this.collections();
    const res = await meta.findOneAndUpdate(
      { _id: 'config' },
      { $inc: { nextTicketSeq: 1 } },
      { upsert: true, returnDocument: 'after' }
    );
    const seq = res?.nextTicketSeq;
    if (typeof seq === 'number' && Number.isInteger(seq)) {
      return `TKT-${seq < 1001 ? seq + 1000 : seq}`;
    }
    return sanitizeTicketCodeFallback(crypto.randomBytes(4).toString('hex'));
  }

  async createTicket(input: CreateTicketInput): Promise<CreateTicketResult> {
    const { tickets } = await this.collections();
    if (input.idempotencyKey) {
      const existing = await tickets.findOne(
        { idempotencyKey: input.idempotencyKey },
        { projection: { _id: 0 } }
      );
      if (existing) return { ticket: existing, duplicate: true };
    }

    const ticketCode = await this.nextTicketCode();
    const newTicket: ReportTicket = {
      id: input.id,
      ticketCode,
      type: input.type,
      message: input.message,
      contact: input.contact,
      status: 'open',
      adminNote: '',
      createdAt: input.nowIso,
      updatedAt: input.nowIso,
      solvedAt: null,
      smtpSent: false,
      incomingSeq: 1,
      readThroughSeq: 0,
      version: 1,
      ...(input.idempotencyKey ? { idempotencyKey: input.idempotencyKey } : {}),
      diagnosticsSummary: input.diagnosticsSummary,
      hasPaperSnapshot: input.hasPaperSnapshot,
      hasScreenshot: input.hasScreenshot,
    };

    try {
      await tickets.insertOne({ ...newTicket });
      return { ticket: newTicket, duplicate: false };
    } catch (err) {
      const code = (err as { code?: number } | null)?.code;
      if (code === 11000 && input.idempotencyKey) {
        const existing = await tickets.findOne(
          { idempotencyKey: input.idempotencyKey },
          { projection: { _id: 0 } }
        );
        if (existing) return { ticket: existing, duplicate: true };
      }
      throw err;
    }
  }

  async markTicketSmtpSent(id: string): Promise<void> {
    const { tickets } = await this.collections();
    await tickets.updateOne({ id }, { $set: { smtpSent: true } });
  }

  async getSummary(): Promise<TicketSummary> {
    const { tickets } = await this.collections();
    const all = await tickets
      .find({}, { projection: { _id: 0, status: 1, incomingSeq: 1, readThroughSeq: 1 } })
      .toArray();
    return computeTicketSummary(all as ReportTicket[]);
  }

  async listTickets(statusFilter: string): Promise<{ tickets: Array<ReturnType<typeof enrichTicket>>; counts: TicketListCounts }> {
    const { tickets } = await this.collections();
    const all = await tickets
      .find({}, { projection: { _id: 0 } })
      .sort({ createdAt: -1 })
      .limit(MAX_TICKETS)
      .toArray();
    const counts = computeTicketCounts(all);
    const filtered =
      statusFilter === 'open' || statusFilter === 'in_progress' || statusFilter === 'solved'
        ? all.filter((t) => t.status === statusFilter)
        : statusFilter === 'unread'
        ? all.filter((t) => isTicketUnread(t))
        : all;
    return { tickets: filtered.map(enrichTicket), counts };
  }

  async markTicketRead(id: string, observedSeq?: number): Promise<{ id: string; incomingSeq: number; readThroughSeq: number; unread: boolean } | null> {
    const { tickets } = await this.collections();
    const existing = await tickets.findOne({ id }, { projection: { _id: 0, incomingSeq: 1, readThroughSeq: 1, status: 1 } });
    if (!existing) return null;
    const incomingSeq = getTicketIncomingSeq(existing);
    const clamped =
      typeof observedSeq === 'number' && Number.isFinite(observedSeq)
        ? Math.max(0, Math.min(incomingSeq, Math.floor(observedSeq)))
        : incomingSeq;

    const updated = await tickets.findOneAndUpdate(
      { id },
      {
        $max: { readThroughSeq: clamped },
        $set: { incomingSeq },
      },
      { returnDocument: 'after', projection: { _id: 0, id: 1, incomingSeq: 1, readThroughSeq: 1, status: 1 } }
    );
    if (!updated) return null;
    return {
      id: updated.id,
      incomingSeq: getTicketIncomingSeq(updated),
      readThroughSeq: getTicketReadSeq(updated),
      unread: isTicketUnread(updated),
    };
  }

  async updateTicket(input: UpdateTicketInput): Promise<UpdateTicketResult> {
    const { tickets } = await this.collections();
    const setFields: Partial<ReportTicket> = { updatedAt: input.nowIso };
    if (input.status !== undefined) {
      setFields.status = input.status;
      setFields.solvedAt = input.status === 'solved' ? input.nowIso : null;
    }
    if (input.adminNote !== undefined) {
      setFields.adminNote = input.adminNote;
    }

    const filter: Record<string, unknown> = { id: input.id };
    if (input.expectedVersion !== undefined) {
      filter.version = Math.floor(input.expectedVersion);
    }

    const updated = await tickets.findOneAndUpdate(
      filter,
      { $set: setFields, $inc: { version: 1 } },
      { returnDocument: 'after', projection: { _id: 0 } }
    );

    if (updated) {
      return { kind: 'ok', ticket: enrichTicket(updated) };
    }

    const existing = await tickets.findOne({ id: input.id }, { projection: { _id: 0, version: 1 } });
    if (!existing) return { kind: 'not_found' };
    return { kind: 'conflict', currentVersion: getTicketVersion(existing) };
  }

  async deleteTicket(id: string): Promise<boolean> {
    const { tickets } = await this.collections();
    const res = await tickets.deleteOne({ id });
    return res.deletedCount > 0;
  }

  async exportBackup(): Promise<AdminStoreData> {
    const { tickets, meta } = await this.collections();
    const [doc, all] = await Promise.all([
      meta.findOne({ _id: 'config' }),
      tickets.find({}, { projection: { _id: 0 } }).sort({ createdAt: -1 }).toArray(),
    ]);
    const rawSeq = typeof doc?.nextTicketSeq === 'number' && Number.isInteger(doc.nextTicketSeq)
      ? (doc.nextTicketSeq < 1001 ? doc.nextTicketSeq + 1001 : doc.nextTicketSeq)
      : 1001;
    return {
      textModels: Array.isArray(doc?.textModels) ? doc.textModels : undefined,
      visionModels: Array.isArray(doc?.visionModels) ? doc.visionModels : undefined,
      nextTicketSeq: rawSeq,
      tickets: all.map(normalizeLegacyTicket),
    };
  }
}

export type SupportStore = FileSupportStore | MongoSupportStore;

export function createSupportStore(baseDir: string): SupportStore {
  const uri = (process.env.MONGODB_URI || '').trim();
  const dbName = (process.env.MONGODB_DB || 'question_maker').trim();
  if (uri) {
    return new MongoSupportStore(uri, dbName);
  }
  return new FileSupportStore(baseDir);
}
