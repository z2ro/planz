import type { Column } from '@/lib/api/endpoints/columns';
import type { CustomField } from '@/lib/api/endpoints/customFields';
import type { IssueFieldValueEntry } from '@/lib/api/endpoints/issues';
import { isNamedField, namedFieldText } from '@/utils/fieldValues';
import { openSubtasks } from '@/utils/subtasks';

const SESSION_FIELDS = ['sessions', 'sessões'];
export const SESSION_KINDS = ['main', 'implement', 'review'] as const;
const STATES = ['running', 'queued', 'idle'] as const;
const UTC_TIME = /^\d{4}-\d\d-\d\dT\d\d:\d\d(:\d\d(\.\d+)?)?(Z|\+00:00)$/;
// With the slash, so no other host or user name can follow the address.
const LINK_PREFIX = 'https://claude.ai/';
export const SESSION_KEY = /^[A-Za-z0-9-]{1,64}$/;

export interface IssueSession {
  kind: (typeof SESSION_KINDS)[number];
  state: (typeof STATES)[number];
  since: string;
  machine: string;
  repository: string;
  branch: string;
  // Null when the line has no link, or one that is not to a conversation.
  link: string | null;
  // Names the session in the conversation file too. Null when the line has none that is valid.
  key: string | null;
}

// The field of the sessions and the wake-ups. An open issue shows the sessions in a panel in its
// place, and a public page leaves the field out.
export function isSessionField(field: Pick<CustomField, 'name' | 'fieldType'>): boolean {
  return isNamedField(field, SESSION_FIELDS, ['text']);
}

// Date.parse takes 30 February as a day of March.
export function isUtcTime(text: string): boolean {
  if (!UTC_TIME.test(text) || Number.isNaN(Date.parse(text))) return false;
  const day = text.slice(0, 10);
  return new Date(day).toISOString().startsWith(day);
}

const cellsOf = (line: string) => line.split('|').map((cell) => cell.trim());

function parseLine(line: string): IssueSession | null {
  const cells = cellsOf(line);
  if (cells.length !== 7 && cells.length !== 8) return null;
  const [kindCell, stateCell, since, machine, repository, branch, link, key = ''] = cells;
  const kind = SESSION_KINDS.find((each) => each === kindCell);
  const state = STATES.find((each) => each === stateCell);
  if (!kind || !state || !machine) return null;
  if (!isUtcTime(since)) return null;
  return {
    kind,
    state,
    since,
    machine,
    repository,
    branch,
    link: link.startsWith(LINK_PREFIX) ? link : null,
    key: SESSION_KEY.test(key) ? key : null,
  };
}

// The lines of the field, or none for a closed issue.
function sessionLines(
  issue: { columnId: number },
  values: IssueFieldValueEntry[],
  fields: CustomField[],
  columnById: Map<number, Column>,
): string[] {
  if (openSubtasks([issue], columnById).length === 0) return [];
  return (namedFieldText(values, fields, SESSION_FIELDS, ['text']) ?? '').split('\n');
}

// The open Claude Code sessions scripts write into a text field of the issue, one per line:
// kind | state | since | machine | repository | branch | link | key
// The key may be left out. A line in another format is ignored, and a closed issue has no session.
export function issueSessions(...issue: Parameters<typeof sessionLines>): IssueSession[] {
  return sessionLines(...issue).flatMap((line) => parseLine(line) ?? []);
}

// When an agent goes on with the issue, and why. The reason may be empty.
export interface IssueWakeUp {
  time: string;
  reason: string;
}

// The wake-ups scripts write into the same field, one per line: later | time | reason
export function issueWakeUps(...issue: Parameters<typeof sessionLines>): IssueWakeUp[] {
  return sessionLines(...issue).flatMap((line) => {
    const [kind, time, reason, ...rest] = cellsOf(line);
    if (kind !== 'later' || reason === undefined || rest.length > 0 || !isUtcTime(time)) return [];
    return { time, reason };
  });
}
