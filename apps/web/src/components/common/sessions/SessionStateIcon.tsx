import { CirclePause, CirclePlay, Clock } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { IssueSession } from '@/utils/issueSessions';

const STATE_ICON = { running: CirclePlay, queued: Clock, idle: CirclePause };

export default function SessionStateIcon({ state }: { state: IssueSession['state'] }) {
  const Icon = STATE_ICON[state];
  return (
    <Icon
      aria-hidden
      className={cn('size-3.5 shrink-0', state === 'running' && 'text-(--map-session)')}
    />
  );
}
