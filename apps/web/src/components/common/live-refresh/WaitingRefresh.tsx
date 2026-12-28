import { useEffect } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useLiveRefresh } from '@/hooks/useLiveRefresh';
import { qk } from '@/services/queryKeys';
import { revScope } from '@/utils/revScopes';

// A comment moves the marker of its issue but not the one of the board, so a page that shows who an
// issue waits on watches that issue.
export default function WaitingRefresh({
  issueId,
  projectRef,
}: {
  issueId: number;
  projectRef: string;
}) {
  const qc = useQueryClient();
  // The first poll only records the marker, so a comment made before it needs a read of its own.
  // The issues of one board share that read.
  useEffect(() => {
    void qc.invalidateQueries({ queryKey: qk.boardIssues(projectRef) }, { cancelRefetch: false });
  }, [qc, projectRef]);
  useLiveRefresh({ scope: revScope.issue(issueId), targets: [qk.boardIssues(projectRef)] });
  return null;
}
