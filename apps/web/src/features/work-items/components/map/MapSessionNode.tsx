import type { NodeProps } from '@xyflow/react';
import SessionState from '@/components/common/sessions/SessionState';
import SessionTitle from '@/components/common/sessions/SessionTitle';
import type { MapSessionFlowNode } from '../../utils/mapFlow';
import MapNodeShell from './MapNodeShell';

export default function MapSessionNode({ data }: NodeProps<MapSessionFlowNode>) {
  const { session } = data;
  const place = [session.repository, session.branch].filter(Boolean).join(' · ');
  return (
    <MapNodeShell
      href={session.link}
      className={session.state === 'running' ? 'map-node-session-running' : undefined}
    >
      <SessionTitle session={session} />
      <span className="flex w-full flex-col text-muted-foreground">
        <SessionState session={session} />
        {[session.machine, place].filter(Boolean).map((line, index) => (
          <span key={index} className="flex h-5 items-center">
            <span dir="ltr" title={line} className="truncate">
              {line}
            </span>
          </span>
        ))}
      </span>
    </MapNodeShell>
  );
}
