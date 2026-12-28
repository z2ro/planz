import type { NodeProps } from '@xyflow/react';
import { useTranslations } from 'next-intl';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import type { MapWaitingFlowNode } from '../../utils/mapFlow';
import MapKindIcon from './MapKindIcon';
import MapNodeShell from './MapNodeShell';

export default function MapWaitingNode({ data }: NodeProps<MapWaitingFlowNode>) {
  const t = useTranslations('workItems.map');
  const onYou = data.kind === 'waitingOnYou';
  const waitingOn = data.answered ? t('answeredWaiting') : t('waitingOn', { name: data.name });
  const answers = data.answered ? (['reply'] as const) : (['approve', 'reply'] as const);
  return (
    <MapNodeShell
      className={onYou ? 'map-node-waiting-on-you' : undefined}
      action={
        data.canAnswer ? (
          <div className="flex shrink-0 gap-2 px-3 pb-2">
            {answers.map((label) => (
              <Button
                key={label}
                size="sm"
                variant="outline"
                className="h-7 flex-1 text-xs"
                // A click that reaches the canvas opens the issue.
                onClick={(e) => {
                  e.stopPropagation();
                  data.onAnswer({ issueId: data.issueId, reply: label === 'reply' });
                }}
              >
                {t(`answer.${label}`)}
              </Button>
            ))}
          </div>
        ) : undefined
      }
    >
      <span
        className={cn(
          'flex h-5 w-full shrink-0 items-center gap-1.5 text-foreground',
          onYou && 'font-semibold',
        )}
      >
        <MapKindIcon kind={data.kind} />
        <span dir="auto" className="truncate">
          {onYou ? t('kinds.waitingOnYou') : waitingOn}
        </span>
      </span>
      {data.question && (
        <span
          dir="auto"
          title={data.question}
          className="line-clamp-2 w-full leading-4 text-muted-foreground"
        >
          {data.question}
        </span>
      )}
    </MapNodeShell>
  );
}
