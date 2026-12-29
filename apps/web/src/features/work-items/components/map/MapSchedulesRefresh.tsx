import { useLiveRefresh } from '@/hooks/useLiveRefresh';
import { qk } from '@/services/queryKeys';
import { revScope } from '@/utils/revScopes';

// A schedule has no marker of its own, so the map reads them again when the board of their
// project moves.
export default function MapSchedulesRefresh({
  projectId,
  projectRef,
}: {
  projectId: number;
  projectRef: string;
}) {
  useLiveRefresh({ scope: revScope.board(projectId), targets: [qk.agentSchedules(projectRef)] });
  return null;
}
