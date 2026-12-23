import { useCallback, useMemo, useState } from 'react';
import type { BoardIssue } from '@/lib/api/endpoints/issues';
import { useSession } from '@/lib/auth-client';
import type { WorkItemsViewProps } from '@/utils/project';
import { usePublishIssueOrder } from '@/hooks/usePublishIssueOrder';
import { projectOfIssue } from '@/utils/mergedProjects';
import { buildIssueMap } from '../../utils/issueMap';
import type { MapAnswerRequest } from '../../utils/mapFlow';
import { WorkItemsEmpty } from '../shared/WorkItemsEmpty';
import MapAnswerDialog from './MapAnswerDialog';
import MapCanvas from './MapCanvas';
import MapToolbar from './MapToolbar';

export default function MapView({
  project,
  allIssues,
  filters,
  settings,
  onOpenIssue,
  readOnly = false,
}: WorkItemsViewProps & { allIssues: BoardIssue[] }) {
  const viewer = useSession().data?.user ?? null;
  const [expandedFronts, setExpandedFronts] = useState<ReadonlySet<number>>(new Set());
  const [showClosedFronts, setShowClosedFronts] = useState(false);
  const [answering, setAnswering] = useState<MapAnswerRequest | null>(null);
  const answeredIssue = allIssues.find((issue) => issue.id === answering?.issueId);
  // Or the dialog reopens when the card returns.
  if (answering && !answeredIssue) setAnswering(null);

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
        readOnly,
      }),
    [project, allIssues, settings.sort, viewer, expandedFronts, showClosedFronts, readOnly],
  );
  usePublishIssueOrder(
    map.nodes.flatMap((node) =>
      node.kind === 'front' || node.kind === 'item' ? [node.issueId] : [],
    ),
  );

  return (
    <div className="flex h-full flex-col">
      {project.issues.length > 0 && (
        <MapToolbar
          closedFronts={map.closedFronts}
          showClosedFronts={showClosedFronts}
          onToggleClosedFronts={() => setShowClosedFronts((shown) => !shown)}
          readOnly={readOnly}
        />
      )}
      <div className="min-h-0 flex-1">
        {map.nodes.length === 0 ? (
          <WorkItemsEmpty filters={filters} />
        ) : (
          <MapCanvas
            map={map}
            onToggleClosed={toggleClosed}
            onAnswer={setAnswering}
            onOpenIssue={onOpenIssue}
          />
        )}
      </div>
      {answering && answeredIssue && viewer && (
        <MapAnswerDialog
          issue={answeredIssue}
          assignees={projectOfIssue(project, answeredIssue.projectId).assignees}
          viewer={viewer}
          focusReply={answering.reply}
          onOpenIssue={onOpenIssue}
          onClose={() => setAnswering(null)}
        />
      )}
    </div>
  );
}
