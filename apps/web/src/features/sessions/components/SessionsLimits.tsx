import { useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import { formatDateTime } from '@/utils/dates';
import { useNewestLimits } from '../hooks/useNewestLimits';
import SessionsLimit from './SessionsLimit';

const TICK_MS = 1_000;
const OLD_MS = 15 * 60_000;

// How much of the subscription is used. Nothing until a file tells it.
export default function SessionsLimits() {
  const t = useTranslations('issue.sessions.page.limits');
  const limits = useNewestLimits();
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), TICK_MS);
    return () => clearInterval(timer);
  }, []);

  if (!limits) return null;
  const { at, session, week } = limits;
  return (
    <div className="flex shrink-0 flex-col gap-2.5 px-5 pb-3 text-xs">
      {session && <SessionsLimit kind="session" limit={session} now={now} />}
      {week && <SessionsLimit kind="week" limit={week} now={now} />}
      {now - Date.parse(at) > OLD_MS && (
        <p className="text-subtle-foreground">{t('old', { time: formatDateTime(at) })}</p>
      )}
    </div>
  );
}
