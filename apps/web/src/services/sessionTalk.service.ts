import { useMutation, useQueries, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiFailure } from '@/lib/api/core/client';
import { createComment, listFeed, type FeedPage } from '@/lib/api/endpoints/activity';
import type { ProjectDetail } from '@/lib/api/endpoints/projects';
import { qk } from '@/services/queryKeys';
import { cardLines, cardsOf, withComments } from '@/utils/sessionCards';
import type { SessionTalk, TalkItem } from '@/utils/sessionTalk';

const REFRESH_MS = 3_000;
const COMMENTS = 50;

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
// client stops while the tab is hidden. Nothing is kept once no one shows it.
export function useSessionTalkQuery(issueId: number, enabled = true) {
  return useQuery({
    queryKey: qk.sessionTalk(issueId),
    queryFn: ({ signal }) => getSessionTalk(issueId, signal),
    enabled,
    refetchInterval: REFRESH_MS,
    refetchOnWindowFocus: 'always',
    staleTime: 0,
    gcTime: 0,
    // The next read is the retry, and offline it fails instead of waiting.
    retry: false,
    networkMode: 'always',
  });
}

// The conversation with what people wrote on the cards in the place of the lines that name them.
// The comments are read again when a line arrives. Until they are here the lines stand.
export function useTypedItems(project: ProjectDetail, items: TalkItem[]): TalkItem[] {
  const newest = cardLines(items).at(-1)?.id ?? null;
  const cards = cardsOf(items).flatMap((card) => {
    const id = project.issues.find((issue) => issue.identifier === card)?.id;
    return id === undefined ? [] : [{ card, id }];
  });
  const feeds = useQueries({
    queries: cards.map(({ id }) => ({
      queryKey: qk.talkComments(id, newest),
      queryFn: () => listFeed(id, { filter: 'comments', order: 'desc', limit: COMMENTS }),
      placeholderData: (previous: FeedPage | undefined) => previous,
    })),
  });
  const comments = new Map(cards.map(({ card }, at) => [card, feeds[at].data?.items ?? []]));
  return withComments(items, comments, project.assignees);
}

export function useSendToSession(issueId: number) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: string) => createComment(issueId, { body }),
    // Offline it fails at once: a paused message would hold the box.
    networkMode: 'always',
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: qk.feed(issueId) });
      void qc.invalidateQueries({ queryKey: qk.syncRevs });
    },
  });
}
