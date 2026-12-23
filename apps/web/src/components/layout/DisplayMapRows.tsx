import { useTranslations } from 'next-intl';
import type { ViewSettings } from '@/utils/viewSettings';
import { SORT_FIELDS } from '@/utils/viewTypes';
import { byKey } from '@/utils/messageKey';
import DisplayOrderingRow from '@/components/layout/DisplayOrderingRow';
import DisplaySection from '@/components/layout/DisplaySection';

export default function DisplayMapRows({
  settings,
  onChange,
}: {
  settings: ViewSettings;
  onChange: (patch: Partial<ViewSettings>) => void;
}) {
  const sortLabel = byKey(useTranslations('display.sortFields'));
  return (
    <DisplaySection>
      <DisplayOrderingRow
        sort={settings.sort}
        options={SORT_FIELDS.map((value) => ({ value, label: sortLabel(value) }))}
        onChange={(sort) => onChange({ sort })}
      />
    </DisplaySection>
  );
}
