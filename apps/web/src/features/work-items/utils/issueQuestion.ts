import { MENTION_RE, readFirstLine } from '@repo/editor';
import type { FeedItem } from '@/lib/api/endpoints/activity';
import type { Assignee } from '@/lib/api/endpoints/projects';
import { isQuestionField, type FieldQuestion } from '@/utils/issueWaiting';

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
  // What the last line of the question allows. Null when it has no known form: the
  // question then takes a reply only, as it does for 'card'.
  ending: QuestionApproval | 'conversation' | 'card' | null;
  // The viewer's last reply to the question.
  answer: FeedItem | null;
  firstAnswer: FeedItem | null;
}

const APPROVAL_RE = /^([`*]*)\s*(aprovado|approved)([\s`*]*)=\s*(.+)$/i;
const CONVERSATION_RE =
  /^[\s`*]*(?:responda na conversa|answer in the conversation)[\s`*]*(?:\.[\s`*]*)?$/i;
const CARD_RE = /^[\s`*]*(?:responda neste card|answer on this card)[\s`*]*(?::.*|\.[\s`*]*)?$/i;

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
  if (CARD_RE.test(line)) return 'card';
  const match = APPROVAL_RE.exec(line.trim());
  if (!match) return null;
  const [, opened, word, closed, raw] = match;
  const meaning = plainMeaning(raw, closed.trim() ? '' : opened);
  if (!/[^\s`*]/.test(meaning)) return null;
  return { word: word.toLowerCase() === 'aprovado' ? 'Aprovado' : 'Approved', meaning };
}

const byAge = (a: FeedItem, b: FeedItem) =>
  Date.parse(a.createdAt) - Date.parse(b.createdAt) || a.id - b.id;

const newest = (comments: FeedItem[]) => [...comments].sort(byAge).at(-1) ?? null;

function mentions(body: string | null, username: string): boolean {
  return [...(body ?? '').matchAll(MENTION_RE)].some(
    ([, handle]) => handle.toLowerCase() === username.toLowerCase(),
  );
}

// The question is a comment of an agent of the project that mentions the viewer and is not a
// daily summary: the newest top-level one with a known ending, else the newest top-level one, else
// the newest reply.
export function findIssueQuestion(
  comments: FeedItem[],
  assignees: Assignee[],
  { id, username }: QuestionViewer,
): IssueQuestion {
  const agentIds = new Set(assignees.filter((a) => a.kind === 'agent').map((a) => a.userId));
  const mentioning = username
    ? comments.filter(
        ({ actorUserId, body }) =>
          actorUserId !== null &&
          agentIds.has(actorUserId) &&
          mentions(body, username) &&
          !readFirstLine(body ?? '').summary,
      )
    : [];
  const topLevel = mentioning.filter((c) => c.replyToId === null);
  const asked = newest(topLevel.filter((c) => endingOf(c.body)));
  const question = asked ?? newest(topLevel) ?? newest(mentioning);
  const answers = question
    ? comments.filter((c) => c.actorUserId === id && c.replyToId === question.id).sort(byAge)
    : [];
  return {
    question,
    ending: asked && endingOf(asked.body),
    answer: answers.at(-1) ?? null,
    firstAnswer: answers[0] ?? null,
  };
}

export interface ReadQuestion extends IssueQuestion {
  // The change log up to the first answer, newest first. Empty without an answer.
  history: FeedItem[];
}

export interface ShownQuestion {
  // Differs between two questions, between two versions of one, and when Approve goes away.
  key: string;
  // The comment that asks, or null when the text of the field does.
  comment: FeedItem | null;
  field: string | null;
  // Whether the field asks something newer than the comment. An approval would then be ambiguous.
  asksAnew: boolean;
}

// Whether the field holds another text than at the first answer to the comment. An agent often
// empties the field and sets the same text again. False when the change log does not tell.
function fieldAsksAnew({ history }: ReadQuestion, field: FieldQuestion | null): boolean {
  if (!field) return false;
  const set = history.find(
    ({ action, payload }) => action === 'field' && payload.subject?.id === field.fieldId,
  );
  // A field that had another name then may not have held a question.
  if (!set || !isQuestionField({ name: set.payload.subject?.value ?? '', fieldType: 'text' }))
    return false;
  return set.payload.to?.value?.trim() !== field.text;
}

// The comment comes before the field, unless the field asks something newer. The field is shown
// only when there is an agent for the answer to mention.
export function shownQuestion(
  read: ReadQuestion,
  field: FieldQuestion | null,
  hasAgent: boolean,
): ShownQuestion | null {
  const { question } = read;
  const asksAnew = fieldAsksAnew(read, field);
  if (question && !(asksAnew && hasAgent))
    return {
      key: `comment:${question.id}:${question.editedAt}:${asksAnew}`,
      comment: question,
      field: null,
      asksAnew,
    };
  if (!field || !hasAgent) return null;
  return { key: `field:${field.text}`, comment: null, field: field.text, asksAnew };
}
