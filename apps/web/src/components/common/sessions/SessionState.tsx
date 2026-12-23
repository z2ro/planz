import { CirclePause, CirclePlay, Clock } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useRelativeTime } from '@/context/relativeTimeContext';
import { cn } from '@/lib/utils';
import { formatDateTime } from '@/utils/dates';
import type { IssueSession } from '@/utils/issueSessions';

const STATE_ICON = { running: CirclePlay, queued: Clock, idle: CirclePause };

// The state of a session and since when it has been in it.
export default function SessionState({ session }: { session: IssueSession }) {
  const t = useTranslations('issue.sessions');
  const relativeTime = useRelativeTime();
  const { state, since } = session;
  const Icon = STATE_ICON[state];
  const running = state === 'running';
  return (
    <span className="flex h-5 min-w-0 items-center gap-1.5 text-muted-foreground">
      <Icon aria-hidden className={cn('size-3.5 shrink-0', running && 'text-(--map-session)')} />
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
