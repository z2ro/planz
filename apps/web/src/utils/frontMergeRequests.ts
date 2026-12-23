import type { Column } from '@/lib/api/endpoints/columns';
import type { CustomField } from '@/lib/api/endpoints/customFields';
import type { IssueFieldValueEntry } from '@/lib/api/endpoints/issues';
import { isNamedField, namedFieldText } from '@/utils/fieldValues';
import { isUtcTime } from '@/utils/issueSessions';
import { isOpenFront } from '@/utils/subtasks';

const MERGE_REQUEST_FIELDS = ['mrs'];

export interface FrontMergeRequest {
  name: string;
  event: string;
  at: string;
  // Null when the line has no link, or one that is not a valid https address.
  link: string | null;
}

export function isMergeRequestField(field: Pick<CustomField, 'name' | 'fieldType'>): boolean {
  return isNamedField(field, MERGE_REQUEST_FIELDS, ['text']);
}

function parseLine(line: string): FrontMergeRequest | null {
  const cells = line.split('|').map((cell) => cell.trim());
  if (cells.length !== 4) return null;
  const [name, event, at, link] = cells;
  if (!name || !isUtcTime(at)) return null;
  return { name, event, at, link: link.startsWith('https://') && URL.canParse(link) ? link : null };
}

// The merge requests a script writes into a text field of a front, one per line:
// name | last event | when (UTC) | link
// A line in another format is ignored. A subtask and a closed issue have none.
export function frontMergeRequests(
  issue: { parentId: number | null; columnId: number },
  values: IssueFieldValueEntry[],
  fields: CustomField[],
  columns: Column[],
): FrontMergeRequest[] {
  if (!isOpenFront(issue, columns)) return [];
  const text = namedFieldText(values, fields, MERGE_REQUEST_FIELDS, ['text']) ?? '';
  return text.split('\n').flatMap((line) => parseLine(line) ?? []);
}
