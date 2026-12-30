import {
  customField,
  customFieldOption,
  db,
  issueFieldOption,
  issueFieldValue,
  MAX_SUBTASK_DEPTH,
} from '@repo/db';
import { plainFirstLine } from '@repo/editor';
import { and, asc, eq, inArray, or, sql } from 'drizzle-orm';

// The web finds these fields by the same names, in apps/web/src/utils/issueWaiting.ts.
const WAITING_FIELDS = ['waiting on', 'esperando'];
const QUESTION_FIELDS = ['question', 'pergunta'];

export interface IssueWait {
  // A username or a display name, in lower case.
  name: string;
  question: string;
}

// Whom the fields of the issue wait on and for what, or null when either is empty.
export async function issueWait(projectId: number, issueId: number): Promise<IssueWait | null> {
  const name = sql<string>`lower(btrim(${customField.name}))`;
  const rows = await db
    .select({
      name,
      value: sql<string | null>`coalesce(${issueFieldValue.valueText}, ${customFieldOption.value})`,
    })
    .from(customField)
    .leftJoin(
      issueFieldValue,
      and(eq(issueFieldValue.fieldId, customField.id), eq(issueFieldValue.issueId, issueId)),
    )
    .leftJoin(
      issueFieldOption,
      and(eq(issueFieldOption.fieldId, customField.id), eq(issueFieldOption.issueId, issueId)),
    )
    .leftJoin(customFieldOption, eq(customFieldOption.id, issueFieldOption.optionId))
    .where(
      and(
        eq(customField.projectId, projectId),
        or(
          and(inArray(name, WAITING_FIELDS), inArray(customField.fieldType, ['select', 'text'])),
          and(inArray(name, QUESTION_FIELDS), eq(customField.fieldType, 'text')),
        ),
      ),
    )
    .orderBy(asc(customField.position));
  const textOf = (names: string[]) =>
    rows.find((row) => names.includes(row.name) && row.value?.trim())?.value?.trim();
  const waitsOn = textOf(WAITING_FIELDS)?.toLowerCase();
  const question = plainFirstLine(textOf(QUESTION_FIELDS) ?? '');
  return waitsOn && question ? { name: waitsOn, question } : null;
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
