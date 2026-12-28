import Link from 'next/link';
import { useShell } from '@/context/shellContext';
import { useWorkspaceSlug } from '@/hooks/useWorkspaceSlug';
import type { BoardIssue } from '@/lib/api/endpoints/issues';
import { issuePath } from '@/utils/paths';

// A click opens the issue in the side panel; a modified click keeps the link's own new tab.
export default function SessionsIssueLink({
  issue,
  projectRef,
}: {
  issue: BoardIssue;
  projectRef: string;
}) {
  const ws = useWorkspaceSlug();
  const { onOpenHomeIssue } = useShell();
  return (
    <Link
      href={issuePath(ws, projectRef, issue.sequenceNumber)}
      onClick={(e) => {
        if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
        e.preventDefault();
        onOpenHomeIssue(projectRef, issue.id);
      }}
      className="rounded-sm outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring"
    >
      <bdi className="font-mono text-xs text-muted-foreground">{issue.identifier}</bdi>{' '}
      <bdi>{issue.title}</bdi>
    </Link>
  );
}
