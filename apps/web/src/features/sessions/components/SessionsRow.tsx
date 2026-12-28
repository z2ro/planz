import { useTranslations } from 'next-intl';
import SessionStateIcon from '@/components/common/sessions/SessionStateIcon';
import { useRelativeTime } from '@/context/relativeTimeContext';
import { cn } from '@/lib/utils';
import { formatDateTime } from '@/utils/dates';
import type { FrontRow } from '../utils/sessionFronts';
import SessionsResultIcon from './SessionsResultIcon';

const ROW_CLASS = 'block w-full rounded-md py-1.5 ps-7 pe-2 text-start';

// One session: the title of its card, its state and since when. A session without a key has no
// name in the address, so it does not open here.
export default function SessionsRow({
  row: { session, issue, card, ended },
  current,
  onOpen,
}: {
  row: FrontRow;
  current: boolean;
  onOpen: (key: string) => void;
}) {
  const t = useTranslations('issue.sessions');
  const relativeTime = useRelativeTime();
  const { key } = session;
  const title = issue?.title ?? card;
  const at = ended?.until ?? session.since;
  const facts = [
    t(`kinds.${session.kind}`),
    ended && t(`page.results.${ended.result}`),
    ended?.verdict && t(`page.verdicts.${ended.verdict}`),
  ].filter(Boolean);
  const content = (
    <>
      <span className="flex items-center gap-1.5 text-sm">
        {ended ? (
          <SessionsResultIcon result={ended.result} />
        ) : (
          <SessionStateIcon state={session.state} />
        )}
        {!ended && <span className="sr-only">{t(`states.${session.state}`)}</span>}
        <span dir="auto" title={title} className="min-w-0 flex-1 truncate">
          {title}
        </span>
        <time
          dateTime={at}
          title={formatDateTime(at)}
          className="shrink-0 text-xs text-subtle-foreground"
        >
          {relativeTime(at)}
        </time>
      </span>
      <span className="block truncate ps-5 text-xs text-muted-foreground">{facts.join(' · ')}</span>
    </>
  );
  if (key === null) return <div className={ROW_CLASS}>{content}</div>;
  return (
    <button
      type="button"
      aria-current={current || undefined}
      onClick={() => onOpen(key)}
      className={cn(
        ROW_CLASS,
        'outline-none hover:bg-accent/50 focus-visible:ring-2 focus-visible:ring-ring',
        current && 'bg-accent',
      )}
    >
      {content}
    </button>
  );
}
