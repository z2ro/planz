import type { NodeProps } from '@xyflow/react';
import { Check } from 'lucide-react';
import { useTranslations } from 'next-intl';
import type { MapProofFlowNode } from '../../utils/mapFlow';
import MapKindIcon from './MapKindIcon';
import MapNodeShell from './MapNodeShell';

export default function MapProofNode({ data }: NodeProps<MapProofFlowNode>) {
  const t = useTranslations('workItems.map');
  return (
    <MapNodeShell>
      <span className="flex h-5 w-full shrink-0 items-center gap-1.5 text-foreground">
        <MapKindIcon kind="proof" />
        {t('kinds.proof')}
        <span className="ms-auto text-muted-foreground tabular-nums">
          {t('proofCount', { done: data.done, total: data.total })}
        </span>
      </span>
      {data.checked.length > 0 && (
        <span className="flex w-full flex-col text-muted-foreground">
          {data.checked.map((content, index) => (
            <span key={index} className="flex h-5 items-center gap-1.5">
              <Check aria-hidden className="size-3 shrink-0" />
              <span dir="auto" className="truncate">
                {content}
              </span>
            </span>
          ))}
        </span>
      )}
    </MapNodeShell>
  );
}
