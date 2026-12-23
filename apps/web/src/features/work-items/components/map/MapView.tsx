import { useCallback, useMemo, useState } from 'react';
import type { BoardIssue } from '@/lib/api/endpoints/issues';
import { useSession } from '@/lib/auth-client';
import type { WorkItemsViewProps } from '@/utils/project';
import { usePublishIssueOrder } from '@/hooks/usePublishIssueOrder';
import { buildIssueMap } from '../../utils/issueMap';
import { WorkItemsEmpty } from '../shared/WorkItemsEmpty';
import MapCanvas from './MapCanvas';
import MapToolbar from './MapToolbar';

export default function MapView({
  project,
  allIssues,
  filters,
  settings,
  onOpenIssue,
}: WorkItemsViewProps & { allIssues: BoardIssue[] }) {
  const viewer = useSession().data?.user ?? null;
  const [expandedFronts, setExpandedFronts] = useState<ReadonlySet<number>>(new Set());
  const [showClosedFronts, setShowClosedFronts] = useState(false);

  const toggleClosed = useCallback((issueId: number) => {
    setExpandedFronts((current) => {
      const next = new Set(current);
      if (!next.delete(issueId)) next.add(issueId);
      return next;
    });
  }, []);

  const map = useMemo(
    () =>
      buildIssueMap({
        project,
        allIssues,
        sort: settings.sort,
        viewer,
        expandedFronts,
        showClosedFronts,
      }),
    [project, allIssues, settings.sort, viewer, expandedFronts, showClosedFronts],
  );
  usePublishIssueOrder(
    map.nodes.flatMap((node) =>
      node.kind === 'front' || node.kind === 'item' ? [node.issueId] : [],
    ),
  );

  if (project.issues.length === 0) return <WorkItemsEmpty filters={filters} />;

  return (
    <div className="flex h-full flex-col">
      <MapToolbar
        closedFronts={map.closedFronts}
        showClosedFronts={showClosedFronts}
        onToggleClosedFronts={() => setShowClosedFronts((shown) => !shown)}
      />
      <div className="min-h-0 flex-1">
        {map.nodes.length === 0 ? (
          <WorkItemsEmpty filters={filters} />
        ) : (
          <MapCanvas map={map} onToggleClosed={toggleClosed} onOpenIssue={onOpenIssue} />
        )}
      </div>
    </div>
  );
}
