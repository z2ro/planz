import { useTranslations } from 'next-intl';
import SessionPanelBody from '@/components/common/sessions/SessionPanelBody';
import SessionPanelHeader from '@/components/common/sessions/SessionPanelHeader';
import ListSkeleton from '@/components/common/skeleton/ListSkeleton';
import { runtimeEnv } from '@/utils/runtimeEnv';
import type { FrontRow, SessionFront } from '../utils/sessionFronts';

export default function SessionsConversation({
  front,
  row,
  pending,
}: {
  front: SessionFront | null;
  row: FrontRow | null;
  pending: boolean;
}) {
  const t = useTranslations('issue.sessions.page');
  if (pending) return <ListSkeleton rows={4} className="p-4" rowClassName="h-8" />;
  const talkOn = runtimeEnv().sessionTalk === true;
  const isOpen = front?.rows.some((each) => each.session.key === row?.session.key);
  if (front && row && talkOn) {
    return (
      <SessionPanelBody
        key={`${front.issue.id}|${row.session.key}`}
        project={front.project}
        issueId={row.fileId}
        sessions={front.rows
          .filter((each) => each.fileId === row.fileId)
          .map((each) => each.session)}
        opened={row.session}
      />
    );
  }
  return (
    <>
      {row && <SessionPanelHeader session={row.session} ended={!isOpen} />}
      <p className="p-4 text-sm text-muted-foreground">{talkOn ? t('gone') : t('off')}</p>
    </>
  );
}
