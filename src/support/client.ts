export interface AdminTicketSummary {
  unread: number;
  unresolved: number;
  open: number;
  inProgress: number;
  solved: number;
  asOf: string;
}

/**
 * Fetches role-scoped unread/unresolved ticket counts using an in-memory admin bearer token.
 * Never persists tokens in localStorage and returns null cleanly on 401/403 or network error.
 */
export async function fetchAdminTicketSummary(
  adminToken: string,
  signal?: AbortSignal
): Promise<AdminTicketSummary | null> {
  if (!adminToken) return null;
  try {
    const res = await fetch('/api/admin/tickets/summary', {
      method: 'GET',
      cache: 'no-store',
      headers: {
        Authorization: `Bearer ${adminToken}`,
      },
      signal,
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { ok?: boolean; summary?: AdminTicketSummary };
    return data?.ok && data.summary ? data.summary : null;
  } catch {
    return null;
  }
}

/**
 * Records a monotonic read watermark for a ticket without marking unseen newer events as read.
 */
export async function markTicketRead(
  adminToken: string,
  ticketId: string,
  observedSeq?: number
): Promise<{ ok: boolean; readThroughSeq?: number; unread?: boolean }> {
  if (!adminToken || !ticketId) return { ok: false };
  try {
    const res = await fetch(`/api/admin/tickets/${encodeURIComponent(ticketId)}/read`, {
      method: 'POST',
      cache: 'no-store',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify(
        typeof observedSeq === 'number' && Number.isFinite(observedSeq)
          ? { observedSeq }
          : {}
      ),
    });
    if (!res.ok) return { ok: false };
    const data = (await res.json()) as {
      ok?: boolean;
      readThroughSeq?: number;
      unread?: boolean;
    };
    return {
      ok: Boolean(data.ok),
      readThroughSeq: data.readThroughSeq,
      unread: data.unread,
    };
  } catch {
    return { ok: false };
  }
}
