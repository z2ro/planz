import { splitIssueRefs } from '@/components/common/editor/issueRef';
import type { AgentSchedule } from '@/lib/api/endpoints/agentSchedules';
import type { ProjectDetail } from '@/lib/api/endpoints/projects';
import { issueWakeUps } from '@/utils/issueSessions';
import { projectOfIssue } from '@/utils/mergedProjects';
import { openSubtasks } from '@/utils/subtasks';

export interface AgendaEntry {
  time: string;
  // Empty for a wake-up without a reason.
  text: string;
  // The ref of the project whose schedule it is, or null for a wake-up.
  scheduleOf: string | null;
}

export const projectsOnBoard = (project: ProjectDetail): ProjectDetail[] =>
  project.merged?.projects ?? [project];

function firstCited(text: string, key: string): string | null {
  const cited = splitIssueRefs(text, [key]).find((part) => part.kind === 'issue');
  return cited ? `${cited.key}-${cited.sequence}` : null;
}

// Whether the day of the month and the month are single numbers. A cron of six fields starts with
// the seconds.
function isForOneDay(cron: string): boolean {
  const fields = cron.trim().split(/\s+/);
  const day = fields.length > 5 ? 3 : 2;
  return [fields[day], fields[day + 1]].every((field) => /^\d+$/.test(field ?? ''));
}

// The one issue a schedule is about. The task of a recurring schedule may cite an issue only as
// the place to write to, so there the name alone decides.
function issueOfSchedule({ name, prompt, cron }: AgentSchedule, key: string): string | null {
  return firstCited(name, key) ?? (cron && isForOneDay(cron) ? firstCited(prompt, key) : null);
}

// What is still ahead for each open issue of the board, soonest first: the wake-ups in its field
// and the schedules of its project that are about it. An issue with nothing ahead has no entry.
export function issueAgendas(
  project: ProjectDetail,
  schedules: AgentSchedule[],
  now: number,
): Map<number, AgendaEntry[]> {
  // Two projects of a board can have the same key, so the identifiers are kept by project.
  const byIdentifier = new Map<string, AgendaEntry[]>();
  for (const schedule of schedules) {
    const { projectId, status, supported, type, nextRunAt, name } = schedule;
    if (status !== 'active' || !supported || type !== 'cron' || !nextRunAt) continue;
    const own = projectsOnBoard(project).find((each) => each.project.id === projectId);
    const identifier = own && issueOfSchedule(schedule, own.project.key);
    if (!identifier) continue;
    const at = `${projectId}:${identifier}`;
    const entry = { time: nextRunAt, text: name, scheduleOf: own.project.ref };
    byIdentifier.set(at, [...(byIdentifier.get(at) ?? []), entry]);
  }

  const columnById = new Map(project.columns.map((column) => [column.id, column]));
  const agendas = new Map<number, AgendaEntry[]>();
  for (const issue of openSubtasks(project.issues, columnById)) {
    const { customFields } = projectOfIssue(project, issue.projectId);
    const wakeUps = issueWakeUps(issue, issue.fieldValues, customFields, columnById);
    const entries = [
      ...wakeUps.map(({ time, reason }) => ({ time, text: reason, scheduleOf: null })),
      ...(byIdentifier.get(`${issue.projectId}:${issue.identifier}`) ?? []),
    ]
      .filter(({ time }) => Date.parse(time) > now)
      .sort((a, b) => Date.parse(a.time) - Date.parse(b.time));
    if (entries.length > 0) agendas.set(issue.id, entries);
  }
  return agendas;
}
