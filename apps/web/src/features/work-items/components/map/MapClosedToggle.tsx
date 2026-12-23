import { ChevronDown, ChevronRight } from 'lucide-react';
import { useTranslations } from 'next-intl';

export default function MapClosedToggle({
  count,
  expanded,
  onToggle,
}: {
  count: number;
  expanded: boolean;
  onToggle: () => void;
}) {
  const t = useTranslations('workItems.map');
  const Chevron = expanded ? ChevronDown : ChevronRight;
  return (
    <button
      type="button"
      aria-expanded={expanded}
      // A click that reaches the canvas opens the issue.
      onClick={(e) => {
        e.stopPropagation();
        onToggle();
      }}
      className="mx-2 mb-2 flex shrink-0 cursor-pointer items-center gap-1 rounded px-1 text-subtle-foreground hover:bg-accent hover:text-foreground"
    >
      <Chevron className="size-3 shrink-0 rtl:-scale-x-100" />
      <span className="truncate">
        {expanded ? t('hideClosedSubtasks', { count }) : t('showClosedSubtasks', { count })}
      </span>
    </button>
  );
}
