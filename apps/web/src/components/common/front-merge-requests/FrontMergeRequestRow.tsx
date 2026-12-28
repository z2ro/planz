import { ExternalLink, GitPullRequest } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useRelativeTime } from '@/context/relativeTimeContext';
import { formatDateTime } from '@/utils/dates';
import type { FrontMergeRequest } from '@/utils/frontMergeRequests';

export default function FrontMergeRequestRow({
  mergeRequest: { name, event, at, link },
}: {
  mergeRequest: FrontMergeRequest;
}) {
  const t = useTranslations('issue.sessions');
  const relativeTime = useRelativeTime();
  return (
    <div className="flex gap-1.5 text-sm">
      <GitPullRequest aria-hidden className="mt-1 size-3.5 shrink-0 text-subtle-foreground" />
      <div className="min-w-0">
        {link ? (
          <a
            href={link}
            target="_blank"
            rel="noopener noreferrer"
            className="rounded-sm break-words outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring"
          >
            <bdi>{name}</bdi>
            <span className="sr-only"> {t('opensInNewTab')}</span>
            <ExternalLink
              aria-hidden
              className="ms-1 inline size-3 align-baseline text-subtle-foreground"
            />
          </a>
        ) : (
          <bdi className="break-words">{name}</bdi>
        )}
        <div className="text-xs break-words text-muted-foreground">
          {event && (
            <>
              <bdi>{event}</bdi>
              <span aria-hidden> · </span>
            </>
          )}
          <time dateTime={at} title={formatDateTime(at)}>
            {relativeTime(at)}
          </time>
        </div>
      </div>
    </div>
  );
}
