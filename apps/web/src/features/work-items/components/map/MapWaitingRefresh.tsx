import { useLiveRefresh } from '@/hooks/useLiveRefresh';
import { qk } from '@/services/queryKeys';
import { revScope } from '@/utils/revScopes';

// A comment moves the marker of its issue but not the one of the board, so the map watches the
// issues whose card a comment changes.
export default function MapWaitingRefresh({
  issueId,
  projectRef,
}: {
  issueId: number;
  projectRef: string;
}) {
  useLiveRefresh({ scope: revScope.issue(issueId), targets: [qk.boardIssues(projectRef)] });
  return null;
}
