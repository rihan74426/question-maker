import { useCallback, useEffect, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  Clock,
  Eye,
  EyeOff,
  Lock,
  LogOut,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  Shield,
  Ticket,
  Trash2,
} from 'lucide-react';
import { UILang } from '../types';
import {
  DEFAULT_TEXT_FALLBACK_MODELS,
  DEFAULT_VISION_FALLBACK_MODELS,
  SUGGESTED_FREE_MODELS,
  isValidModelSlug,
} from '../ai/models';
import { markTicketRead } from '../support/client';
import { useAdminSession } from '../support/AdminSessionContext';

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
  incomingSeq?: number;
  readThroughSeq?: number;
  version?: number;
  unread?: boolean;
}

interface TicketCounts {
  all: number;
  open: number;
  in_progress: number;
  solved: number;
  unread?: number;
}

interface AdminConsoleTabProps {
  uiLang: UILang;
  onModelsUpdated?: () => void;
}

const TYPE_LABELS: Record<string, string> = {
  bug: 'Bug',
  idea: 'Idea',
  'wrong-content': 'Wrong Content',
  pattern: 'Pattern',
  other: 'Other',
};

function formatShortDate(iso: string): string {
  try {
    return new Date(iso).toLocaleString(undefined, {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return iso;
  }
}

export default function AdminConsoleTab({ uiLang, onModelsUpdated }: AdminConsoleTabProps) {
  // Admin session token lives strictly in memory via AdminSessionContext (never localStorage)
  const { token, setToken, refreshSummary } = useAdminSession();
  const [statusLoading, setStatusLoading] = useState(true);
  const [statusError, setStatusError] = useState<string | null>(null);
  const [needsSetup, setNeedsSetup] = useState(false);
  const [claimDisabled, setClaimDisabled] = useState(false);
  const [envLocked, setEnvLocked] = useState(false);

  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const [subTab, setSubTab] = useState<'models' | 'tickets'>('models');

  // Models state
  const [textModels, setTextModels] = useState<string[]>(DEFAULT_TEXT_FALLBACK_MODELS);
  const [visionModels, setVisionModels] = useState<string[]>(DEFAULT_VISION_FALLBACK_MODELS);
  const [newTextSlug, setNewTextSlug] = useState('');
  const [newVisionSlug, setNewVisionSlug] = useState('');
  const [openRouterConfigured, setOpenRouterConfigured] = useState(false);
  const [geminiConfigured, setGeminiConfigured] = useState(false);
  const [xaiConfigured, setXaiConfigured] = useState(false);
  const [xaiModel, setXaiModel] = useState('grok-4.6');
  const [modelsLoading, setModelsLoading] = useState(false);
  const [modelsSaving, setModelsSaving] = useState(false);
  const [modelsNotice, setModelsNotice] = useState<{ ok: boolean; msg: string } | null>(null);

  // Tickets state
  const [ticketFilter, setTicketFilter] = useState<'all' | 'unread' | TicketStatus>('all');
  const [tickets, setTickets] = useState<ReportTicket[]>([]);
  const [counts, setCounts] = useState<TicketCounts>({
    all: 0,
    open: 0,
    in_progress: 0,
    solved: 0,
    unread: 0,
  });
  const [noteDrafts, setNoteDrafts] = useState<Record<string, string>>({});
  const [ticketsLoading, setTicketsLoading] = useState(false);
  const [ticketBusyId, setTicketBusyId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [ticketsNotice, setTicketsNotice] = useState<{ ok: boolean; msg: string } | null>(null);

  const authHeaders = useCallback(
    () => ({
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    }),
    [token]
  );

  const loadStatus = useCallback(async (attempt = 0) => {
    setStatusLoading(true);
    if (attempt === 0) setStatusError(null);
    try {
      const res = await fetch('/api/admin/status', {
        cache: 'no-store',
        credentials: 'same-origin',
        headers: { Accept: 'application/json' },
      });
      if ((res.status === 502 || res.status === 503 || res.status === 504) && attempt < 2) {
        await new Promise((r) => setTimeout(r, 1200));
        return loadStatus(attempt + 1);
      }
      const contentType = res.headers.get('content-type') || '';
      if (!res.ok) {
        setStatusError(
          uiLang === 'bn'
            ? `অ্যাডমিন সার্ভার থেকে ত্রুটি এসেছে (HTTP ${res.status})। কিছুক্ষণ পর আবার চেষ্টা করুন।`
            : uiLang === 'ar'
              ? `أعاد خادم المشرف خطأ (HTTP ${res.status}). حاول مرة أخرى بعد قليل.`
              : `Admin server returned an error (HTTP ${res.status}). Please retry.`
        );
        return;
      }
      if (!contentType.includes('application/json')) {
        setStatusError(
          uiLang === 'bn'
            ? 'এই ঠিকানায় অ্যাডমিন API চালু নেই (সার্ভার JSON এর বদলে HTML পাঠিয়েছে)।'
            : uiLang === 'ar'
              ? 'واجهة المشرف غير متوفرة على هذا الرابط (تم استلام HTML بدلاً من JSON).'
              : 'Admin API is not responding with JSON on this URL.'
        );
        return;
      }
      const data = (await res.json()) as {
        needsSetup?: boolean;
        claimDisabled?: boolean;
        envLocked?: boolean;
      };
      setNeedsSetup(Boolean(data.needsSetup));
      setClaimDisabled(Boolean(data.claimDisabled));
      setEnvLocked(Boolean(data.envLocked));
      setStatusError(null);
    } catch {
      if (attempt < 1) {
        await new Promise((r) => setTimeout(r, 1200));
        return loadStatus(attempt + 1);
      }
      setStatusError(
        uiLang === 'bn'
          ? 'এই মুহূর্তে অ্যাডমিন সার্ভারের সাথে সংযোগ করা যাচ্ছে না। সার্ভার চালু হলে আবার চেষ্টা করুন।'
          : uiLang === 'ar'
            ? 'تعذر الاتصال بخادم المشرف الآن. حاول مرة أخرى.'
            : 'Could not reach the admin server right now.'
      );
    } finally {
      setStatusLoading(false);
    }
  }, [uiLang]);

  useEffect(() => {
    void loadStatus(0);
  }, [loadStatus]);

  const loadConfig = useCallback(async () => {
    if (!token) return;
    setModelsLoading(true);
    setModelsNotice(null);
    try {
      const res = await fetch('/api/admin/config', {
        cache: 'no-store',
        credentials: 'same-origin',
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.status === 401) {
        setToken('');
        setAuthError(
          uiLang === 'bn'
            ? 'সেশনের মেয়াদ শেষ হয়েছে। আবার সাইন ইন করুন।'
            : uiLang === 'ar'
              ? 'انتهت الجلسة. يرجى تسجيل الدخول مرة أخرى.'
              : 'Session expired. Please sign in again.'
        );
        return;
      }
      const data = (await res.json()) as {
        ok?: boolean;
        textModels?: string[];
        visionModels?: string[];
        openRouterConfigured?: boolean;
        geminiConfigured?: boolean;
        xaiConfigured?: boolean;
        xaiModel?: string;
      };
      if (data.ok) {
        if (Array.isArray(data.textModels)) setTextModels(data.textModels);
        if (Array.isArray(data.visionModels)) setVisionModels(data.visionModels);
        setOpenRouterConfigured(Boolean(data.openRouterConfigured));
        setGeminiConfigured(Boolean(data.geminiConfigured));
        setXaiConfigured(Boolean(data.xaiConfigured));
        if (typeof data.xaiModel === 'string' && data.xaiModel) setXaiModel(data.xaiModel);
      }
    } catch {
      setModelsNotice({
        ok: false,
        msg:
          uiLang === 'bn'
            ? 'মডেল তালিকা লোড করা যায়নি।'
            : uiLang === 'ar'
              ? 'تعذر تحميل قائمة النماذج.'
              : 'Could not load model chains.',
      });
    } finally {
      setModelsLoading(false);
    }
  }, [token, uiLang]);

  const loadTickets = useCallback(
    async (filter: 'all' | 'unread' | TicketStatus) => {
      if (!token) return;
      setTicketsLoading(true);
      setTicketsNotice(null);
      try {
        const qs = filter === 'all' ? '' : `?status=${encodeURIComponent(filter)}`;
        const res = await fetch(`/api/admin/tickets${qs}`, {
          cache: 'no-store',
          credentials: 'same-origin',
          headers: { Authorization: `Bearer ${token}` },
        });
        if (res.status === 401) {
          setToken('');
          setAuthError(
            uiLang === 'bn'
              ? 'সেশনের মেয়াদ শেষ হয়েছে। আবার সাইন ইন করুন।'
              : uiLang === 'ar'
                ? 'انتهت الجلسة. يرجى تسجيل الدخول مرة أخرى.'
                : 'Session expired. Please sign in again.'
          );
          return;
        }
        const data = (await res.json()) as {
          ok?: boolean;
          tickets?: ReportTicket[];
          counts?: TicketCounts;
        };
        if (data.ok && Array.isArray(data.tickets)) {
          setTickets(data.tickets);
          if (data.counts) setCounts(data.counts);
          setNoteDrafts((prev) => {
            const next = { ...prev };
            for (const t of data.tickets!) {
              if (next[t.id] === undefined) next[t.id] = t.adminNote || '';
            }
            return next;
          });
        }
      } catch {
        setTicketsNotice({
          ok: false,
          msg:
            uiLang === 'bn'
              ? 'রিপোর্ট টিকেট লোড করা যায়নি।'
              : uiLang === 'ar'
                ? 'تعذر تحميل تذاكر البلاغات.'
                : 'Could not load report tickets.',
        });
      } finally {
        setTicketsLoading(false);
      }
    },
    [token, uiLang]
  );

  useEffect(() => {
    if (!token) return;
    loadConfig();
    loadTickets(ticketFilter);
  }, [token, ticketFilter, loadConfig, loadTickets]);

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    if (needsSetup) {
      if (password.length < 8) {
        setAuthError(
          uiLang === 'bn'
            ? 'অ্যাডমিন পাসওয়ার্ড কমপক্ষে ৮ অক্ষরের দিন।'
            : uiLang === 'ar'
              ? 'استخدم 8 أحرف على الأقل لكلمة مرور المشرف.'
              : 'Use at least 8 characters for the admin password.'
        );
        return;
      }
      if (password !== confirmPassword) {
        setAuthError(
          uiLang === 'bn'
            ? 'পাসওয়ার্ড দুটি মেলেনি।'
            : uiLang === 'ar'
              ? 'كلمتا المرور غير متطابقتين.'
              : 'Passwords do not match.'
        );
        return;
      }
    }

    setAuthBusy(true);
    try {
      const endpoint = needsSetup ? '/api/admin/claim' : '/api/admin/login';
      const res = await fetch(endpoint, {
        method: 'POST',
        cache: 'no-store',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ password }),
      });
      const contentType = res.headers.get('content-type') || '';
      if (!contentType.includes('application/json')) {
        setAuthError(
          uiLang === 'bn'
            ? `সার্ভার সঠিক উত্তর দেয়নি (HTTP ${res.status})। আবার চেষ্টা করুন।`
            : uiLang === 'ar'
              ? `لم يُعد الخادم استجابة صالحة (HTTP ${res.status}). حاول مرة أخرى.`
              : `Server returned an unexpected response (HTTP ${res.status}).`
        );
        return;
      }
      const data = (await res.json()) as { ok?: boolean; token?: string; error?: string };
      if (!res.ok || !data.ok || !data.token) {
        setAuthError(
          data.error ||
            (uiLang === 'bn'
              ? 'সাইন ইন করা যায়নি।'
              : uiLang === 'ar'
                ? 'تعذر تسجيل الدخول.'
                : 'Could not sign in.')
        );
        return;
      }
      setStatusError(null);
      setToken(data.token);
      setNeedsSetup(false);
      setPassword('');
      setConfirmPassword('');
    } catch {
      setAuthError(
        uiLang === 'bn'
          ? 'সার্ভারের সাথে সংযোগে সমস্যা হয়েছে। আবার চেষ্টা করুন।'
          : uiLang === 'ar'
            ? 'خطأ في الشبكة أثناء الاتصال بالخادم.'
            : 'Network error while contacting the server.'
      );
    } finally {
      setAuthBusy(false);
    }
  };

  const handleLogout = async () => {
    if (token) {
      try {
        await fetch('/api/admin/logout', {
          method: 'POST',
          cache: 'no-store',
          credentials: 'same-origin',
          headers: { Authorization: `Bearer ${token}` },
        });
      } catch {
        // Ignore network errors during sign-out
      }
    }
    setToken('');
    setConfirmDeleteId(null);
  };

  const moveItem = (
    list: string[],
    setList: (next: string[]) => void,
    index: number,
    delta: -1 | 1
  ) => {
    const target = index + delta;
    if (target < 0 || target >= list.length) return;
    const copy = [...list];
    [copy[index], copy[target]] = [copy[target], copy[index]];
    setList(copy);
    setModelsNotice(null);
  };

  const removeItem = (list: string[], setList: (next: string[]) => void, index: number) => {
    if (list.length <= 1) {
      setModelsNotice({ ok: false, msg: 'Keep at least 1 model in the fallback chain.' });
      return;
    }
    setList(list.filter((_, idx) => idx !== index));
    setModelsNotice(null);
  };

  const addModelSlug = (
    raw: string,
    list: string[],
    setList: (next: string[]) => void,
    clear: () => void
  ) => {
    const slug = raw.trim();
    if (!slug) return;
    if (!isValidModelSlug(slug)) {
      setModelsNotice({
        ok: false,
        msg: 'Enter a valid OpenRouter model slug (e.g. nvidia/nemotron-3-ultra-550b-a55b:free).',
      });
      return;
    }
    if (list.includes(slug)) {
      setModelsNotice({ ok: false, msg: 'That model is already in this chain.' });
      return;
    }
    if (list.length >= 12) {
      setModelsNotice({ ok: false, msg: 'Maximum 12 models per chain.' });
      return;
    }
    setList([...list, slug]);
    clear();
    setModelsNotice(null);
  };

  const handleSaveModels = async () => {
    setModelsSaving(true);
    setModelsNotice(null);
    try {
      const res = await fetch('/api/admin/config', {
        method: 'PUT',
        headers: authHeaders(),
        body: JSON.stringify({ textModels, visionModels }),
      });
      if (res.status === 401) {
        setToken('');
        setAuthError('Session expired. Please sign in again.');
        return;
      }
      const data = (await res.json()) as {
        ok?: boolean;
        error?: string;
        textModels?: string[];
        visionModels?: string[];
      };
      if (!res.ok || !data.ok) {
        setModelsNotice({ ok: false, msg: data.error || 'Could not save model chains.' });
        return;
      }
      if (data.textModels) setTextModels(data.textModels);
      if (data.visionModels) setVisionModels(data.visionModels);
      setModelsNotice({ ok: true, msg: 'Fallback chains saved and active immediately.' });
      onModelsUpdated?.();
    } catch {
      setModelsNotice({ ok: false, msg: 'Network error while saving model chains.' });
    } finally {
      setModelsSaving(false);
    }
  };

  const handleMarkTicketRead = async (ticket: ReportTicket) => {
    setTicketBusyId(ticket.id);
    try {
      const res = await markTicketRead(token, ticket.id, ticket.incomingSeq);
      if (res.ok) {
        await Promise.all([loadTickets(ticketFilter), refreshSummary()]);
      }
    } finally {
      setTicketBusyId(null);
    }
  };

  const handleUpdateTicket = async (
    id: string,
    patch: { status?: TicketStatus; adminNote?: string }
  ) => {
    setTicketBusyId(id);
    setTicketsNotice(null);
    const existing = tickets.find((t) => t.id === id);
    try {
      const res = await fetch(`/api/admin/tickets/${encodeURIComponent(id)}`, {
        method: 'PATCH',
        headers: authHeaders(),
        body: JSON.stringify({
          ...patch,
          ...(typeof existing?.version === 'number' ? { version: existing.version } : {}),
        }),
      });
      if (res.status === 401) {
        setToken('');
        setAuthError('Session expired. Please sign in again.');
        return;
      }
      if (res.status === 409) {
        setTicketsNotice({
          ok: false,
          msg: 'This ticket was updated elsewhere. Refreshed to latest version.',
        });
        await loadTickets(ticketFilter);
        return;
      }
      const data = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok || !data.ok) {
        setTicketsNotice({ ok: false, msg: data.error || 'Could not update ticket.' });
        return;
      }
      await Promise.all([loadTickets(ticketFilter), refreshSummary()]);
    } catch {
      setTicketsNotice({ ok: false, msg: 'Network error while updating ticket.' });
    } finally {
      setTicketBusyId(null);
    }
  };

  const handleDeleteTicket = async (id: string) => {
    setTicketBusyId(id);
    setTicketsNotice(null);
    try {
      const res = await fetch(`/api/admin/tickets/${encodeURIComponent(id)}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.status === 401) {
        setToken('');
        setAuthError('Session expired. Please sign in again.');
        return;
      }
      const data = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok || !data.ok) {
        setTicketsNotice({ ok: false, msg: data.error || 'Could not delete ticket.' });
        return;
      }
      setConfirmDeleteId(null);
      await Promise.all([loadTickets(ticketFilter), refreshSummary()]);
    } catch {
      setTicketsNotice({ ok: false, msg: 'Network error while deleting ticket.' });
    } finally {
      setTicketBusyId(null);
    }
  };

  if (statusLoading) {
    return (
      <div className="py-10 text-center text-xs text-[#64748B]">
        Checking admin console access...
      </div>
    );
  }

  if (!token) {
    return (
      <div className="mx-auto max-w-md space-y-4 py-2">
        <div className="flex items-start gap-3 rounded-lg border border-[#DCE1E8] bg-[#F8FAFC] p-4">
          <Lock className="mt-0.5 h-4 w-4 shrink-0 text-[#0F5E4D]" />
          <div className="space-y-1 text-xs leading-relaxed text-[#475569]">
            <div className="font-semibold text-[#17202A]">
              {needsSetup
                ? uiLang === 'bn'
                  ? 'অ্যাডমিন পাসওয়ার্ড সেট করুন'
                  : uiLang === 'ar'
                  ? 'إعداد كلمة مرور المشرف'
                  : 'Claim Admin Console Password'
                : uiLang === 'bn'
                ? 'অ্যাডমিন কনসোলে সাইন ইন'
                : uiLang === 'ar'
                ? 'تسجيل دخول المشرف'
                : 'Admin Console Sign-In'}
            </div>
            <p>
              {claimDisabled
                ? uiLang === 'bn'
                  ? 'সার্ভারে ADMIN_PASSCODE সেট না করা পর্যন্ত প্রোডাকশনে অ্যাডমিন সেটআপ বন্ধ থাকে। সার্ভার এনভায়রনমেন্টে ADMIN_PASSCODE যোগ করে অ্যাপটি রিস্টার্ট করুন।'
                  : uiLang === 'ar'
                    ? 'إعداد المشرف معطّل في بيئة الإنتاج حتى يتم تعيين ADMIN_PASSCODE على الخادم.'
                    : 'Admin setup is disabled in production until ADMIN_PASSCODE is configured on the server. Set ADMIN_PASSCODE in your server environment variables and restart the app.'
                : needsSetup
                ? uiLang === 'bn'
                  ? 'মডেল ফলব্যাক ও শিক্ষক রিপোর্ট টিকেট সুরক্ষিত রাখতে একটি অ্যাডমিন পাসওয়ার্ড (৮+ অক্ষর) তৈরি করুন। প্রোডাকশনে সবসময় সার্ভারে ADMIN_PASSCODE সেট করুন।'
                  : uiLang === 'ar'
                    ? 'أنشئ كلمة مرور للمشرف (8+ أحرف) لحماية إعدادات النماذج وتذاكر البلاغات.'
                    : 'Create an admin password (8+ characters) to protect model fallback settings and incoming report tickets. In production, always set ADMIN_PASSCODE on the server.'
                : envLocked
                ? uiLang === 'bn'
                  ? 'এই কনসোলটি সার্ভারে সেট করা ADMIN_PASSCODE দ্বারা সুরক্ষিত। নিচে সেই পাসকোডটি দিন।'
                  : uiLang === 'ar'
                    ? 'لوحة التحكم محمية بواسطة ADMIN_PASSCODE المضبوط على الخادم. أدخله أدناه.'
                    : 'This console is locked by the ADMIN_PASSCODE secret configured on your server. Enter that exact secret below. To change or remove it, update ADMIN_PASSCODE in your server Secrets panel.'
                : uiLang === 'bn'
                  ? 'AI ফলব্যাক মডেল ও শিক্ষকদের রিপোর্ট টিকেট পরিচালনা করতে আপনার অ্যাডমিন পাসওয়ার্ড দিন।'
                  : uiLang === 'ar'
                    ? 'أدخل كلمة مرور المشرف لإدارة نماذج الذكاء الاصطناعي وتذاكر بلاغات المعلمين.'
                    : 'Enter your admin password to manage AI fallback models and solve teacher report tickets.'}
            </p>
          </div>
        </div>

        {claimDisabled && (
          <div className="rounded-lg border border-[#D97706]/35 bg-[#FFFBEB] px-3.5 py-2.5 text-xs text-[#92400E]">
            {uiLang === 'bn' ? (
              <>
                প্রোডাকশনে <code className="font-mono">ADMIN_PASSCODE</code> খালি থাকলে কেউ অ্যাডমিন হতে পারবে না। সার্ভারে এটি যোগ করে রিলোড করুন।
              </>
            ) : uiLang === 'ar' ? (
              <>
                لا يمكن لأحد تولي صلاحية المشرف طالما <code className="font-mono">ADMIN_PASSCODE</code> فارغ في الإنتاج.
              </>
            ) : (
              <>
                Nobody can claim Admin while <code className="font-mono">ADMIN_PASSCODE</code> is empty in production. Add it to your host environment and reload.
              </>
            )}
          </div>
        )}

        {statusError && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#D97706]/35 bg-[#FFFBEB] px-3 py-2 text-xs text-[#92400E]">
            <span>{statusError}</span>
            <button
              type="button"
              onClick={() => void loadStatus(0)}
              className="inline-flex items-center gap-1 font-semibold underline"
            >
              <RefreshCw className="h-3 w-3" />
              {uiLang === 'bn' ? 'আবার চেষ্টা' : uiLang === 'ar' ? 'إعادة المحاولة' : 'Retry'}
            </button>
          </div>
        )}

        {!claimDisabled && (
        <form onSubmit={handleAuthSubmit} className="space-y-3">
          <div className="space-y-1">
            <label className="block text-xs font-medium text-[#475569]">
              {needsSetup
                ? uiLang === 'bn'
                  ? 'নতুন অ্যাডমিন পাসওয়ার্ড'
                  : uiLang === 'ar'
                    ? 'كلمة مرور المشرف الجديدة'
                    : 'New admin password'
                : uiLang === 'bn'
                  ? 'অ্যাডমিন পাসওয়ার্ড'
                  : uiLang === 'ar'
                    ? 'كلمة مرور المشرف'
                    : 'Admin password'}
            </label>
            <div className="relative">
              <input
                type={showPassword ? 'text' : 'password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoComplete={needsSetup ? 'new-password' : 'current-password'}
                placeholder={
                  needsSetup
                    ? uiLang === 'bn'
                      ? 'কমপক্ষে ৮ অক্ষর'
                      : uiLang === 'ar'
                        ? '8 أحرف على الأقل'
                        : 'Minimum 8 characters'
                    : envLocked
                      ? uiLang === 'bn'
                        ? 'ADMIN_PASSCODE লিখুন'
                        : uiLang === 'ar'
                          ? 'أدخل ADMIN_PASSCODE'
                          : 'Enter ADMIN_PASSCODE'
                      : uiLang === 'bn'
                        ? 'পাসওয়ার্ড লিখুন'
                        : uiLang === 'ar'
                          ? 'أدخل كلمة المرور'
                          : 'Enter password'
                }
                className="w-full rounded-lg border border-[#DCE1E8] bg-white py-2 ps-3 pe-10 text-sm text-[#17202A] focus:border-[#0F5E4D] focus:outline-none"
              />
              <button
                type="button"
                onClick={() => setShowPassword((v) => !v)}
                aria-label={
                  showPassword
                    ? uiLang === 'bn'
                      ? 'পাসওয়ার্ড লুকান'
                      : uiLang === 'ar'
                        ? 'إخفاء كلمة المرور'
                        : 'Hide password'
                    : uiLang === 'bn'
                      ? 'পাসওয়ার্ড দেখান'
                      : uiLang === 'ar'
                        ? 'إظهار كلمة المرور'
                        : 'Show password'
                }
                className="absolute inset-y-0 end-0 flex w-9 items-center justify-center text-[#64748B] hover:text-[#17202A]"
              >
                {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>

          {needsSetup && (
            <div className="space-y-1">
              <label className="block text-xs font-medium text-[#475569]">
                {uiLang === 'bn' ? 'পাসওয়ার্ড নিশ্চিত করুন' : uiLang === 'ar' ? 'تأكيد كلمة المرور' : 'Confirm password'}
              </label>
              <input
                type={showPassword ? 'text' : 'password'}
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                autoComplete="new-password"
                placeholder={uiLang === 'bn' ? 'পাসওয়ার্ড আবার লিখুন' : uiLang === 'ar' ? 'أعد إدخال كلمة المرور' : 'Re-enter password'}
                className="w-full rounded-lg border border-[#DCE1E8] bg-white px-3 py-2 text-sm text-[#17202A] focus:border-[#0F5E4D] focus:outline-none"
              />
            </div>
          )}

          {authError && (
            <div className="space-y-1 rounded-lg border border-[#DC2626]/30 bg-[#FEF2F2] px-3 py-2 text-xs text-[#991B1B]">
              <p>{authError}</p>
              {envLocked && (
                <p className="text-[11px] opacity-90">
                  {uiLang === 'bn' ? (
                    <>
                      পরামর্শ: সার্ভার Secrets-এ <code className="font-mono">ADMIN_PASSCODE</code>-এর মান হুবহু মিলিয়ে দেখুন (অতিরিক্ত স্পেস ছাড়া)।
                    </>
                  ) : uiLang === 'ar' ? (
                    <>
                      ملاحظة: تحقق من قيمة <code className="font-mono">ADMIN_PASSCODE</code> في إعدادات الخادم دون مسافات إضافية.
                    </>
                  ) : (
                    <>
                      Tip: Check the exact value of <code className="font-mono">ADMIN_PASSCODE</code> in your host Secrets (no extra spaces).
                    </>
                  )}
                </p>
              )}
            </div>
          )}

          <button
            type="submit"
            disabled={authBusy}
            className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-[#0F5E4D] px-4 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-[#0B473A] disabled:opacity-50"
          >
            <Shield className="h-3.5 w-3.5" />
            {authBusy
              ? uiLang === 'bn'
                ? 'যাচাই হচ্ছে...'
                : uiLang === 'ar'
                  ? 'جارٍ التحقق...'
                  : 'Verifying...'
              : needsSetup
                ? uiLang === 'bn'
                  ? 'পাসওয়ার্ড সেট করে প্রবেশ করুন'
                  : uiLang === 'ar'
                    ? 'تعيين كلمة المرور والدخول'
                    : 'Set Admin Password & Enter'
                : uiLang === 'bn'
                  ? 'অ্যাডমিন কনসোল খুলুন'
                  : uiLang === 'ar'
                    ? 'فتح لوحة المشرف'
                    : 'Unlock Admin Console'}
          </button>

          <p className="text-center text-[11px] text-[#64748B]">
            {uiLang === 'bn' ? 'সরাসরি লিংক: ' : uiLang === 'ar' ? 'رابط مباشر: ' : 'Direct link: '}
            <code className="font-mono">#admin</code>
          </p>
        </form>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Header bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#EEF1F5] pb-3">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setSubTab('models')}
            className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
              subTab === 'models'
                ? 'bg-[#F0FDF9] text-[#0F5E4D] border border-[#0F5E4D]/30'
                : 'border border-transparent text-[#5B6575] hover:text-[#17202A]'
            }`}
          >
            <Shield className="h-3.5 w-3.5" />
            AI Models
          </button>
          <button
            type="button"
            onClick={() => setSubTab('tickets')}
            className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
              subTab === 'tickets'
                ? 'bg-[#F0FDF9] text-[#0F5E4D] border border-[#0F5E4D]/30'
                : 'border border-transparent text-[#5B6575] hover:text-[#17202A]'
            }`}
          >
            <Ticket className="h-3.5 w-3.5" />
            Report Tickets
            {(counts.unread ?? 0) > 0 ? (
              <span
                title={`${counts.unread} unread`}
                className="rounded bg-[#DC2626] px-1.5 py-0.5 text-[10px] font-semibold text-white"
              >
                {counts.unread}
              </span>
            ) : counts.open > 0 ? (
              <span className="rounded bg-[#0F5E4D] px-1.5 py-0.5 text-[10px] font-semibold text-white">
                {counts.open}
              </span>
            ) : null}
          </button>
        </div>

        <button
          type="button"
          onClick={handleLogout}
          className="inline-flex items-center gap-1 rounded-md border border-[#DCE1E8] bg-white px-2.5 py-1.5 text-xs font-medium text-[#5B6575] hover:text-[#17202A]"
        >
          <LogOut className="h-3.5 w-3.5" />
          Lock
        </button>
      </div>

      {subTab === 'models' && (
        <div className="space-y-5">
          <div
            className={`rounded-lg border px-3.5 py-2.5 text-xs leading-relaxed ${
              geminiConfigured || xaiConfigured || openRouterConfigured
                ? 'border-[#0F5E4D]/30 bg-[#F0FDF9] text-[#0F5E4D]'
                : 'border-[#D97706]/35 bg-[#FFFBEB] text-[#92400E]'
            }`}
          >
            <div className="font-semibold">Server AI provider fallback order:</div>
            <div className="mt-1 flex flex-wrap gap-2 text-[11px]">
              <span>1. Gemini (gemini-helium): <strong>{geminiConfigured ? 'Active' : 'Not set'}</strong></span>
              <span>·</span>
              <span>2. xAI Grok ({xaiModel}): <strong>{xaiConfigured ? 'Active' : 'Not set'}</strong></span>
              <span>·</span>
              <span>3. OpenRouter chain below: <strong>{openRouterConfigured ? 'Active' : 'Not set'}</strong></span>
            </div>
          </div>

          {modelsLoading ? (
            <div className="py-6 text-center text-xs text-[#64748B]">Loading model chains...</div>
          ) : (
            <>
              {/* Text Generation Chain */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <div>
                    <h3 className="text-xs font-semibold text-[#17202A]">
                      Text Generation Fallback Chain
                    </h3>
                    <p className="text-[11px] text-[#64748B]">
                      Used for generating question papers. Priority order: top runs first.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setTextModels([...DEFAULT_TEXT_FALLBACK_MODELS]);
                      setModelsNotice(null);
                    }}
                    className="inline-flex items-center gap-1 text-[11px] font-medium text-[#0F5E4D] hover:underline"
                  >
                    <RotateCcw className="h-3 w-3" />
                    Reset defaults
                  </button>
                </div>

                <div className="space-y-1.5">
                  {textModels.map((slug, idx) => (
                    <div
                      key={`${slug}-${idx}`}
                      className="flex items-center justify-between gap-2 rounded-lg border border-[#DCE1E8] bg-white px-3 py-2"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <span className="shrink-0 font-mono text-[10px] font-semibold text-[#0F5E4D]">
                            #{idx + 1}
                          </span>
                          <span className="truncate font-mono text-xs text-[#17202A]">{slug}</span>
                        </div>
                      </div>
                      <div className="flex shrink-0 items-center gap-1">
                        <button
                          type="button"
                          onClick={() => moveItem(textModels, setTextModels, idx, -1)}
                          disabled={idx === 0}
                          aria-label="Move up"
                          className="rounded p-1 text-[#5B6575] hover:bg-[#F1F4F9] disabled:opacity-30"
                        >
                          <ArrowUp className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => moveItem(textModels, setTextModels, idx, 1)}
                          disabled={idx === textModels.length - 1}
                          aria-label="Move down"
                          className="rounded p-1 text-[#5B6575] hover:bg-[#F1F4F9] disabled:opacity-30"
                        >
                          <ArrowDown className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => removeItem(textModels, setTextModels, idx)}
                          aria-label="Remove model"
                          className="rounded p-1 text-[#B91C1C] hover:bg-[#FEF2F2]"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>

                <div className="flex gap-2">
                  <input
                    type="text"
                    value={newTextSlug}
                    onChange={(e) => setNewTextSlug(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        addModelSlug(newTextSlug, textModels, setTextModels, () => setNewTextSlug(''));
                      }
                    }}
                    placeholder="Add OpenRouter slug (e.g. z-ai/glm-5.3:free)"
                    className="flex-1 rounded-lg border border-[#DCE1E8] bg-white px-3 py-1.5 font-mono text-xs text-[#17202A] focus:border-[#0F5E4D] focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      addModelSlug(newTextSlug, textModels, setTextModels, () => setNewTextSlug(''))
                    }
                    className="inline-flex items-center gap-1 rounded-lg border border-[#DCE1E8] bg-white px-3 py-1.5 text-xs font-medium text-[#17202A] hover:bg-[#F7F8FA]"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Add
                  </button>
                </div>

                <div className="flex flex-wrap gap-1.5">
                  {SUGGESTED_FREE_MODELS.filter(
                    (m) => (m.role === 'text' || m.role === 'both') && !textModels.includes(m.id)
                  ).map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() =>
                        addModelSlug(m.id, textModels, setTextModels, () => setNewTextSlug(''))
                      }
                      title={m.note}
                      className="rounded border border-[#DCE1E8] bg-[#F8FAFC] px-2 py-1 text-[11px] text-[#475569] hover:border-[#0F5E4D] hover:text-[#0F5E4D]"
                    >
                      + {m.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Vision / OCR Chain */}
              <div className="space-y-2.5 border-t border-[#EEF1F5] pt-4">
                <div className="flex items-center justify-between">
                  <div>
                    <h3 className="text-xs font-semibold text-[#17202A]">
                      Vision / OCR Fallback Chain
                    </h3>
                    <p className="text-[11px] text-[#64748B]">
                      Used when teachers scan a textbook photo. Priority order: top runs first.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setVisionModels([...DEFAULT_VISION_FALLBACK_MODELS]);
                      setModelsNotice(null);
                    }}
                    className="inline-flex items-center gap-1 text-[11px] font-medium text-[#0F5E4D] hover:underline"
                  >
                    <RotateCcw className="h-3 w-3" />
                    Reset defaults
                  </button>
                </div>

                <div className="space-y-1.5">
                  {visionModels.map((slug, idx) => (
                    <div
                      key={`${slug}-${idx}`}
                      className="flex items-center justify-between gap-2 rounded-lg border border-[#DCE1E8] bg-white px-3 py-2"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <span className="shrink-0 font-mono text-[10px] font-semibold text-[#0F5E4D]">
                            #{idx + 1}
                          </span>
                          <span className="truncate font-mono text-xs text-[#17202A]">{slug}</span>
                        </div>
                      </div>
                      <div className="flex shrink-0 items-center gap-1">
                        <button
                          type="button"
                          onClick={() => moveItem(visionModels, setVisionModels, idx, -1)}
                          disabled={idx === 0}
                          aria-label="Move up"
                          className="rounded p-1 text-[#5B6575] hover:bg-[#F1F4F9] disabled:opacity-30"
                        >
                          <ArrowUp className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => moveItem(visionModels, setVisionModels, idx, 1)}
                          disabled={idx === visionModels.length - 1}
                          aria-label="Move down"
                          className="rounded p-1 text-[#5B6575] hover:bg-[#F1F4F9] disabled:opacity-30"
                        >
                          <ArrowDown className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => removeItem(visionModels, setVisionModels, idx)}
                          aria-label="Remove model"
                          className="rounded p-1 text-[#B91C1C] hover:bg-[#FEF2F2]"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>

                <div className="flex gap-2">
                  <input
                    type="text"
                    value={newVisionSlug}
                    onChange={(e) => setNewVisionSlug(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        addModelSlug(newVisionSlug, visionModels, setVisionModels, () =>
                          setNewVisionSlug('')
                        );
                      }
                    }}
                    placeholder="Add vision slug (e.g. nvidia/nemotron-3.5-super-vl:free)"
                    className="flex-1 rounded-lg border border-[#DCE1E8] bg-white px-3 py-1.5 font-mono text-xs text-[#17202A] focus:border-[#0F5E4D] focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      addModelSlug(newVisionSlug, visionModels, setVisionModels, () =>
                        setNewVisionSlug('')
                      )
                    }
                    className="inline-flex items-center gap-1 rounded-lg border border-[#DCE1E8] bg-white px-3 py-1.5 text-xs font-medium text-[#17202A] hover:bg-[#F7F8FA]"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Add
                  </button>
                </div>

                <div className="flex flex-wrap gap-1.5">
                  {SUGGESTED_FREE_MODELS.filter(
                    (m) => (m.role === 'vision' || m.role === 'both') && !visionModels.includes(m.id)
                  ).map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() =>
                        addModelSlug(m.id, visionModels, setVisionModels, () =>
                          setNewVisionSlug('')
                        )
                      }
                      title={m.note}
                      className="rounded border border-[#DCE1E8] bg-[#F8FAFC] px-2 py-1 text-[11px] text-[#475569] hover:border-[#0F5E4D] hover:text-[#0F5E4D]"
                    >
                      + {m.label}
                    </button>
                  ))}
                </div>
              </div>

              {modelsNotice && (
                <p
                  className={`rounded-lg border px-3 py-2 text-xs ${
                    modelsNotice.ok
                      ? 'border-[#0F766E]/30 bg-[#F0FDFA] text-[#115E59]'
                      : 'border-[#DC2626]/30 bg-[#FEF2F2] text-[#991B1B]'
                  }`}
                >
                  {modelsNotice.msg}
                </p>
              )}

              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={handleSaveModels}
                  disabled={modelsSaving}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#0F5E4D] px-4 py-2 text-xs font-semibold text-white hover:bg-[#0B473A] disabled:opacity-50"
                >
                  <Save className="h-3.5 w-3.5" />
                  {modelsSaving ? 'Saving...' : 'Save Fallback Chains'}
                </button>
              </div>
            </>
          )}
        </div>
      )}

      {subTab === 'tickets' && (
        <div className="space-y-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  { id: 'all', label: `All (${counts.all})` },
                  { id: 'unread', label: `Unread (${counts.unread ?? 0})` },
                  { id: 'open', label: `Open (${counts.open})` },
                  { id: 'in_progress', label: `In Progress (${counts.in_progress})` },
                  { id: 'solved', label: `Solved (${counts.solved})` },
                ] as const
              ).map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setTicketFilter(f.id)}
                  className={`rounded-md border px-2.5 py-1 text-xs font-medium transition-colors ${
                    ticketFilter === f.id
                      ? 'border-[#0F5E4D] bg-[#F0FDF9] text-[#0F5E4D]'
                      : 'border-[#DCE1E8] bg-white text-[#5B6575] hover:text-[#17202A]'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => loadTickets(ticketFilter)}
              disabled={ticketsLoading}
              className="inline-flex items-center gap-1 rounded-md border border-[#DCE1E8] bg-white px-2.5 py-1 text-xs font-medium text-[#5B6575] hover:text-[#17202A] disabled:opacity-50"
            >
              <RefreshCw className={`h-3 w-3 ${ticketsLoading ? 'animate-spin' : ''}`} />
              Refresh
            </button>
          </div>

          {ticketsNotice && (
            <p
              className={`rounded-lg border px-3 py-2 text-xs ${
                ticketsNotice.ok
                  ? 'border-[#0F766E]/30 bg-[#F0FDFA] text-[#115E59]'
                  : 'border-[#DC2626]/30 bg-[#FEF2F2] text-[#991B1B]'
              }`}
            >
              {ticketsNotice.msg}
            </p>
          )}

          {ticketsLoading && tickets.length === 0 ? (
            <div className="py-8 text-center text-xs text-[#64748B]">Loading tickets...</div>
          ) : tickets.length === 0 ? (
            <div className="rounded-lg border border-dashed border-[#DCE1E8] bg-[#F8FAFC] px-4 py-8 text-center text-xs text-[#64748B]">
              No report tickets in this view yet. Reports submitted via the Feedback modal appear here automatically.
            </div>
          ) : (
            <div className="space-y-3">
              {tickets.map((ticket) => {
                const busy = ticketBusyId === ticket.id;
                const draftNote = noteDrafts[ticket.id] ?? ticket.adminNote ?? '';
                const statusBadgeClass =
                  ticket.status === 'solved'
                    ? 'border-[#0F766E]/30 bg-[#F0FDFA] text-[#115E59]'
                    : ticket.status === 'in_progress'
                    ? 'border-[#D97706]/35 bg-[#FFFBEB] text-[#92400E]'
                    : 'border-[#DCE1E8] bg-[#F8FAFC] text-[#334155]';

                return (
                  <div
                    key={ticket.id}
                    className="space-y-2.5 rounded-lg border border-[#DCE1E8] bg-white p-3.5"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span className="font-mono font-semibold text-[#0F5E4D]">
                          {ticket.ticketCode}
                        </span>
                        {ticket.unread && (
                          <span className="inline-flex items-center gap-1 rounded bg-[#FEF2F2] px-1.5 py-0.5 text-[10.5px] font-semibold text-[#B91C1C]">
                            <span className="h-1.5 w-1.5 rounded-full bg-[#DC2626]" />
                            Unread
                          </span>
                        )}
                        {ticket.unread && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => handleMarkTicketRead(ticket)}
                            className="rounded border border-[#DCE1E8] bg-white px-1.5 py-0.5 text-[10.5px] font-medium text-[#0F5E4D] hover:bg-[#F0FDF9] disabled:opacity-50"
                          >
                            Mark read
                          </button>
                        )}
                        <span className="rounded border border-[#DCE1E8] bg-[#F8FAFC] px-1.5 py-0.5 text-[11px] font-medium text-[#475569]">
                          {TYPE_LABELS[ticket.type] || ticket.type}
                        </span>
                        <span
                          className={`rounded border px-1.5 py-0.5 text-[11px] font-medium ${statusBadgeClass}`}
                        >
                          {ticket.status === 'in_progress'
                            ? 'In Progress'
                            : ticket.status === 'solved'
                            ? 'Solved'
                            : 'Open'}
                        </span>
                      </div>
                      <span className="text-[11px] text-[#64748B]">
                        {formatShortDate(ticket.createdAt)}
                      </span>
                    </div>

                    <p className="whitespace-pre-wrap break-words text-xs leading-relaxed text-[#17202A]">
                      {ticket.message}
                    </p>

                    <div className="flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-[#64748B]">
                      <span>Contact: {ticket.contact || '—'}</span>
                      {ticket.diagnosticsSummary?.uiLang && (
                        <span>UI: {ticket.diagnosticsSummary.uiLang}</span>
                      )}
                      {ticket.diagnosticsSummary?.paperLang && (
                        <span>Paper: {ticket.diagnosticsSummary.paperLang}</span>
                      )}
                      {ticket.diagnosticsSummary?.screen && (
                        <span>Screen: {ticket.diagnosticsSummary.screen}</span>
                      )}
                      <span>Email: {ticket.smtpSent ? 'sent' : 'stored locally'}</span>
                      {ticket.hasScreenshot && <span>Has screenshot</span>}
                      {ticket.hasPaperSnapshot && <span>Has paper snapshot</span>}
                    </div>

                    <div className="space-y-1.5 border-t border-[#EEF1F5] pt-2.5">
                      <label className="block text-[11px] font-medium text-[#475569]">
                        Admin note
                      </label>
                      <div className="flex gap-2">
                        <input
                          type="text"
                          value={draftNote}
                          onChange={(e) =>
                            setNoteDrafts((prev) => ({ ...prev, [ticket.id]: e.target.value }))
                          }
                          placeholder="Add resolution note or internal context..."
                          className="flex-1 rounded-md border border-[#DCE1E8] bg-white px-2.5 py-1.5 text-xs text-[#17202A] focus:border-[#0F5E4D] focus:outline-none"
                        />
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleUpdateTicket(ticket.id, { adminNote: draftNote })}
                          className="rounded-md border border-[#DCE1E8] bg-white px-2.5 py-1.5 text-xs font-medium text-[#17202A] hover:bg-[#F7F8FA] disabled:opacity-50"
                        >
                          Save note
                        </button>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {ticket.status !== 'solved' && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() =>
                              handleUpdateTicket(ticket.id, {
                                status: 'solved',
                                adminNote: draftNote,
                              })
                            }
                            className="inline-flex items-center gap-1 rounded-md bg-[#0F5E4D] px-2.5 py-1 text-xs font-medium text-white hover:bg-[#0B473A] disabled:opacity-50"
                          >
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            Mark Solved
                          </button>
                        )}
                        {ticket.status === 'open' && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() =>
                              handleUpdateTicket(ticket.id, {
                                status: 'in_progress',
                                adminNote: draftNote,
                              })
                            }
                            className="inline-flex items-center gap-1 rounded-md border border-[#DCE1E8] bg-white px-2.5 py-1 text-xs font-medium text-[#475569] hover:bg-[#F7F8FA] disabled:opacity-50"
                          >
                            <Clock className="h-3.5 w-3.5" />
                            In Progress
                          </button>
                        )}
                        {ticket.status === 'solved' && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() =>
                              handleUpdateTicket(ticket.id, {
                                status: 'open',
                                adminNote: draftNote,
                              })
                            }
                            className="inline-flex items-center gap-1 rounded-md border border-[#DCE1E8] bg-white px-2.5 py-1 text-xs font-medium text-[#475569] hover:bg-[#F7F8FA] disabled:opacity-50"
                          >
                            <RotateCcw className="h-3.5 w-3.5" />
                            Reopen
                          </button>
                        )}
                      </div>

                      {confirmDeleteId === ticket.id ? (
                        <div className="flex items-center gap-1.5">
                          <span className="text-[11px] text-[#991B1B]">Delete ticket?</span>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => handleDeleteTicket(ticket.id)}
                            className="rounded-md bg-[#B91C1C] px-2 py-1 text-[11px] font-medium text-white hover:bg-[#991B1B] disabled:opacity-50"
                          >
                            Confirm
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="rounded-md border border-[#DCE1E8] bg-white px-2 py-1 text-[11px] text-[#475569]"
                          >
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(ticket.id)}
                          className="inline-flex items-center gap-1 text-xs font-medium text-[#B91C1C] hover:underline"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          Delete
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
