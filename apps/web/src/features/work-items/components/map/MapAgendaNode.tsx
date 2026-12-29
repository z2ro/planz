import type { NodeProps } from '@xyflow/react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { useWorkspaceSlug } from '@/hooks/useWorkspaceSlug';
import { dayKey, formatDateTime, formatTime } from '@/utils/dates';
import { aiTeamPath } from '@/utils/paths';
import type { MapAgendaFlowNode } from '../../utils/mapFlow';
import MapKindIcon from './MapKindIcon';
import MapNodeShell from './MapNodeShell';

export default function MapAgendaNode({ data }: NodeProps<MapAgendaFlowNode>) {
  const t = useTranslations('workItems.map');
  const ws = useWorkspaceSlug();
  const today = dayKey(new Date().toISOString());
  return (
    <MapNodeShell still>
      <span className="flex h-5 w-full shrink-0 items-center gap-1.5 text-foreground">
        <MapKindIcon kind="agenda" />
        {t('kinds.agenda')}
      </span>
      <span className="flex w-full flex-col text-muted-foreground">
        {data.entries.map(({ time, text, scheduleOf }, index) => {
          const line = text || t('checksAgain');
          const lineProps = { dir: 'auto', title: line, className: 'truncate' } as const;
          return (
            <span key={index} className="flex h-5 items-center gap-1.5">
              <time dateTime={time} className="shrink-0 text-foreground tabular-nums">
                {dayKey(time) === today ? formatTime(time) : formatDateTime(time)}
              </time>
              {scheduleOf ? (
                <Link
                  {...lineProps}
                  href={aiTeamPath(ws, scheduleOf, 'schedules')}
                  className="truncate rounded-sm outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
                >
                  {line}
                </Link>
              ) : (
                <span {...lineProps}>{line}</span>
              )}
              {data.leftOut > 0 && index === data.entries.length - 1 && (
                <span className="ms-auto shrink-0 text-subtle-foreground">
                  {t('moreEntries', { count: data.leftOut })}
                </span>
              )}
            </span>
          );
        })}
      </span>
    </MapNodeShell>
  );
}
