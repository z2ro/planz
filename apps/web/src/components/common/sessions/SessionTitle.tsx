import { ExternalLink, SquareTerminal } from 'lucide-react';
import { useTranslations } from 'next-intl';
import type { IssueSession } from '@/utils/issueSessions';

export default function SessionTitle({ session }: { session: IssueSession }) {
  const t = useTranslations('issue.sessions');
  return (
    <span className="flex h-5 w-full shrink-0 items-center gap-1.5 text-foreground">
      <SquareTerminal aria-hidden className="size-3.5 shrink-0 text-(--map-session)" />
      <span className="truncate">{t(`kinds.${session.kind}`)}</span>
      {session.link && (
        <>
          <span className="sr-only"> {t('opensInNewWindow')}</span>
          <ExternalLink aria-hidden className="size-3 shrink-0 text-subtle-foreground" />
        </>
      )}
    </span>
  );
}
