import { useId, useState } from 'react';
import { ChevronRight } from 'lucide-react';
import { useFormatter, useTranslations } from 'next-intl';
import FrontMergeRequestRow from '@/components/common/front-merge-requests/FrontMergeRequestRow';
import { cn } from '@/lib/utils';
import { formatDateTime } from '@/utils/dates';
import { frontMergeRequests } from '@/utils/frontMergeRequests';
import type { SessionTokens } from '@/utils/sessionTalk';
import type { FrontRow, SessionFront } from '../utils/sessionFronts';
import SessionsFact from './SessionsFact';
import SessionsIssueLink from './SessionsIssueLink';

const HEADING = 'mb-2.5 text-xs font-medium text-subtle-foreground';
const FACTS = 'grid grid-cols-[minmax(0,104px)_minmax(0,1fr)] gap-x-2 gap-y-1 text-sm leading-6';

// The open session, the tokens of its front and what happened to the merge requests of the front.
export default function SessionsDetails({
  front,
  row,
  tokens,
}: {
  front: SessionFront;
  row: FrontRow | null;
  tokens: SessionTokens | null;
}) {
  const t = useTranslations('issue.sessions.page');
  const tFront = useTranslations('workItems.map.kinds');
  const tRequests = useTranslations('issue.mergeRequests');
  const format = useFormatter();
  const contentId = useId();
  const [open, setOpen] = useState(false);
  const { project, issue } = front;
  const { ref } = project.project;
  const mergeRequests = frontMergeRequests(
    issue,
    issue.fieldValues,
    project.customFields,
    project.columns,
  );

  return (
    <aside
      aria-label={t('details')}
      className="flex max-h-1/2 shrink-0 flex-col border-t border-divider bg-rail xl:max-h-none xl:w-84 xl:border-t-0"
    >
      <button
        type="button"
        aria-expanded={open}
        aria-controls={contentId}
        onClick={() => setOpen((shown) => !shown)}
        className="flex min-h-10 shrink-0 items-center gap-1.5 px-4 text-start text-sm font-medium outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset xl:hidden"
      >
        <ChevronRight
          aria-hidden
          className={cn('size-3.5 shrink-0', open ? 'rotate-90' : 'rtl:rotate-180')}
        />
        {t('details')}
      </button>
      <div
        id={contentId}
        className={cn(
          'min-h-0 flex-1 divide-y divide-divider overflow-y-auto px-5 xl:pt-1',
          !open && 'max-xl:hidden',
        )}
      >
        <section className="py-4">
          <h2 className={cn(HEADING, 'max-xl:hidden')}>{t('details')}</h2>
          <dl className={FACTS}>
            {row && (
              <SessionsFact label={t('card')}>
                {row.issue ? <SessionsIssueLink issue={row.issue} projectRef={ref} /> : row.card}
              </SessionsFact>
            )}
            <SessionsFact label={tFront('front')}>
              <SessionsIssueLink issue={issue} projectRef={ref} />
            </SessionsFact>
            {row && (
              <>
                <SessionsFact label={t('machine')}>{row.session.machine}</SessionsFact>
                <SessionsFact label={t('repository')}>{row.session.repository}</SessionsFact>
                <SessionsFact label={t('branch')}>{row.session.branch}</SessionsFact>
                <SessionsFact label={t('since')}>{formatDateTime(row.session.since)}</SessionsFact>
              </>
            )}
            {row?.ended && (
              <>
                <SessionsFact label={t('until')}>{formatDateTime(row.ended.until)}</SessionsFact>
                <SessionsFact label={t('result')}>{t(`results.${row.ended.result}`)}</SessionsFact>
                <SessionsFact label={t('verdict')}>
                  {row.ended.verdict && t(`verdicts.${row.ended.verdict}`)}
                </SessionsFact>
              </>
            )}
          </dl>
        </section>
        {tokens && (
          <section className="py-4">
            <h2 className={HEADING}>{t('tokens.title')}</h2>
            <dl className={cn(FACTS, 'tabular-nums')}>
              {(['input', 'cache', 'output'] as const).map((kind) => (
                <SessionsFact key={kind} label={t(`tokens.${kind}`)}>
                  {format.number(tokens[kind])}
                </SessionsFact>
              ))}
            </dl>
          </section>
        )}
        {mergeRequests.length > 0 && (
          <section className="py-4">
            <h2 className={HEADING}>{tRequests('title')}</h2>
            <ul className="flex flex-col gap-3">
              {mergeRequests.map((mergeRequest, index) => (
                <li key={index}>
                  <FrontMergeRequestRow mergeRequest={mergeRequest} />
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
    </aside>
  );
}
