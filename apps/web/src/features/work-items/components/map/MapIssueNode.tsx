import type { NodeProps } from '@xyflow/react';
import { ListTree } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { cn } from '@/lib/utils';
import FrontPauseButton from '@/components/common/front-pause/FrontPauseButton';
import FrontPausedBadge from '@/components/common/front-pause/FrontPausedBadge';
import FrontSessionControl from '@/components/common/front-session/FrontSessionControl';
import StateIcon from '@/components/common/StateIcon';
import type { MapIssueFlowNode } from '../../utils/mapFlow';
import MapClosedToggle from './MapClosedToggle';
import MapKindIcon from './MapKindIcon';
import MapNodeShell from './MapNodeShell';

export default function MapIssueNode({ data }: NodeProps<MapIssueFlowNode>) {
  const t = useTranslations('workItems');
  const { issue, column } = data;
  const front = data.kind === 'front' ? data : null;
  const singlePercent = data.provenPercent === null ? data.percent : null;

  return (
    <MapNodeShell
      action={
        front && (
          <>
            {(front.session || front.pause?.canEdit) && (
              // A click that reaches the canvas opens the issue, also one in the dialog, whose
              // events go up the React tree. A press on a card drags the map without `nopan`.
              <div
                className="nopan mx-3 mb-2 flex shrink-0 flex-col items-start gap-2 self-start"
                onClick={(e) => e.stopPropagation()}
              >
                {front.session && (
                  <FrontSessionControl issue={issue} session={front.session} className="h-6 px-2" />
                )}
                {front.pause?.canEdit && (
                  <FrontPauseButton issue={issue} pause={front.pause} className="h-6 px-2" />
                )}
              </div>
            )}
            {front.closedCount > 0 && (
              <MapClosedToggle
                count={front.closedCount}
                expanded={front.expanded}
                onToggle={() => data.onToggleClosed(issue.id)}
              />
            )}
          </>
        )
      }
    >
      <span className="flex w-full items-center gap-1.5 text-subtle-foreground">
        <MapKindIcon kind={data.kind} />
        <span className="shrink-0 tabular-nums">{issue.identifier}</span>
        {front?.projectName && (
          <span dir="auto" className="ms-auto truncate text-muted-foreground">
            {front.projectName}
          </span>
        )}
      </span>
      <span
        dir="auto"
        className={cn(
          'w-full text-sm leading-snug',
          front ? 'line-clamp-2 font-medium' : 'truncate',
          column?.stateType === 'completed' ? 'text-muted-foreground' : 'text-foreground',
        )}
      >
        {issue.title}
      </span>
      {data.goal && (
        <span
          dir="auto"
          title={data.goal}
          className="line-clamp-2 w-full shrink-0 leading-4 break-words text-muted-foreground"
        >
          {t('map.goal', { goal: data.goal })}
        </span>
      )}
      {data.provenPercent !== null && (
        <span className="w-full shrink-0 truncate font-medium text-foreground tabular-nums">
          {t('map.declaredAndProven', {
            declared: data.percent ?? 0,
            proven: data.provenPercent,
          })}
        </span>
      )}
      <span className="flex w-full items-center gap-1.5 text-muted-foreground">
        {column && (
          <>
            <StateIcon
              stateType={column.stateType}
              color={column.color}
              className="size-3 shrink-0"
            />
            <span dir="auto" className="truncate">
              {column.name}
            </span>
          </>
        )}
        {front?.pause?.paused && <FrontPausedBadge />}
        {singlePercent !== null && (
          <span className="ms-auto shrink-0 font-medium text-foreground tabular-nums">
            {singlePercent}%
          </span>
        )}
        {front && front.progress.total > 0 && (
          <span
            title={t('subtasksDone', front.progress)}
            className={cn(
              'flex shrink-0 items-center gap-1 text-subtle-foreground tabular-nums',
              singlePercent === null && 'ms-auto',
            )}
          >
            <ListTree aria-hidden className="size-3" />
            {front.progress.done}/{front.progress.total}
          </span>
        )}
      </span>
    </MapNodeShell>
  );
}
