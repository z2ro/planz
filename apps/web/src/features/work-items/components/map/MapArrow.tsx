import { useMemo } from 'react';
import { useStore, type EdgeProps } from '@xyflow/react';
import { useTranslations } from 'next-intl';
import { createPortal } from 'react-dom';
import type { MapArrowFlowEdge } from '../../utils/mapFlow';

export default function MapArrow({ data, style }: EdgeProps<MapArrowFlowEdge>) {
  const t = useTranslations('workItems.map.kinds');
  const tRelation = useTranslations('issueLinks.relations');
  // xyflow's layer above every line. EdgeLabelRenderer would search for it on each frame of a drag.
  const canvas = useStore((state) => state.domNode);
  const names = useMemo(() => canvas?.querySelector('.react-flow__edgelabel-renderer'), [canvas]);
  if (!data) return null;
  const { kind, line, head, name } = data;

  return (
    <>
      <path d={line} className="react-flow__edge-path" style={style} />
      <path d={head} fill={style?.stroke} />
      {names &&
        createPortal(
          // The edge itself is what a screen reader reads.
          <svg aria-hidden className="absolute size-px overflow-visible">
            <text {...name} className="map-arrow-name" fill={style?.stroke}>
              {kind === 'blocks' ? tRelation('blocks') : t(kind === 'contains' ? 'item' : kind)}
            </text>
          </svg>,
          names,
        )}
    </>
  );
}
