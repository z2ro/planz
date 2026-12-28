import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  createComment,
  listFeed,
  type FeedCursor,
  type FeedItem,
} from '@/lib/api/endpoints/activity';
import { getIssue, type BoardIssue } from '@/lib/api/endpoints/issues';
import type { ProjectDetail } from '@/lib/api/endpoints/projects';
import { qk } from '@/services/queryKeys';
import { talkAgent } from '@/utils/sessionTalk';
import { waitingOf, type MapViewer } from '../utils/issueMap';
import {
  findIssueQuestion,
  shownQuestion,
  type QuestionViewer,
  type ShownQuestion,
} from '../utils/issueQuestion';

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

export function useIssueQuestion(
  issue: BoardIssue,
  { assignees, customFields }: ProjectDetail,
  viewer: QuestionViewer & MapViewer,
) {
  const qc = useQueryClient();
  const issueId = issue.id;
  const agent = talkAgent(assignees, viewer.id);

  // The text of the field while it waits on the viewer and there is an agent to answer.
  function fieldOf(values: Pick<BoardIssue, 'fieldValues' | 'answered'>): string | null {
    const waiting = waitingOf(values, customFields, viewer);
    const waitsOnViewer = waiting?.kind === 'waitingOnYou' || waiting?.answered;
    return waitsOnViewer && agent ? waiting.question : null;
  }

  const onBoard = fieldOf(issue);
  // What a refused send read. It stands until the board brings another text.
  const [refusal, setRefusal] = useState<{ onBoard: string | null; field: string | null }>();
  const field = refusal?.onBoard === onBoard ? refusal.field : onBoard;

  const queryKey = qk.issueQuestion(issueId);
  const read = async () => findIssueQuestion(await listComments(issueId), assignees, viewer);

  const query = useQuery({ queryKey, queryFn: read, staleTime: Infinity, gcTime: 0 });
  const shown = query.data ? shownQuestion(query.data, field) : null;

  // Resolves to false, with nothing sent, when `asked` is no longer the question as it stands.
  const send = useMutation({
    mutationFn: async ({ asked, body }: { asked: ShownQuestion; body: string }) => {
      const [current, stored] = await Promise.all([read(), getIssue(issueId)]);
      // This route leaves `fieldValues` empty and has the values in `fields`.
      const currentField = fieldOf({ fieldValues: stored.fields });
      if (shownQuestion(current, currentField)?.key !== asked.key) {
        qc.setQueryData(queryKey, current);
        setRefusal({ onBoard, field: currentField });
        return false;
      }
      await createComment(
        issueId,
        asked.comment
          ? { body, replyToId: asked.comment.id }
          : { body: `@${agent?.username}\n\n${body}` },
      );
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

  return { query, shown, field, agent, send };
}
