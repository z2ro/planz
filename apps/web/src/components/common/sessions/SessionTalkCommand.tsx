import { useId } from 'react';
import { ChevronRight, CircleX } from 'lucide-react';
import { useTranslations } from 'next-intl';
import AgentChatToolBlock from '@/components/common/agent-chat/AgentChatToolBlock';
import { cn } from '@/lib/utils';
import type { TalkCommand } from '@/utils/sessionTalk';
import SessionTalkTime from './SessionTalkTime';

// One line that opens to show what the command was given and what it answered.
export default function SessionTalkCommand({
  command,
  open,
  onToggle,
}: {
  command: TalkCommand;
  open: boolean;
  onToggle: () => void;
}) {
  const t = useTranslations('issue.sessions.talk');
  const detailId = useId();
  const { name, input, output, failed, cut } = command;
  const line = input.trim().split('\n', 1)[0];
  return (
    <div className="min-w-0">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={open ? detailId : undefined}
        onClick={onToggle}
        className="flex min-h-7 w-full items-center gap-1.5 rounded-md text-start text-xs text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
      >
        <ChevronRight
          aria-hidden
          className={cn('size-3.5 shrink-0', open ? 'rotate-90' : 'rtl:rotate-180')}
        />
        <span dir="ltr" className="min-w-0 flex-1 truncate text-start font-mono">
          {line ? `${name}: ${line}` : name}
        </span>
        {failed && (
          <span className="flex shrink-0 items-center gap-1 font-semibold text-destructive-text">
            <CircleX aria-hidden className="size-3.5" />
            {t('failed')}
          </span>
        )}
        <SessionTalkTime at={command.at} />
      </button>
      {open && (
        <div id={detailId} className="mt-1 flex flex-col gap-2 ps-5">
          {input && <AgentChatToolBlock label={t('input')} text={input} />}
          {output ? (
            <AgentChatToolBlock label={t('output')} text={output} />
          ) : (
            <p className="text-xs text-muted-foreground">{t('noOutput')}</p>
          )}
          {cut && <p className="text-xs text-warning">{t('cut')}</p>}
        </div>
      )}
    </div>
  );
}
