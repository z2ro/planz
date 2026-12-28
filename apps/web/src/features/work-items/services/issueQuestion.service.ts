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
import {
  fieldQuestionOf,
  waitingOf,
  type FieldQuestion,
  type WaitingViewer,
} from '@/utils/issueWaiting';
import { talkAgent } from '@/utils/sessionTalk';
import {
  findIssueQuestion,
  shownQuestion,
  type QuestionViewer,
  type ReadQuestion,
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

// One page of the change log, from the answer back.
async function listHistoryBefore(issueId: number, answer: FeedItem): Promise<FeedItem[]> {
  const cursor = { ts: answer.createdAt, id: answer.id };
  return (await listFeed(issueId, { cursor, limit: 100, filter: 'history' })).items;
}

export function useIssueQuestion(
  issue: BoardIssue,
  { assignees, customFields }: ProjectDetail,
  viewer: QuestionViewer & WaitingViewer,
) {
  const qc = useQueryClient();
  const issueId = issue.id;
  const agent = talkAgent(assignees, viewer.id);

  // The question of the field while it waits on the viewer.
  function fieldOf(values: Pick<BoardIssue, 'fieldValues' | 'answered'>): FieldQuestion | null {
    const waiting = waitingOf(values, customFields, viewer);
    const waitsOnViewer = waiting?.kind === 'waitingOnYou' || waiting?.answered;
    return waitsOnViewer ? fieldQuestionOf(values, customFields) : null;
  }

  // What a refused send read. It stands until the board brings the issue in another state.
  const [refusal, setRefusal] = useState<{ issue: BoardIssue; field: FieldQuestion | null }>();
  const field = refusal?.issue === issue ? refusal.field : fieldOf(issue);

  const queryKey = qk.issueQuestion(issueId);
  async function read(): Promise<ReadQuestion> {
    const found = findIssueQuestion(await listComments(issueId), assignees, viewer);
    const { firstAnswer } = found;
    return { ...found, history: firstAnswer ? await listHistoryBefore(issueId, firstAnswer) : [] };
  }

  const query = useQuery({ queryKey, queryFn: read, staleTime: Infinity, gcTime: 0 });
  const shown = query.data ? shownQuestion(query.data, field, agent !== null) : null;

  // Resolves to false, with nothing sent, when `asked` is no longer the question as it stands.
  const send = useMutation({
    mutationFn: async ({ asked, body }: { asked: ShownQuestion; body: string }) => {
      const [current, stored] = await Promise.all([read(), getIssue(issueId)]);
      // This route leaves `fieldValues` empty and has the values in `fields`.
      const currentField = fieldOf({ fieldValues: stored.fields });
      if (shownQuestion(current, currentField, agent !== null)?.key !== asked.key) {
        qc.setQueryData(queryKey, current);
        setRefusal({ issue, field: currentField });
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

  return { query, shown, send };
}
