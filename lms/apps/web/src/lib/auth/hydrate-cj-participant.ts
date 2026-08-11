'use client';

import { useAuthStore } from '@/lib/store/auth-store';

/**
 * Hydrate LMS participant auth from a `#cj_pt=` hash written by the Champions
 * Journey PWA after join. Origins differ (e.g. :5173 → :3000), so localStorage
 * cannot carry the token. Clears the hash after applying.
 *
 * Call synchronously during render (before hooks that read the token) so the
 * first paint / WS handshake already see `participantToken`.
 */
export function hydrateParticipantFromCjHash(sessionId: string | undefined): void {
  if (typeof window === 'undefined' || !sessionId) return;
  const raw = window.location.hash.replace(/^#/, '');
  if (!raw.includes('cj_pt=')) return;

  const params = new URLSearchParams(raw);
  const token = params.get('cj_pt');
  if (!token) return;

  useAuthStore.getState().setParticipant(token, sessionId);
  const path = `${window.location.pathname}${window.location.search}`;
  window.history.replaceState(null, '', path);
}
