import { useCallback, useMemo, useState } from 'react';
import dynamic from 'next/dynamic';
import type { BoardIssue } from '@/lib/api/endpoints/issues';
import { useSession } from '@/lib/auth-client';
import WaitingRefresh from '@/components/common/live-refresh/WaitingRefresh';
import type { WorkItemsViewProps } from '@/utils/project';
import { usePersistedSet } from '@/hooks/usePersistedSet';
import { usePublishIssueOrder } from '@/hooks/usePublishIssueOrder';
import { issueSessions, type IssueSession } from '@/utils/issueSessions';
import { projectOfIssue } from '@/utils/mergedProjects';
import { runtimeEnv } from '@/utils/runtimeEnv';
import { buildIssueMap } from '../../utils/issueMap';
import type { MapAnswerRequest } from '../../utils/mapFlow';
import { WorkItemsEmpty } from '../shared/WorkItemsEmpty';
import MapAnswerDialog from './MapAnswerDialog';
import MapCanvas from './MapCanvas';
import MapToolbar from './MapToolbar';

const SessionPanel = dynamic(() => import('@/components/common/sessions/SessionPanel'));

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
  // The hidden ones are kept, not the shown, so a new front shows.
  const { values: hiddenFronts, setMember: setHiddenFront } = usePersistedSet(
    `map-fronts-hidden:${project.project.id}`,
  );
  const [answering, setAnswering] = useState<MapAnswerRequest | null>(null);
  const answeredIssue = allIssues.find((issue) => issue.id === answering?.issueId);
  // Or the dialog reopens when the card returns.
  if (answering && !answeredIssue) setAnswering(null);

  const [talk, setTalk] = useState<{ issue: BoardIssue; session: IssueSession } | null>(null);
  const canOpenSession = !readOnly && runtimeEnv().sessionTalk === true;
  const openSession = useCallback(
    (issueId: number, session: IssueSession) => {
      const issue = allIssues.find((each) => each.id === issueId);
      if (issue) setTalk({ issue, session });
    },
    [allIssues],
  );
  const talkProject = talk && projectOfIssue(project, talk.issue.projectId);
  // The issue as it is now: one that left the board has no session, and its panel stays.
  const talkIssue = allIssues.find((issue) => issue.id === talk?.issue.id);
  const talkSessions = useMemo(() => {
    if (!talkIssue || !talkProject) return [];
    const columnById = new Map(project.columns.map((column) => [column.id, column]));
    return issueSessions(talkIssue, talkIssue.fieldValues, talkProject.customFields, columnById);
  }, [project.columns, talkIssue, talkProject]);
  // The issue opens on the same edge, under the panel.
  const openIssue = useCallback(
    (issueId: number) => {
      setTalk(null);
      onOpenIssue(issueId);
    },
    [onOpenIssue],
  );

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
        hiddenFronts,
        showClosedFronts,
        readOnly,
      }),
    [
      project,
      allIssues,
      settings.sort,
      viewer,
      expandedFronts,
      hiddenFronts,
      showClosedFronts,
      readOnly,
    ],
  );
  // The issues that wait on the viewer, or did until a person answered.
  const watched = useMemo(() => {
    if (readOnly) return [];
    const ids = new Set(
      map.nodes.flatMap((node) =>
        node.kind === 'waitingOnYou' || (node.kind === 'waiting' && node.answered)
          ? [node.issueId]
          : [],
      ),
    );
    return project.issues.filter((issue) => ids.has(issue.id));
  }, [map, project.issues, readOnly]);
  usePublishIssueOrder(
    map.nodes.flatMap((node) =>
      node.kind === 'front' || node.kind === 'item' ? [node.issueId] : [],
    ),
  );

  return (
    <div className="flex h-full flex-col">
      {watched.map(({ id, projectId }) => (
        <WaitingRefresh
          key={id}
          issueId={id}
          projectRef={projectOfIssue(project, projectId).project.ref}
        />
      ))}
      {project.issues.length > 0 && (
        <MapToolbar
          fronts={map.frontChoices}
          onShowFronts={(issueIds, shown) =>
            issueIds.forEach((id) => setHiddenFront(String(id), !shown))
          }
          closedFronts={map.closedFronts}
          showClosedFronts={showClosedFronts}
          onToggleClosedFronts={() => setShowClosedFronts((shown) => !shown)}
          readOnly={readOnly}
        />
      )}
      <div className="min-h-0 flex-1">
        {map.frontChoices.length === 0 ? (
          <WorkItemsEmpty filters={filters} />
        ) : (
          <MapCanvas
            map={map}
            onToggleClosed={toggleClosed}
            onAnswer={setAnswering}
            onOpenSession={canOpenSession ? openSession : undefined}
            onOpenIssue={openIssue}
          />
        )}
      </div>
      {answering && answeredIssue && viewer && (
        <MapAnswerDialog
          issue={answeredIssue}
          project={projectOfIssue(project, answeredIssue.projectId)}
          viewer={viewer}
          focusReply={answering.reply}
          onOpenIssue={openIssue}
          onClose={() => setAnswering(null)}
        />
      )}
      {talk && talkProject?.project.id === talk.issue.projectId && (
        <SessionPanel
          project={talkProject}
          issueId={talk.issue.id}
          sessions={talkSessions}
          opened={talk.session}
          onClose={() => setTalk(null)}
        />
      )}
    </div>
  );
}
