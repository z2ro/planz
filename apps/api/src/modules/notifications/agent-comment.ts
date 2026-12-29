import { customField, db, issueFieldValue, MAX_SUBTASK_DEPTH } from '@repo/db';
import { MENTION_RE } from '@repo/editor';
import { and, asc, eq, inArray, sql } from 'drizzle-orm';

// What an agent's comment asks of the person it mentions, read from its first line, and the
// front its issue belongs to. The Telegram message shows these and no other part of the comment.

const LEADING_MENTIONS_RE = new RegExp(
  `^(?:[\\s*,:—–-]*${MENTION_RE.source})+(?:\\*\\*)?[\\s,:—–-]*`,
);
const SUMMARY_RE = /^(?:Resumo de |Resumo diário|Summary of |Daily summary)/;
// A `?` before a letter or a digit, as in `a?b`, ends no word.
const QUESTION_RE = /^.*?\S\?(?![^\p{L}\p{N}\s]{0,3}[\p{L}\p{N}])/u;

// A code span, a link or an image, an autolink, a bare URL, bold and a lone backtick. A URL
// ends before the punctuation of its sentence. An unclosed link stops at the next [, so a text
// of unclosed openers is scanned once.
const MARKUP_RE =
  /`([^`]*)`|!?\[([^[\]]*)\]\((?:[^()[]|\([^()[]*\))*\)| ?<https?:[^<>\s]*>| ?\bhttps?:\/\/\S*[^\s?!.,:;)*"'”»]|\*{2,}|`/gi;

// Stands for a `?` inside code while the end of the question is looked for.
const CODE_QUESTION_MARK = '\uE000';

function withoutMarkup(line: string): string {
  return line.replace(MARKUP_RE, (_match, code?: string, label?: string) => {
    if (code !== undefined) return code.replaceAll('?', CODE_QUESTION_MARK);
    return label === undefined ? '' : withoutMarkup(label);
  });
}

const shown = (text: string) => text.replaceAll(CODE_QUESTION_MARK, '?').trim();

function firstLine(text: string): string {
  const [line = ''] = text.replace(LEADING_MENTIONS_RE, '').trimStart().split('\n', 1);
  return withoutMarkup(line.replace(/^(?:#{1,6}|>|[-*]) +/, '')).trim();
}

export function readFirstLine(body: string): { summary: boolean; question: string | null } {
  const line = firstLine(body);
  const summary = SUMMARY_RE.test(line);
  const question = summary ? undefined : QUESTION_RE.exec(line)?.[0];
  return { summary, question: question ? shown(question) : null };
}

// The web finds these fields by the same names, in apps/web/src/utils/issueWaiting.ts.
const WAITING_FIELDS = ['waiting on', 'esperando'];
const QUESTION_FIELDS = ['question', 'pergunta'];

export interface IssueWait {
  username: string;
  question: string;
}

// Whom the fields of the issue wait on and for what, or null when either is empty.
export async function issueWait(issueId: number): Promise<IssueWait | null> {
  const name = sql<string>`lower(btrim(${customField.name}))`;
  const rows = await db
    .select({ name, value: issueFieldValue.valueText })
    .from(issueFieldValue)
    .innerJoin(customField, eq(customField.id, issueFieldValue.fieldId))
    .where(
      and(
        eq(issueFieldValue.issueId, issueId),
        eq(customField.fieldType, 'text'),
        inArray(name, [...WAITING_FIELDS, ...QUESTION_FIELDS]),
      ),
    )
    .orderBy(asc(customField.position));
  const textOf = (names: string[]) =>
    rows.find((row) => names.includes(row.name) && row.value?.trim())?.value?.trim();
  const username = textOf(WAITING_FIELDS)?.toLowerCase();
  const question = shown(firstLine(textOf(QUESTION_FIELDS) ?? ''));
  return username && question ? { username, question } : null;
}

// "FRENTE 21 — Title" or "F21: Title".
const FRONT_RE = /^(?:FRENTE\s+|F)(\d+)(?:\s*[—–:]|\s+-)\s+/i;

// The number of the front, from the title of the topmost parent, and the title of the issue
// without the prefix that says the same number. A parent in another project is not followed.
export async function issueFront(
  issueId: number,
  title: string,
): Promise<{ front: string | null; title: string }> {
  const [top] = await db.execute<{ title: string }>(sql`
    WITH RECURSIVE up(parent_id, project_id, title, level) AS (
      SELECT parent_id, project_id, title, 1 FROM issue WHERE id = ${issueId}
      UNION ALL
      SELECT i.parent_id, i.project_id, i.title, up.level + 1 FROM issue i
        JOIN up ON i.id = up.parent_id AND i.project_id = up.project_id
       WHERE up.level < ${MAX_SUBTASK_DEPTH}
    )
    SELECT title FROM up ORDER BY level DESC LIMIT 1
  `);
  const front = FRONT_RE.exec(top?.title ?? '')?.[1] ?? null;
  const own = FRONT_RE.exec(title);
  return { front, title: own && own[1] === front ? title.slice(own[0].length) : title };
}
