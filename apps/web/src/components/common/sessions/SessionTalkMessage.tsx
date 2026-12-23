import { useTranslations } from 'next-intl';
import Markdown from '@/components/common/Markdown';
import { cn } from '@/lib/utils';
import type { TalkMessage } from '@/utils/sessionTalk';
import SessionTalkTime from './SessionTalkTime';

export default function SessionTalkMessage({ message }: { message: TalkMessage }) {
  const t = useTranslations('issue.sessions.talk');
  return (
    <div
      className={cn('text-sm break-words', message.type === 'user' && 'rounded-md bg-muted p-3')}
    >
      <div className="mb-1 flex items-center justify-between gap-2 text-xs">
        <span className="font-semibold">{t(`from.${message.type}`)}</span>
        <SessionTalkTime at={message.at} />
      </div>
      <Markdown agentBlocks={false} untrusted>
        {message.text}
      </Markdown>
      {message.cut && <p className="mt-1 text-xs text-warning">{t('cut')}</p>}
    </div>
  );
}
