import {
  createContext,
  ReactNode,
  useCallback,
  useContext,
  useEffect,
  useState,
} from 'react';
import { AdminTicketSummary, fetchAdminTicketSummary } from './client';

interface AdminSessionValue {
  /** Strictly in-memory admin bearer token (never stored in localStorage/sessionStorage). */
  token: string;
  setToken: (next: string) => void;
  summary: AdminTicketSummary | null;
  refreshSummary: () => Promise<void>;
}

const AdminSessionContext = createContext<AdminSessionValue>({
  token: '',
  setToken: () => {},
  summary: null,
  refreshSummary: async () => {},
});

const POLL_INTERVAL_MS = 30_000;

export function AdminSessionProvider({ children }: { children: ReactNode }) {
  const [token, setTokenState] = useState('');
  const [summary, setSummary] = useState<AdminTicketSummary | null>(null);

  const setToken = useCallback((next: string) => {
    setTokenState(next);
    if (!next) setSummary(null);
  }, []);

  const refreshSummary = useCallback(async () => {
    if (!token) {
      setSummary(null);
      return;
    }
    const next = await fetchAdminTicketSummary(token);
    if (next) setSummary(next);
  }, [token]);

  useEffect(() => {
    if (!token) return;
    let active = true;
    const ctrl = new AbortController();

    const load = async () => {
      const next = await fetchAdminTicketSummary(token, ctrl.signal);
      if (active && next) setSummary(next);
    };

    void load();
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void load();
      }
    }, POLL_INTERVAL_MS);

    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        void load();
      }
    };
    window.addEventListener('focus', onVisibility);
    document.addEventListener('visibilitychange', onVisibility);

    return () => {
      active = false;
      ctrl.abort();
      window.clearInterval(timer);
      window.removeEventListener('focus', onVisibility);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [token]);

  return (
    <AdminSessionContext.Provider value={{ token, setToken, summary, refreshSummary }}>
      {children}
    </AdminSessionContext.Provider>
  );
}

export function useAdminSession(): AdminSessionValue {
  return useContext(AdminSessionContext);
}
