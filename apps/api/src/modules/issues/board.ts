import { db, issue, revision } from '@repo/db';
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
  });
  const issues = rows.map(
    ({ links, subtaskCount, checklists, statusPercent, goalLine, ...row }) => ({
      ...toIssueRow(row),
      links: toBoardLinks(links),
      subtaskCount,
      checklists,
      statusPercent,
      goal: goalOf(goalLine),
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
