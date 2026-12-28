import { useEffect, useId, useRef, useState } from 'react';
import { BellRing, ChevronRight } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { cn } from '@/lib/utils';
import { useSessionTalkQuery } from '@/services/sessionTalk.service';
import { runtimeEnv } from '@/utils/runtimeEnv';
import { endedRows, type SessionFront } from '../utils/sessionFronts';
import SessionsRow from './SessionsRow';

// A front with its sessions. Its file, which has the ended ones, is read while the front is
// unfolded and on the screen.
export default function SessionsFront({
  front,
  expanded,
  onToggle,
  openKey,
  onOpen,
}: {
  front: SessionFront;
  expanded: boolean;
  onToggle: () => void;
  openKey: string | null;
  onOpen: (key: string) => void;
}) {
  const t = useTranslations('workItems.map.kinds');
  const listId = useId();
  const section = useRef<HTMLElement>(null);
  const [inView, setInView] = useState(false);
  useEffect(() => {
    const observer = new IntersectionObserver((entries) =>
      setInView(entries.at(-1)!.isIntersecting),
    );
    observer.observe(section.current!);
    return () => observer.disconnect();
  }, []);

  const { issue, waiting } = front;
  const reads = runtimeEnv().sessionTalk === true && expanded && inView;
  const talk = useSessionTalkQuery(issue.id, reads);
  const rows = expanded ? [...front.rows, ...endedRows(front, talk.data?.ended)] : [];

  return (
    <section ref={section}>
      <h2>
        <button
          type="button"
          aria-expanded={expanded}
          aria-controls={expanded ? listId : undefined}
          onClick={onToggle}
          className="flex min-h-8 w-full items-center gap-1.5 rounded-md px-2 text-start text-sm font-semibold outline-none hover:bg-accent/50 focus-visible:ring-2 focus-visible:ring-ring"
        >
          <ChevronRight
            aria-hidden
            className={cn(
              'size-3.5 shrink-0 text-subtle-foreground',
              expanded ? 'rotate-90' : 'rtl:rotate-180',
            )}
          />
          <span dir="ltr" className="shrink-0 font-mono text-xs font-normal text-subtle-foreground">
            {issue.identifier}
          </span>
          <span dir="auto" title={issue.title} className="min-w-0 flex-1 truncate">
            {issue.title}
          </span>
          {waiting && (
            <span title={t('waitingOnYou')} className="shrink-0">
              <BellRing aria-hidden className="size-3.5 text-warning" />
              <span className="sr-only">{t('waitingOnYou')}</span>
            </span>
          )}
        </button>
      </h2>
      {expanded && (
        <ul id={listId} className="flex flex-col gap-px">
          {rows.map((row, index) => (
            <li key={row.session.key ?? index}>
              <SessionsRow
                row={row}
                current={row.session.key !== null && row.session.key === openKey}
                onOpen={onOpen}
              />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
