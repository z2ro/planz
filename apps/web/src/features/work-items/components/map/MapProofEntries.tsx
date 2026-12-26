import type { LucideIcon } from 'lucide-react';
import { useTranslations } from 'next-intl';

export default function MapProofEntries({
  icon: Icon,
  entries,
  leftOut,
}: {
  icon: LucideIcon;
  entries: string[];
  leftOut: number;
}) {
  const t = useTranslations('workItems.map');
  return entries.map((content, index) => (
    <span key={index} className="flex h-5 items-center gap-1.5">
      <Icon aria-hidden className="size-3 shrink-0" />
      <span dir="auto" className="truncate">
        {content}
      </span>
      {leftOut > 0 && index === entries.length - 1 && (
        <span className="ms-auto shrink-0 text-subtle-foreground">
          {t('moreEntries', { count: leftOut })}
        </span>
      )}
    </span>
  ));
}
