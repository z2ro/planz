import type { CustomField, CustomFieldType } from '@/lib/api/endpoints/customFields';
import type {
  IssueFieldValue,
  IssueFieldValueEntry,
  IssueFieldValueInput,
} from '@/lib/api/endpoints/issues';

// Whether a field value carries anything: an empty string and an empty option
// list read as untouched. The create modal skips such a value on save, and the
// body switcher marks the sections that have one.
export function hasFieldValue(
  value: IssueFieldValueInput | undefined,
): value is IssueFieldValueInput {
  if (!value) return false;
  return (
    (value.optionIds?.length ?? 0) > 0 ||
    (value.userIds?.length ?? 0) > 0 ||
    (value.value != null && value.value !== '')
  );
}

// The key that remounts a field's editor. It changes with the field's own stored value
// only, so saving another property of the issue leaves the editor mounted.
export function fieldSaveKey(fieldId: number, current: IssueFieldValue | undefined): string {
  return `${fieldId}-${JSON.stringify(current ?? null)}`;
}

// Whether a field has one of the given names, which are in lower case, and one of the types.
export function isNamedField(
  field: Pick<CustomField, 'name' | 'fieldType'>,
  names: string[],
  types: CustomFieldType[],
): boolean {
  return types.includes(field.fieldType) && names.includes(field.name.trim().toLowerCase());
}

// The first text an issue holds in a field of one of the given names, which are in lower case.
export function namedFieldText(
  values: IssueFieldValueEntry[],
  fields: CustomField[],
  names: string[],
  types: CustomFieldType[],
): string | null {
  for (const field of fields) {
    if (!isNamedField(field, names, types)) continue;
    const entry = values.find((value) => value.fieldId === field.id);
    const text =
      field.fieldType === 'select'
        ? field.options.find((option) => option.id === entry?.optionIds[0])?.value
        : entry?.value;
    if (typeof text === 'string' && text.trim()) return text.trim();
  }
  return null;
}
