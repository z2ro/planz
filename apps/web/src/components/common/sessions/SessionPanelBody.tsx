import { useState, type ElementType, type ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import { ApiError } from '@/lib/api/core/client';
import type { ProjectDetail } from '@/lib/api/endpoints/projects';
import { useSession } from '@/lib/auth-client';
import { useSessionTalkQuery, useTypedItems } from '@/services/sessionTalk.service';
import ListSkeleton from '@/components/common/skeleton/ListSkeleton';
import type { IssueSession } from '@/utils/issueSessions';
import { viewerCan } from '@/utils/permissions';
import { talkAgent, type TalkItem, type TalkSession } from '@/utils/sessionTalk';
import SessionPanelHeader from './SessionPanelHeader';
import SessionTalkForm from './SessionTalkForm';
import SessionTalkList from './SessionTalkList';

const NONE: TalkItem[] = [];

// The session is the one with the key of `opened`, in the issue and in the file. What was read
// stays on the screen when a later read fails or no longer has it, and when the session ends.
// `Title` and `action` go to the header, for what holds this.
export default function SessionPanelBody({
  project,
  issueId,
  sessions,
  opened,
  Title,
  action,
}: {
  project: ProjectDetail;
  issueId: number;
  sessions: IssueSession[];
  opened: IssueSession;
  Title?: ElementType;
  action?: ReactNode;
}) {
  const t = useTranslations('issue.sessions.talk');
  const viewer = useSession().data?.user ?? null;
  const query = useSessionTalkQuery(issueId);
  const [last, setLast] = useState<{ session: IssueSession; talk: TalkSession | null }>({
    session: opened,
    talk: null,
  });
  const isOpened = (each: { key: string | null }) => each.key === opened.key;
  const onIssue = sessions.filter(isOpened);
  const openInFile = query.data?.sessions.filter(isOpened) ?? [];
  // The newest one of the key comes first.
  const inFile =
    openInFile.length > 0 ? openInFile : (query.data?.ended?.filter(isOpened).slice(0, 1) ?? []);
  // A key that two sessions have names neither, so no conversation is shown for it.
  const session = onIssue.length > 1 ? opened : (onIssue[0] ?? last.session);
  const talk = onIssue.length > 1 || inFile.length > 1 ? null : (inFile[0] ?? last.talk);
  if (session !== last.session || talk !== last.talk) setLast({ session, talk });

  const items = useTypedItems(project, talk?.items ?? NONE);

  const ended = onIssue.length === 0;
  const stale = talk !== null && (query.isError || inFile.length === 0);
  const agent =
    !ended && session.kind === 'main' && viewer && viewerCan(project, 'work_items', 'edit')
      ? talkAgent(project.assignees, viewer.id)
      : null;

  // What stands in the place of the conversation while there is none.
  function nothingToShow() {
    if (talk) return t('empty');
    const missing = query.error instanceof ApiError && query.error.status === 404;
    return query.isError && !missing ? t('loadFailed') : t('missing');
  }

  return (
    <>
      <SessionPanelHeader session={session} ended={ended} Title={Title} action={action} />
      {items.length > 0 ? (
        <SessionTalkList items={items} />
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
