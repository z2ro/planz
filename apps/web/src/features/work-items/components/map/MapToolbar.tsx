import { ArrowRight } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';
import type { MapFrontChoice, MapKind } from '../../utils/issueMap';
import { BLOCKS_COLOR, MAP_KINDS } from '../../utils/mapKinds';
import MapFrontFilter from './MapFrontFilter';
import MapKindIcon from './MapKindIcon';

const KINDS = Object.keys(MAP_KINDS) as MapKind[];

// The legend, whose entry for the fronts chooses which ones show, and the switch for the closed
// fronts when there are any. A public map, which is the read-only one, shows no session and no
// agenda, so its legend names neither.
export default function MapToolbar({
  fronts,
  onShowFronts,
  closedFronts,
  showClosedFronts,
  onToggleClosedFronts,
  readOnly,
}: {
  fronts: MapFrontChoice[];
  onShowFronts: (issueIds: number[], shown: boolean) => void;
  closedFronts: number;
  showClosedFronts: boolean;
  onToggleClosedFronts: () => void;
  readOnly: boolean;
}) {
  const t = useTranslations('workItems.map');
  const tRelation = useTranslations('issueLinks.relations');
  return (
    <div className="flex min-h-10 flex-wrap items-center gap-x-4 gap-y-1 border-b border-divider px-3 py-1.5 text-xs text-muted-foreground">
      {fronts.length > 0 && <MapFrontFilter fronts={fronts} onShow={onShowFronts} />}
      {KINDS.filter(
        (kind) =>
          !(readOnly && (kind === 'session' || kind === 'agenda')) &&
          !(kind === 'front' && fronts.length > 0),
      ).map((kind) => (
        <span key={kind} className="flex items-center gap-1.5">
          <MapKindIcon kind={kind} />
          {t(`kinds.${kind}`)}
        </span>
      ))}
      <span className="flex items-center gap-1.5">
        <ArrowRight
          aria-hidden
          className="size-3.5 rtl:rotate-180"
          style={{ color: BLOCKS_COLOR }}
        />
        {tRelation('blocks')}
      </span>
      {closedFronts > 0 && (
        <Button
          variant="ghost"
          size="sm"
          className="ms-auto h-7 text-xs"
          aria-pressed={showClosedFronts}
          onClick={onToggleClosedFronts}
        >
          {showClosedFronts
            ? t('hideClosedFronts', { count: closedFronts })
            : t('showClosedFronts', { count: closedFronts })}
        </Button>
      )}
    </div>
  );
}
