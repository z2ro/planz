import { aiAgent, db, issue, issueActivity, revision } from '@repo/db';
import { inArray, sql } from 'drizzle-orm';
import { groupBy } from '#shared/lib';
import type { ProjectRow } from '#modules/projects/service';
import { checklists } from './checklists';
import { boardLinks, toBoardLinks } from './links';
import { activeIssueRows, fieldValues, toIssueRow } from './service';
import { attachExtensionSources } from './sources';
import { subtaskCount } from './subtasks';

// How far an issue is, as its description says: the first percentage of a first line such as
// "Status (24/12, 14h48): 40%. ...". Null without one. The board leaves the description out, so
// the number is read here.
const statusPercent = sql<number | null>`substring(
  substring(ltrim(left(${issue.description}, 2000), E' \\n') from '^[*]*Status [(][^)]*[)]:[^' || chr(10) || ']*')
  from '(?:^|[^0-9.,])(100|[0-9]{1,2})%')::int`;

// The first "Objetivo: ..." line near the start of the description, with its marks of bold.
const goalLine = sql<string | null>`substring(
  left(${issue.description}, 2000) from '(?n)^(?:[*][*])?Objetivo:.*')`;

// Whether a person wrote the newest comment of the issue, after a comment of an agent or a text
// set in the question field, whoever set it. The map finds that field by the same names. Entries
// a sync brought in, and those without an author, do not count. One aggregate, because Postgres
// runs an EXISTS here as a scan of the comments of every project.
const answered = sql<boolean>`(
  SELECT coalesce((array_agg(g.id IS NULL AND a.kind = 'comment' ORDER BY a.created_at DESC, a.id DESC))[1]
                  AND bool_or(g.id IS NOT NULL OR a.kind = 'activity'), false)
    FROM ${issueActivity} a
    LEFT JOIN ${aiAgent} g ON g.user_id = a.actor_user_id
   WHERE a.issue_id = ${issue}.id
     AND (a.kind = 'comment'
          OR (a.action = 'field'
              AND lower(btrim(a.payload->'subject'->>'value')) IN ('question', 'pergunta')
              AND btrim(a.payload->'to'->>'value') <> ''))
     AND a.actor_user_id IS NOT NULL AND a.actor_source IS NULL)`;

const GOAL_LENGTH = 200;
const withoutBold = (text: string) =>
  text
    .trim()
    .replace(/^\*\*((?:(?!\*\*).)*)\*\*$/, '$1')
    .trim();

function goalOf(line: string | null): string | null {
  if (line === null) return null;
  const text = withoutBold(
    withoutBold(line).replace(/^(?:\*\*Objetivo:\*\*|(?:\*\*)?Objetivo:)/, ''),
  );
  return [...text].slice(0, GOAL_LENGTH).join('').trimEnd() || null;
}

export async function boardIssues(project: ProjectRow) {
  return (await boardIssuesByProject([project])).get(project.id)!;
}

export async function boardIssuesByProject(projects: ProjectRow[]) {
  const ids = projects.map((project) => project.id);
  const scopes = ids.map((id) => `board:${id}`);
  // Read the counters first so an edit during the load is visible to the next poll.
  const markers = scopes.length
    ? await db
        .select({ scope: revision.scope, rev: revision.rev })
        .from(revision)
        .where(inArray(revision.scope, scopes))
    : [];
  const revs = new Map(markers.map((m) => [m.scope, String(m.rev)]));
  const rows = await activeIssueRows(ids, {
    fieldValues,
    links: boardLinks,
    subtaskCount,
    checklists,
    statusPercent,
    goalLine,
    answered,
  });
  const issues = rows.map(
    ({ links, subtaskCount, checklists, statusPercent, goalLine, answered, ...row }) => ({
      ...toIssueRow(row),
      links: toBoardLinks(links),
      subtaskCount,
      checklists,
      statusPercent,
      goal: goalOf(goalLine),
      answered,
    }),
  );
  const groups = groupBy(await attachExtensionSources(issues), (issue) => issue.projectId);
  return new Map(
    projects.map(({ id }) => [
      id,
      { issues: groups.get(id) ?? [], boardRev: revs.get(`board:${id}`) ?? '0' },
    ]),
  );
}
