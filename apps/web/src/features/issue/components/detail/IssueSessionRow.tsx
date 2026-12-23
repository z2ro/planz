import SessionState from '@/components/common/sessions/SessionState';
import SessionTitle from '@/components/common/sessions/SessionTitle';
import { cn } from '@/lib/utils';
import type { IssueSession } from '@/utils/issueSessions';

const ROW_CLASS = 'relative block rounded-md px-2 py-2';
const CONTROL_CLASS = cn(
  ROW_CLASS,
  'outline-none hover:bg-accent/50 focus-visible:ring-2 focus-visible:ring-ring',
);

// With `onOpen` the row opens the conversation here, and its link is in that panel.
export default function IssueSessionRow({
  session,
  onOpen,
}: {
  session: IssueSession;
  onOpen?: () => void;
}) {
  const place = [session.machine, session.repository, session.branch].filter(Boolean).join(' · ');
  const content = (
    <>
      <span className="block text-sm">
        <SessionTitle session={session} newTab={!onOpen && session.link !== null} />
      </span>
      <span className="mt-0.5 flex flex-wrap items-center gap-x-3 text-xs text-muted-foreground">
        <SessionState session={session} />
        <span dir="ltr" title={place} className="min-w-0 truncate">
          {place}
        </span>
      </span>
    </>
  );
  if (onOpen) {
    return (
      <button
        type="button"
        aria-haspopup="dialog"
        onClick={onOpen}
        className={cn(CONTROL_CLASS, 'w-full text-start')}
      >
        {content}
      </button>
    );
  }
  if (!session.link) return <div className={ROW_CLASS}>{content}</div>;
  return (
    <a href={session.link} target="_blank" rel="noopener noreferrer" className={CONTROL_CLASS}>
      {content}
    </a>
  );
}
