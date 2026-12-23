import type { NodeProps } from '@xyflow/react';
import { useTranslations } from 'next-intl';
import { cn } from '@/lib/utils';
import type { MapWaitingFlowNode } from '../../utils/mapFlow';
import MapKindIcon from './MapKindIcon';
import MapNodeShell from './MapNodeShell';

export default function MapWaitingNode({ data }: NodeProps<MapWaitingFlowNode>) {
  const t = useTranslations('workItems.map');
  const onYou = data.kind === 'waitingOnYou';
  return (
    <MapNodeShell className={onYou ? 'map-node-waiting-on-you' : undefined}>
      <span
        className={cn(
          'flex h-5 w-full shrink-0 items-center gap-1.5 text-foreground',
          onYou && 'font-semibold',
        )}
      >
        <MapKindIcon kind={data.kind} />
        <span dir="auto" className="truncate">
          {onYou ? t('kinds.waitingOnYou') : t('waitingOn', { name: data.name })}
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
