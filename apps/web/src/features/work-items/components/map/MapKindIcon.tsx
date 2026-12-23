import type { MapKind } from '../../utils/issueMap';
import { MAP_KINDS } from '../../utils/mapKinds';

export default function MapKindIcon({ kind }: { kind: MapKind }) {
  const { icon: Icon, color } = MAP_KINDS[kind];
  return <Icon aria-hidden className="size-3.5 shrink-0" style={{ color }} />;
}
