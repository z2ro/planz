import type { ElementType, ReactNode } from 'react';
import { CircleStop, ExternalLink } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';
import type { IssueSession } from '@/utils/issueSessions';
import SessionState from './SessionState';
import SessionTitle from './SessionTitle';

export default function SessionPanelHeader({
  session,
  ended,
  Title = 'h2',
  action,
}: {
  session: IssueSession;
  ended: boolean;
  Title?: ElementType;
  action?: ReactNode;
}) {
  const t = useTranslations('issue.sessions');
  return (
    <div className="flex shrink-0 items-start gap-2 border-b border-divider py-3 ps-4 pe-3">
      <Title className="min-w-0 flex-1 text-sm leading-normal">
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
      </Title>
      {session.link && (
        <Button asChild variant="ghost" size="sm" className="h-7 px-2 text-xs">
          <a href={session.link} target="_blank" rel="noopener noreferrer">
            {t('talk.openSite')}
            <span className="sr-only"> {t('opensInNewTab')}</span>
            <ExternalLink aria-hidden className="size-3" />
          </a>
        </Button>
      )}
      {action}
    </div>
  );
}
