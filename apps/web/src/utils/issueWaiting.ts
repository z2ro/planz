import type { Column } from '@/lib/api/endpoints/columns';
import type { CustomField } from '@/lib/api/endpoints/customFields';
import type { BoardIssue } from '@/lib/api/endpoints/issues';
import { isNamedField, namedFieldText } from '@/utils/fieldValues';
import { openSubtasks } from '@/utils/subtasks';

// The custom fields are found by name, in English or in Portuguese.
const WAITING_FIELDS = ['waiting on', 'esperando'];
const QUESTION_FIELDS = ['question', 'pergunta'];

export interface WaitingViewer {
  name: string;
  username?: string | null;
}

export interface IssueWaiting {
  kind: 'waiting' | 'waitingOnYou';
  name: string;
  question: string | null;
  // Whether the wait was on the viewer until a person answered. The kind is then `waiting`.
  answered: boolean;
}

function isViewer(name: string, viewer: WaitingViewer | null): boolean {
  const wanted = name.toLowerCase();
  return [viewer?.name, viewer?.username].some((own) => own?.trim().toLowerCase() === wanted);
}

export const isQuestionField = (field: Pick<CustomField, 'name' | 'fieldType'>) =>
  isNamedField(field, QUESTION_FIELDS, ['text']);

export interface FieldQuestion {
  fieldId: number;
  text: string;
}

export function fieldQuestionOf(
  { fieldValues }: Pick<BoardIssue, 'fieldValues'>,
  fields: CustomField[],
): FieldQuestion | null {
  for (const field of fields) {
    const text = namedFieldText(fieldValues, [field], QUESTION_FIELDS, ['text']);
    if (text !== null) return { fieldId: field.id, text };
  }
  return null;
}

export function waitingOf(
  issue: Pick<BoardIssue, 'fieldValues' | 'answered'>,
  fields: CustomField[],
  viewer: WaitingViewer | null,
): IssueWaiting | null {
  const name = namedFieldText(issue.fieldValues, fields, WAITING_FIELDS, ['select', 'text']);
  if (name === null) return null;
  const namesViewer = isViewer(name, viewer);
  const answered = namesViewer && issue.answered === true;
  return {
    kind: namesViewer && !answered ? 'waitingOnYou' : 'waiting',
    name,
    answered,
    question: fieldQuestionOf(issue, fields)?.text ?? null,
  };
}

// Who an issue waits on. A closed issue waits on no one, whatever its field still says.
export function issueWaiting(
  issue: BoardIssue,
  fields: CustomField[],
  columnById: Map<number, Column>,
  viewer: WaitingViewer | null,
): IssueWaiting | null {
  if (openSubtasks([issue], columnById).length === 0) return null;
  return waitingOf(issue, fields, viewer);
}
