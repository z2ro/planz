import { CircleStop, ExternalLink, X } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';
import { DialogClose, DialogTitle } from '@/components/ui/dialog';
import type { IssueSession } from '@/utils/issueSessions';
import SessionState from './SessionState';
import SessionTitle from './SessionTitle';

export default function SessionPanelHeader({
  session,
  ended,
}: {
  session: IssueSession;
  ended: boolean;
}) {
  const t = useTranslations('issue.sessions');
  const tCommon = useTranslations('common');
  return (
    <div className="flex shrink-0 items-start gap-2 border-b border-divider py-3 ps-4 pe-3">
      <DialogTitle className="min-w-0 flex-1 text-sm leading-normal">
        <SessionTitle session={session} />
        <span className="flex flex-wrap items-center gap-x-3 text-xs font-normal text-muted-foreground">
          {ended ? (
            <span className="flex h-5 items-center gap-1.5">
              <CircleStop aria-hidden className="size-3.5 shrink-0" />
              {t('talk.endedState')}
            </span>
          ) : (
            <SessionState session={session} />
          )}
          <span dir="ltr" title={session.machine} className="min-w-0 truncate">
            {session.machine}
          </span>
        </span>
      </DialogTitle>
      {session.link && (
        <Button asChild variant="ghost" size="sm" className="h-7 px-2 text-xs">
          <a href={session.link} target="_blank" rel="noopener noreferrer">
            {t('talk.openSite')}
            <span className="sr-only"> {t('opensInNewTab')}</span>
            <ExternalLink aria-hidden className="size-3" />
          </a>
        </Button>
      )}
      <DialogClose asChild>
        <Button
          variant="ghost"
          size="icon"
          className="size-7 text-muted-foreground hover:text-foreground"
          aria-label={tCommon('close')}
          title={tCommon('close')}
        >
          <X />
        </Button>
      </DialogClose>
    </div>
  );
}
