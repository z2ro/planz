import { useTranslations } from 'next-intl';
import { ApiError } from '@/lib/api/core/client';
import type { ProjectDetail } from '@/lib/api/endpoints/projects';
import { useSession } from '@/lib/auth-client';
import { useFollowedSession } from '@/hooks/useFollowedSession';
import { useSessionTalkQuery } from '@/services/sessionTalk.service';
import ListSkeleton from '@/components/common/skeleton/ListSkeleton';
import type { IssueSession } from '@/utils/issueSessions';
import { viewerCan } from '@/utils/permissions';
import { talkAgent } from '@/utils/sessionTalk';
import SessionPanelHeader from './SessionPanelHeader';
import SessionTalkForm from './SessionTalkForm';
import SessionTalkList from './SessionTalkList';

// What was read stays on the screen when a later read fails or no longer has the session.
export default function SessionPanelBody({
  project,
  issueId,
  sessions,
  opened,
}: {
  project: ProjectDetail;
  issueId: number;
  sessions: IssueSession[];
  opened: IssueSession;
}) {
  const t = useTranslations('issue.sessions.talk');
  const viewer = useSession().data?.user ?? null;
  const query = useSessionTalkQuery(issueId);
  const onIssue = useFollowedSession(opened, sessions);
  const inFile = useFollowedSession(opened, query.data?.sessions, {
    own: onIssue.current,
    others: sessions.filter((session) => session !== onIssue.current),
  });

  const session = onIssue.last ?? opened;
  const ended = onIssue.current === null;
  const stale = inFile.last !== null && (query.isError || inFile.current === null);
  const agent =
    session.kind === 'main' && viewer && viewerCan(project, 'work_items', 'edit')
      ? talkAgent(project.assignees, viewer.id)
      : null;

  // What stands in the place of the conversation while there is none.
  function nothingToShow() {
    if (inFile.last) return t('empty');
    const missing = query.error instanceof ApiError && query.error.status === 404;
    return query.isError && !missing ? t('loadFailed') : t('missing');
  }

  return (
    <>
      <SessionPanelHeader session={session} ended={ended} />
      {inFile.last && inFile.last.items.length > 0 ? (
        <SessionTalkList items={inFile.last.items} />
      ) : (
        <div className="min-h-0 flex-1 overflow-y-auto p-4 text-sm text-muted-foreground">
          {query.isPending ? (
            <ListSkeleton rows={4} rowClassName="h-8" />
          ) : (
            <p>{nothingToShow()}</p>
          )}
        </div>
      )}
      <div role="status" className="shrink-0 text-xs text-muted-foreground">
        {(ended || stale) && (
          <p className="border-t border-divider px-4 py-2">{ended ? t('ended') : t('stale')}</p>
        )}
      </div>
      {agent && <SessionTalkForm issueId={issueId} agent={agent} />}
    </>
  );
}
