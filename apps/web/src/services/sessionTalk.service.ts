import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiFailure } from '@/lib/api/core/client';
import { createComment } from '@/lib/api/endpoints/activity';
import { qk } from '@/services/queryKeys';
import type { SessionTalk } from '@/utils/sessionTalk';

const REFRESH_MS = 3_000;

// The web server's own route, on this origin: the api does not have the conversations.
async function getSessionTalk(issueId: number, signal: AbortSignal): Promise<SessionTalk> {
  const res = await fetch(`/protected-media/issues/${issueId}/session-talk`, {
    cache: 'no-store',
    signal,
  });
  if (!res.ok) throw await apiFailure(res);
  return res.json();
}

// The file changes without the api knowing, so it is read again on a timer, which the query
// client stops while the tab is hidden. Nothing is kept once the panel closes.
export function useSessionTalkQuery(issueId: number) {
  return useQuery({
    queryKey: qk.sessionTalk(issueId),
    queryFn: ({ signal }) => getSessionTalk(issueId, signal),
    refetchInterval: REFRESH_MS,
    refetchOnWindowFocus: 'always',
    staleTime: 0,
    gcTime: 0,
    // The next read is the retry, and offline it fails instead of waiting.
    retry: false,
    networkMode: 'always',
  });
}

export function useSendToSession(issueId: number) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: string) => createComment(issueId, { body }),
    // Offline it fails at once: a paused message would hold the box.
    networkMode: 'always',
    onSuccess: () => void qc.invalidateQueries({ queryKey: qk.feed(issueId) }),
  });
}
