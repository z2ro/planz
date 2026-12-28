import { AlarmClockOff, CircleCheck, CircleStop, CircleX } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { EndedSession } from '@/utils/sessionTalk';

const RESULT_ICON = {
  done: { icon: CircleCheck, color: 'text-(--map-proof)' },
  failed: { icon: CircleX, color: 'text-destructive-text' },
  timeout: { icon: AlarmClockOff, color: 'text-warning' },
  stopped: { icon: CircleStop, color: 'text-muted-foreground' },
};

export default function SessionsResultIcon({
  ended: { result, verdict },
}: {
  ended: Pick<EndedSession, 'result' | 'verdict'>;
}) {
  const refused = result === 'done' && verdict === 'REJECTED';
  const { icon: Icon, color } = RESULT_ICON[refused ? 'failed' : result];
  return <Icon aria-hidden className={cn('size-3.5 shrink-0', color)} />;
}
