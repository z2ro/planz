import { useState } from 'react';
import { useTranslations } from 'next-intl';
import type { FeedItem } from '@/lib/api/endpoints/activity';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';

export default function MapAnswerForm({
  question,
  focusReply,
  pending,
  onAnswer,
  onOpenIssue,
}: {
  question: FeedItem | null;
  focusReply: boolean;
  pending: boolean;
  onAnswer: (body: string) => void;
  onOpenIssue: () => void;
}) {
  const t = useTranslations('workItems.map.answer');
  const [reply, setReply] = useState('');
  const text = reply.trim();

  return (
    <>
      {/* Text typed for a question that is gone stays, so it can be copied. */}
      {(question || reply) && (
        <Textarea
          dir="auto"
          autoFocus={focusReply}
          value={reply}
          onChange={(e) => setReply(e.target.value)}
          readOnly={pending}
          aria-label={t('reply')}
          placeholder={t('replyPlaceholder')}
          className="shrink-0"
        />
      )}
      <div className="flex flex-wrap justify-end gap-2">
        <Button variant="ghost" className="me-auto" disabled={pending} onClick={onOpenIssue}>
          {t('openIssue')}
        </Button>
        {question && (
          <Button variant="outline" disabled={!text || pending} onClick={() => onAnswer(text)}>
            {t('reply')}
          </Button>
        )}
        {question && !question.editedAt && (
          <Button disabled={text !== '' || pending} onClick={() => onAnswer(t('approved'))}>
            {t('approve')}
          </Button>
        )}
      </div>
    </>
  );
}
