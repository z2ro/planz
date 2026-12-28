import { useTranslations } from 'next-intl';
import { useRelativeTime } from '@/context/relativeTimeContext';
import { cn } from '@/lib/utils';
import { formatDateTime } from '@/utils/dates';
import type { IssueSession } from '@/utils/issueSessions';
import SessionStateIcon from './SessionStateIcon';

// The state of a session and since when it has been in it.
export default function SessionState({ session }: { session: IssueSession }) {
  const t = useTranslations('issue.sessions');
  const relativeTime = useRelativeTime();
  const { state, since } = session;
  const running = state === 'running';
  return (
    <span className="flex h-5 min-w-0 items-center gap-1.5 text-muted-foreground">
      <SessionStateIcon state={state} />
      <span className={cn('shrink-0', running && 'font-semibold text-foreground')}>
        {t(`states.${state}`)}
      </span>
      <span aria-hidden>·</span>
      <time dateTime={since} title={formatDateTime(since)} className="truncate">
        {relativeTime(since)}
      </time>
    </span>
  );
}
