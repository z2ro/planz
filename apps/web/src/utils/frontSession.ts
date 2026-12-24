import type { CustomField } from '@/lib/api/endpoints/customFields';
import type { IssueFieldValueEntry } from '@/lib/api/endpoints/issues';
import type { ProjectDetail } from '@/lib/api/endpoints/projects';
import { fieldDefsForType } from '@/utils/fieldDefs';
import { isNamedField } from '@/utils/fieldValues';
import type { FrontPause } from '@/utils/frontPause';
import { issueSessions } from '@/utils/issueSessions';
import { viewerCan } from '@/utils/permissions';
import { isOpenFront } from '@/utils/subtasks';

const OPEN_FIELDS = ['abrir sessão', 'open session'];

export interface FrontSession {
  projectRef: string;
  fieldId: number;
  state: 'none' | 'opening' | 'open';
  // The conversation of an open session.
  link: string | null;
}

// The field a script reads to open the main session of a front. The script clears it.
export function isOpenSessionField(field: Pick<CustomField, 'name' | 'fieldType'>): boolean {
  return isNamedField(field, OPEN_FIELDS, ['boolean']);
}

// Null when there is nothing to show: a subtask, a closed issue, no field for it, no session and
// a viewer who may not create one, or an open session without a link.
// `project` is the issue's own, not a board of several.
export function frontSession(
  project: ProjectDetail,
  issue: { parentId: number | null; columnId: number; typeId: number | null },
  values: IssueFieldValueEntry[],
): FrontSession | null {
  if (!isOpenFront(issue, project.columns)) return null;
  const field = fieldDefsForType(project.customFields, issue.typeId).find(isOpenSessionField);
  if (!field) return null;
  const base = { projectRef: project.project.ref, fieldId: field.id, link: null };

  const columnById = new Map(project.columns.map((column) => [column.id, column]));
  const main = issueSessions(issue, values, project.customFields, columnById).find(
    (session) => session.kind === 'main',
  );
  if (main) return main.link ? { ...base, state: 'open', link: main.link } : null;
  if (values.find((value) => value.fieldId === field.id)?.value === true) {
    return { ...base, state: 'opening' };
  }
  return viewerCan(project, 'work_items', 'edit') ? { ...base, state: 'none' } : null;
}

// The pause to show beside the main session: without an open one there is nothing to pause, but a
// paused front can still be resumed.
export function pauseBeside(
  session: FrontSession | null,
  pause: FrontPause | null,
): FrontPause | null {
  const isOpen = session === null || session.state === 'open';
  return isOpen || pause?.paused ? pause : null;
}
