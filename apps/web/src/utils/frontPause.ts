import type { CustomField } from '@/lib/api/endpoints/customFields';
import type { IssueFieldValueEntry } from '@/lib/api/endpoints/issues';
import type { ProjectDetail } from '@/lib/api/endpoints/projects';
import { fieldDefsForType } from '@/utils/fieldDefs';
import { isNamedField } from '@/utils/fieldValues';
import { viewerCan } from '@/utils/permissions';
import { isOpenFront } from '@/utils/subtasks';

const PAUSE_FIELDS = ['pausado', 'paused'];

export interface FrontPause {
  projectRef: string;
  fieldId: number;
  paused: boolean;
  canEdit: boolean;
}

// The field a script reads to end the sessions of a front and to start them again.
export function isPauseField(field: Pick<CustomField, 'name' | 'fieldType'>): boolean {
  return isNamedField(field, PAUSE_FIELDS, ['boolean']);
}

// Null when the issue cannot be paused: a subtask, a closed issue, or no field for it.
// `project` is the issue's own, not a board of several.
export function frontPause(
  project: ProjectDetail,
  issue: { parentId: number | null; columnId: number; typeId: number | null },
  values: IssueFieldValueEntry[],
): FrontPause | null {
  if (!isOpenFront(issue, project.columns)) return null;
  const field = fieldDefsForType(project.customFields, issue.typeId).find(isPauseField);
  if (!field) return null;
  return {
    projectRef: project.project.ref,
    fieldId: field.id,
    paused: values.find((value) => value.fieldId === field.id)?.value === true,
    canEdit: viewerCan(project, 'work_items', 'edit'),
  };
}
