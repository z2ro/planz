import { useRef, useState } from 'react';
import { ExternalLink, Hourglass, SquareTerminal } from 'lucide-react';
import { useTranslations } from 'next-intl';
import ConfirmDialog from '@/components/common/overlay/ConfirmDialog';
import { Button } from '@/components/ui/button';
import { useSetFrontField } from '@/hooks/useSetFrontField';
import { cn } from '@/lib/utils';
import type { FrontSession } from '@/utils/frontSession';

export default function FrontSessionControl({
  issue,
  session,
  className,
}: {
  issue: { id: number; identifier: string; title: string };
  session: FrontSession;
  className?: string;
}) {
  const t = useTranslations('issue.mainSession');
  const tSessions = useTranslations('issue.sessions');
  const { busy, write } = useSetFrontField(issue.id, session);
  const [confirming, setConfirming] = useState(false);
  const place = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const front = `${issue.identifier} ${issue.title}`;
  const controlClass = cn('gap-1 text-xs', className);

  return (
    // Takes the focus after the dialog when the button is gone.
    <div
      ref={place}
      tabIndex={-1}
      className="flex rounded-md outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      {session.state === 'none' && (
        <Button
          ref={button}
          variant="outline"
          size="sm"
          aria-label={t('createFront', { front })}
          aria-haspopup="dialog"
          // `disabled` would drop the focus.
          aria-disabled={busy}
          className={cn(controlClass, 'aria-disabled:opacity-50')}
          onClick={() => !busy && setConfirming(true)}
        >
          <SquareTerminal aria-hidden className="size-3" />
          {t('create')}
        </Button>
      )}
      {session.state === 'opening' && (
        <span className={cn('flex items-center text-muted-foreground', controlClass, 'px-0')}>
          <Hourglass aria-hidden className="size-3" />
          {t('opening')}
        </span>
      )}
      {session.link && (
        <Button asChild variant="outline" size="sm" className={controlClass}>
          <a
            href={session.link}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={`${t('conversationFront', { front })} ${tSessions('opensInNewTab')}`}
          >
            {t('conversation')}
            <ExternalLink aria-hidden className="size-3" />
          </a>
        </Button>
      )}
      {confirming && (
        <ConfirmDialog
          title={t('confirmTitle')}
          confirmLabel={t('create')}
          destructive={false}
          onConfirm={async () => {
            // Somebody else may have asked for the session while the dialog was open.
            if (session.state === 'none') {
              await write(true, t('createdDone', { front: issue.identifier }));
            }
            setConfirming(false);
          }}
          onClose={() => setConfirming(false)}
          onCloseAutoFocus={() => (button.current ?? place.current)?.focus()}
        >
          <p className="text-sm text-muted-foreground">{t('confirmText')}</p>
        </ConfirmDialog>
      )}
    </div>
  );
}
