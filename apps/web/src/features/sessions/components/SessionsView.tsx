import { ArrowLeft } from 'lucide-react';
import { useTranslations } from 'next-intl';
import WaitingRefresh from '@/components/common/live-refresh/WaitingRefresh';
import { EmptyState } from '@/components/common/page/EmptyState';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { useOpenSession } from '../hooks/useOpenSession';
import type { SessionFront } from '../utils/sessionFronts';
import SessionsConversation from './SessionsConversation';
import SessionsDetails from './SessionsDetails';
import SessionsList from './SessionsList';

// The list, the conversation and the details side by side. Below `xl` the details fold under the
// conversation, and on a narrow screen the list and the conversation are one at a time.
export default function SessionsView({ fronts }: { fronts: SessionFront[] }) {
  const t = useTranslations('issue.sessions');
  const { front, row, shown, named, pending, tokens, open, close } = useOpenSession(fronts);
  const empty = (
    <EmptyState title={t('page.empty.title')} description={t('page.empty.description')} />
  );
  if (fronts.length === 0 && !(shown && front)) return empty;

  return (
    <div className="flex h-full min-h-0">
      {fronts.flatMap(({ watched, project }) =>
        watched.map((id) => (
          <WaitingRefresh key={id} issueId={id} projectRef={project.project.ref} />
        )),
      )}
      <div
        className={cn(
          'flex w-full min-w-0 flex-col md:max-w-sm md:border-e',
          named && 'max-md:hidden',
        )}
      >
        {fronts.length > 0 ? (
          <SessionsList
            fronts={fronts}
            openFront={front?.issue.id ?? null}
            openKey={row?.session.key ?? null}
            named={named}
            onOpen={open}
          />
        ) : (
          empty
        )}
      </div>
      {shown && (
        <div className="flex min-w-0 flex-1 flex-col xl:flex-row">
          <section
            aria-label={t('talk.conversation')}
            className="flex min-h-0 min-w-0 flex-1 flex-col"
          >
            <div className="shrink-0 border-b border-divider p-1 md:hidden">
              <Button variant="ghost" size="sm" onClick={close}>
                <ArrowLeft aria-hidden className="size-4 rtl:rotate-180" />
                {t('title')}
              </Button>
            </div>
            <SessionsConversation front={front} row={row} pending={pending} />
          </section>
          {front && <SessionsDetails front={front} row={row} tokens={tokens} />}
        </div>
      )}
    </div>
  );
}
