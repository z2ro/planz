import { useRef, useState } from 'react';
import { Pause, Play } from 'lucide-react';
import { useTranslations } from 'next-intl';
import ConfirmDialog from '@/components/common/overlay/ConfirmDialog';
import { Button } from '@/components/ui/button';
import { useSetFrontField } from '@/hooks/useSetFrontField';
import { cn } from '@/lib/utils';
import type { FrontPause } from '@/utils/frontPause';

export default function FrontPauseButton({
  issue,
  pause,
  className,
}: {
  issue: { id: number; identifier: string; title: string };
  pause: FrontPause;
  className?: string;
}) {
  const t = useTranslations('issue.pause');
  const { busy, write } = useSetFrontField(issue.id, pause);
  const [confirming, setConfirming] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const front = `${issue.identifier} ${issue.title}`;
  const Icon = pause.paused ? Play : Pause;

  const setPaused = (paused: boolean) =>
    write(paused, t(paused ? 'pausedDone' : 'resumedDone', { front: issue.identifier }));

  function onClick() {
    if (busy) return;
    if (!pause.paused) setConfirming(true);
    // A failure is toasted by the MutationCache.
    else setPaused(false).catch(() => {});
  }

  return (
    <>
      <Button
        ref={button}
        variant="outline"
        size="sm"
        aria-label={pause.paused ? t('resumeFront', { front }) : t('pauseFront', { front })}
        aria-haspopup={pause.paused ? undefined : 'dialog'}
        // `disabled` would drop the focus.
        aria-disabled={busy}
        className={cn('gap-1 text-xs aria-disabled:opacity-50', className)}
        onClick={onClick}
      >
        <Icon aria-hidden className="size-3" />
        {pause.paused ? t('resume') : t('pause')}
      </Button>
      {confirming && (
        <ConfirmDialog
          title={t('confirmTitle', { front: issue.identifier })}
          confirmLabel={t('pause')}
          destructive={false}
          onConfirm={async () => {
            await setPaused(true);
            setConfirming(false);
          }}
          onClose={() => setConfirming(false)}
          onCloseAutoFocus={() => button.current?.focus()}
        >
          <p className="text-sm text-muted-foreground">{t('confirmText')}</p>
        </ConfirmDialog>
      )}
    </>
  );
}
