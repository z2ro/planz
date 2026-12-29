import { ChevronDown } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import type { MapFrontChoice } from '../../utils/issueMap';
import MapKindIcon from './MapKindIcon';

// The fronts of the map, each with a switch that leaves it out. A bell stands on the button
// while one that is left out waits on the viewer.
export default function MapFrontFilter({
  fronts,
  onShow,
}: {
  fronts: MapFrontChoice[];
  onShow: (issueIds: number[], shown: boolean) => void;
}) {
  const t = useTranslations('workItems.map');
  const shown = fronts.filter((front) => !front.hidden).length;
  const ids = fronts.map((front) => front.issue.id);
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="sm" className="-ms-2 h-7 gap-1.5 px-2 text-xs">
          <MapKindIcon kind="front" />
          {t('kinds.front')}
          {shown < fronts.length && (
            <span className="text-foreground">
              {t('frontsShown', { shown, total: fronts.length })}
            </span>
          )}
          {fronts.some((front) => front.hidden && front.waitsOnViewer) && (
            <span title={t('kinds.waitingOnYou')}>
              <MapKindIcon kind="waitingOnYou" />
              <span className="sr-only">{t('kinds.waitingOnYou')}</span>
            </span>
          )}
          <ChevronDown aria-hidden className="size-3" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="max-w-96">
        <DropdownMenuItem
          disabled={shown === fronts.length}
          onSelect={(e) => {
            e.preventDefault();
            onShow(ids, true);
          }}
        >
          {t('showAllFronts')}
        </DropdownMenuItem>
        <DropdownMenuItem
          disabled={shown === 0}
          onSelect={(e) => {
            e.preventDefault();
            onShow(ids, false);
          }}
        >
          {t('hideAllFronts')}
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        {fronts.map(({ issue, hidden, waitsOnViewer }) => (
          <DropdownMenuCheckboxItem
            key={issue.id}
            checked={!hidden}
            onCheckedChange={(checked) => onShow([issue.id], checked)}
            // Stays open, to choose more than one.
            onSelect={(e) => e.preventDefault()}
          >
            <span className="shrink-0 text-muted-foreground">{issue.identifier}</span>
            <span dir="auto" className="truncate" title={issue.title}>
              {issue.title}
            </span>
            {waitsOnViewer && (
              <span className="ms-auto" title={t('kinds.waitingOnYou')}>
                <MapKindIcon kind="waitingOnYou" />
                <span className="sr-only">{t('kinds.waitingOnYou')}</span>
              </span>
            )}
          </DropdownMenuCheckboxItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
