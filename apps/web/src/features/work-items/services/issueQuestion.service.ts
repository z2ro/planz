import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  createComment,
  listFeed,
  type FeedCursor,
  type FeedItem,
} from '@/lib/api/endpoints/activity';
import type { Assignee } from '@/lib/api/endpoints/projects';
import { qk } from '@/services/queryKeys';
import { findIssueQuestion, type QuestionViewer } from '../utils/issueQuestion';

// Reads every page: a reply comes with its thread, so the newest comment can be on the last one.
async function listComments(issueId: number): Promise<FeedItem[]> {
  const comments: FeedItem[] = [];
  let cursor: FeedCursor | null = null;
  do {
    const page = await listFeed(issueId, { cursor, limit: 100, filter: 'comments' });
    comments.push(...page.items);
    cursor = page.nextCursor;
  } while (cursor);
  return comments;
}

export function useIssueQuestion(issueId: number, assignees: Assignee[], viewer: QuestionViewer) {
  const qc = useQueryClient();
  const queryKey = qk.issueQuestion(issueId);
  const read = async () => findIssueQuestion(await listComments(issueId), assignees, viewer);

  const query = useQuery({ queryKey, queryFn: read, staleTime: Infinity, gcTime: 0 });

  // Resolves to false, with nothing sent, when `shown` is no longer the question as it stands.
  // Without one, `body` goes as a comment of its own.
  const send = useMutation({
    mutationFn: async ({ shown, body }: { shown: FeedItem | null; body: string }) => {
      const current = await read();
      if (current.question?.id !== shown?.id || current.question?.editedAt !== shown?.editedAt) {
        qc.setQueryData(queryKey, current);
        return false;
      }
      await createComment(issueId, { body, replyToId: shown?.id });
      return true;
    },
    // Offline it fails at once: a paused answer would hold the dialog open.
    networkMode: 'always',
    onSuccess: (sent) => {
      if (!sent) return;
      void qc.invalidateQueries({ queryKey: qk.feed(issueId) });
      void qc.invalidateQueries({ queryKey: qk.syncRevs });
    },
  });

  return { query, send };
}
