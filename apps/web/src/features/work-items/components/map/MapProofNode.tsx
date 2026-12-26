import type { NodeProps } from '@xyflow/react';
import { Check, Circle } from 'lucide-react';
import { useTranslations } from 'next-intl';
import type { MapProofFlowNode } from '../../utils/mapFlow';
import MapKindIcon from './MapKindIcon';
import MapNodeShell from './MapNodeShell';
import MapProofEntries from './MapProofEntries';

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
      <span className="flex w-full flex-col text-muted-foreground">
        <MapProofEntries
          icon={Check}
          entries={data.checked}
          leftOut={data.done - data.checked.length}
        />
        {data.missing.length > 0 && (
          <span className="flex h-5 items-center font-medium text-foreground">{t('missing')}</span>
        )}
        <MapProofEntries
          icon={Circle}
          entries={data.missing}
          leftOut={data.total - data.done - data.missing.length}
        />
      </span>
    </MapNodeShell>
  );
}
