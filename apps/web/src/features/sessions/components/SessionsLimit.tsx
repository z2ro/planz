import { useFormatter, useTranslations } from 'next-intl';
import { cn } from '@/lib/utils';
import { formatTime } from '@/utils/dates';
import type { LimitWindow } from '@/utils/sessionTalk';

const HOUR_MS = 3_600_000;
const LENGTH_MS = { session: 5 * HOUR_MS, week: 7 * 24 * HOUR_MS };

function colors(percent: number) {
  if (percent >= 100) return { bar: 'bg-destructive', text: 'text-destructive-text' };
  if (percent >= 80) return { bar: 'bg-warning', text: 'text-warning' };
  return { bar: 'bg-foreground/70', text: '' };
}

// One window of the subscription. The mark on the bar is how much of its time has passed.
export default function SessionsLimit({
  kind,
  limit: { percent, resetsAt },
  now,
}: {
  kind: 'session' | 'week';
  limit: LimitWindow;
  now: number;
}) {
  const t = useTranslations('issue.sessions.page.limits');
  const format = useFormatter();
  const label = t(kind);
  const left = Date.parse(resetsAt) - now;
  if (left <= 0) {
    return (
      <p className="flex flex-wrap justify-between gap-x-2">
        <span className="font-medium">{label}</span>
        <span className="text-muted-foreground">{t('restarted')}</span>
      </p>
    );
  }

  const passed = Math.max(0, Math.round((1 - left / LENGTH_MS[kind]) * 100));
  const asPercent = (value: number) => format.number(value / 100, { style: 'percent' });
  const used = asPercent(percent);
  const resets =
    kind === 'week'
      ? t('resetsOn', { time: formatTime(resetsAt, { weekday: true }) })
      : t('resetsAt', { time: formatTime(resetsAt) });
  const color = colors(percent);
  return (
    <div>
      {/* The meter says all of this in one sentence. */}
      <div aria-hidden className="flex flex-wrap gap-x-2">
        <span className="font-medium">{label}</span>
        <span className="text-muted-foreground">{resets}</span>
        <span className={cn('ms-auto font-medium tabular-nums', color.text)}>{used}</span>
      </div>
      <div
        role="meter"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={percent}
        aria-valuetext={t('sentence', { used, passed: asPercent(passed), resets })}
        className="relative mt-1.5"
      >
        <div className="h-1.5 overflow-hidden rounded-full bg-muted">
          <div className={cn('h-full rounded-full', color.bar)} style={{ width: `${percent}%` }} />
        </div>
        <div
          className="absolute -top-[3px] h-3 w-0.5 rounded-full bg-foreground"
          style={{ insetInlineStart: `${passed}%` }}
        />
      </div>
    </div>
  );
}
