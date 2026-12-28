'use client';

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { api, AuthTokens, refreshAccessToken } from '@/lib/api';
import { FastTooltipLayer } from '@/components/ui/fast-tooltip';

type Session = { email?: string; role?: string; name?: string };
type AuthContextValue = { session: Session | null; ready: boolean; signIn(tokens: AuthTokens): void; signOut(): Promise<void> };
const AuthContext = createContext<AuthContextValue | null>(null);

function readSession(token: string): Session | null {
  try {
    const payload = token.split('.')[1];
    if (!payload) return null;
    const base64 = payload.replace(/-/g, '+').replace(/_/g, '/');
    const padded = base64 + '='.repeat((4 - (base64.length % 4)) % 4);
    const binary = atob(padded);
    const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0));
    const json = new TextDecoder().decode(bytes);
    const decoded = JSON.parse(json) as { email?: string; role?: string; name?: string; exp?: number };
    if (decoded.exp && decoded.exp * 1000 < Date.now()) return null;
    return decoded;
  } catch {
    return null;
  }
}

export function useAuth() { const value = useContext(AuthContext); if (!value) throw new Error('useAuth must be used inside Providers'); return value; }

export function Providers({ children }: { children: React.ReactNode }) {
  const [client] = useState(() => new QueryClient({ defaultOptions: { queries: { staleTime: 15_000, retry: 1, refetchOnWindowFocus: false } } }));
  const [session, setSession] = useState<Session | null>(null); const [ready, setReady] = useState(false);
  useEffect(() => {
    let cancelled = false;
    const endSession = () => { setSession(null); client.clear(); };
    window.addEventListener('osint:session-ended', endSession);

    (async () => {
      if (process.env.NEXT_PUBLIC_DEMO_MODE === '1') {
        if (!cancelled) { setSession({ email: 'demo@localhost', name: 'Demo' }); setReady(true); }
        return;
      }
      const token = localStorage.getItem('osint.access-token');
      const existing = token ? readSession(token) : null;
      if (existing) {
        if (!cancelled) { setSession(existing); setReady(true); }
        return;
      }
      if (token) localStorage.removeItem('osint.access-token');
      if (localStorage.getItem('osint.refresh-token')) {
        const refreshed = await refreshAccessToken().catch(() => null);
        if (!cancelled) {
          setSession(refreshed ? readSession(refreshed) : null);
          setReady(true);
        }
        return;
      }
      if (!cancelled) { setSession(null); setReady(true); }
    })();

    return () => { cancelled = true; window.removeEventListener('osint:session-ended', endSession); };
  }, [client]);
  const auth = useMemo<AuthContextValue>(() => ({ session, ready, signIn(tokens) { localStorage.setItem('osint.access-token', tokens.accessToken); localStorage.setItem('osint.refresh-token', tokens.refreshToken); setSession(readSession(tokens.accessToken)); }, async signOut() { const refresh = localStorage.getItem('osint.refresh-token'); try { if (refresh) await api.logout(refresh); } finally { localStorage.removeItem('osint.access-token'); localStorage.removeItem('osint.refresh-token'); setSession(null); client.clear(); } } }), [client, ready, session]);
  return (
    <QueryClientProvider client={client}>
      <AuthContext.Provider value={auth}>
        {children}
        <FastTooltipLayer />
      </AuthContext.Provider>
    </QueryClientProvider>
  );
}
