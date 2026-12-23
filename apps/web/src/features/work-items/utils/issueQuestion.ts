import { MENTION_RE } from '@repo/editor';
import type { FeedItem } from '@/lib/api/endpoints/activity';
import type { Assignee } from '@/lib/api/endpoints/projects';

export interface QuestionViewer {
  id: string;
  username?: string | null;
}

export interface IssueQuestion {
  question: FeedItem | null;
  // The viewer's last reply on the issue, when it answers the question.
  answer: FeedItem | null;
}

function newest(comments: FeedItem[]): FeedItem | null {
  return comments.reduce<FeedItem | null>((last, comment) => {
    if (!last) return comment;
    const age = Date.parse(comment.createdAt) - Date.parse(last.createdAt) || comment.id - last.id;
    return age > 0 ? comment : last;
  }, null);
}

function mentions(body: string | null, username: string): boolean {
  return [...(body ?? '').matchAll(MENTION_RE)].some(
    ([, handle]) => handle.toLowerCase() === username.toLowerCase(),
  );
}

// The question is the newest comment an agent of the project wrote that mentions the viewer.
export function findIssueQuestion(
  comments: FeedItem[],
  assignees: Assignee[],
  { id, username }: QuestionViewer,
): IssueQuestion {
  const agentIds = new Set(assignees.filter((a) => a.kind === 'agent').map((a) => a.userId));
  const question = username
    ? newest(
        comments.filter(
          ({ actorUserId, body }) =>
            actorUserId !== null && agentIds.has(actorUserId) && mentions(body, username),
        ),
      )
    : null;
  const reply = newest(comments.filter((c) => c.actorUserId === id && c.replyToId !== null));
  return { question, answer: question && reply?.replyToId === question.id ? reply : null };
}
