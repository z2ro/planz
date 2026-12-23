import { formatDateTime } from '@/utils/dates';

export default function SessionTalkTime({ at }: { at: string }) {
  return (
    <time dateTime={at} className="shrink-0 text-xs text-subtle-foreground tabular-nums">
      {formatDateTime(at)}
    </time>
  );
}
