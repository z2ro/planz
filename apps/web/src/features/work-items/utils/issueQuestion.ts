import { MENTION_RE } from '@repo/editor';
import type { FeedItem } from '@/lib/api/endpoints/activity';
import type { Assignee } from '@/lib/api/endpoints/projects';

export interface QuestionViewer {
  id: string;
  username?: string | null;
}

export interface QuestionApproval {
  // The agent recognizes only these two words, so the answer is never translated.
  word: 'Aprovado' | 'Approved';
  meaning: string;
}

export interface IssueQuestion {
  question: FeedItem | null;
  // What the last line of the question allows. Null when it has neither known form: the
  // question then takes a reply only.
  ending: QuestionApproval | 'conversation' | null;
  // The viewer's last reply to the question.
  answer: FeedItem | null;
}

const APPROVAL_RE = /^([`*]*)\s*(aprovado|approved)([\s`*]*)=\s*(.+)$/i;
const CONVERSATION_RE =
  /^[\s`*]*(?:responda na conversa|answer in the conversation)[\s`*]*(?:\.[\s`*]*)?$/i;

// The meaning without the marks around it. Marks inside it stay: in `rm *.log` they are text.
function plainMeaning(raw: string, opened: string): string {
  let meaning = raw;
  const closed = [...opened].reverse().join('');
  if (opened && meaning.endsWith(closed)) meaning = meaning.slice(0, -closed.length);
  else if (opened && meaning.startsWith(closed)) meaning = meaning.slice(closed.length);
  return meaning
    .trim()
    .replace(/^(`+|\*+)([^`*]+)\1$/, '$2')
    .trim();
}

function endingOf(body: string | null): IssueQuestion['ending'] {
  const line = (body ?? '').trim().split('\n').at(-1)!;
  if (CONVERSATION_RE.test(line)) return 'conversation';
  const match = APPROVAL_RE.exec(line.trim());
  if (!match) return null;
  const [, opened, word, closed, raw] = match;
  const meaning = plainMeaning(raw, closed.trim() ? '' : opened);
  if (!/[^\s`*]/.test(meaning)) return null;
  return { word: word.toLowerCase() === 'aprovado' ? 'Aprovado' : 'Approved', meaning };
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

// The question is the newest top-level comment an agent of the project wrote that mentions the
// viewer and has a known ending, or without one the newest of any that mentions the viewer.
export function findIssueQuestion(
  comments: FeedItem[],
  assignees: Assignee[],
  { id, username }: QuestionViewer,
): IssueQuestion {
  const agentIds = new Set(assignees.filter((a) => a.kind === 'agent').map((a) => a.userId));
  const mentioning = username
    ? comments.filter(
        ({ actorUserId, body }) =>
          actorUserId !== null && agentIds.has(actorUserId) && mentions(body, username),
      )
    : [];
  const asked = newest(mentioning.filter((c) => c.replyToId === null && endingOf(c.body)));
  const question = asked ?? newest(mentioning);
  return {
    question,
    ending: asked && endingOf(asked.body),
    answer:
      question &&
      newest(comments.filter((c) => c.actorUserId === id && c.replyToId === question.id)),
  };
}

export interface ShownQuestion {
  // Differs between two questions, and between two versions of one.
  key: string;
  // The comment that asks, or null when the text of the field does.
  comment: FeedItem | null;
}

// A comment that the viewer has not answered comes before the field, and the field before one that
// the viewer has.
export function shownQuestion(
  { question, answer }: IssueQuestion,
  field: string | null,
): ShownQuestion | null {
  if (question && !(answer && field))
    return { key: `comment:${question.id}:${question.editedAt}`, comment: question };
  return field ? { key: `field:${field}`, comment: null } : null;
}
