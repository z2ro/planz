import type { NodeProps } from '@xyflow/react';
import { ListTree } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { cn } from '@/lib/utils';
import StateIcon from '@/components/common/StateIcon';
import type { MapIssueFlowNode } from '../../utils/mapFlow';
import MapClosedToggle from './MapClosedToggle';
import MapKindIcon from './MapKindIcon';
import MapNodeShell from './MapNodeShell';

export default function MapIssueNode({ data }: NodeProps<MapIssueFlowNode>) {
  const t = useTranslations('workItems');
  const { issue, column } = data;
  const front = data.kind === 'front' ? data : null;

  return (
    <MapNodeShell
      action={
        front && front.closedCount > 0 ? (
          <MapClosedToggle
            count={front.closedCount}
            expanded={front.expanded}
            onToggle={() => data.onToggleClosed(issue.id)}
          />
        ) : undefined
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
        {front && front.progress.total > 0 && (
          <span
            title={t('subtasksDone', front.progress)}
            className="ms-auto flex shrink-0 items-center gap-1 text-subtle-foreground tabular-nums"
          >
            <ListTree aria-hidden className="size-3" />
            {front.progress.done}/{front.progress.total}
          </span>
        )}
      </span>
    </MapNodeShell>
  );
}
