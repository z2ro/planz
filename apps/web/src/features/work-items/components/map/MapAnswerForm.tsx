import { useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { enterToSend } from '@/utils/enterToSend';
import type { QuestionApproval } from '../../utils/issueQuestion';

export default function MapAnswerForm({
  canReply,
  approval,
  focusReply,
  pending,
  questionKey,
  onAnswer,
  onOpenIssue,
}: {
  canReply: boolean;
  approval: QuestionApproval | null;
  focusReply: boolean;
  pending: boolean;
  questionKey: string | null;
  onAnswer: (body: string) => void;
  onOpenIssue: () => void;
}) {
  const t = useTranslations('workItems.map.answer');
  const [reply, setReply] = useState('');
  const text = reply.trim();
  // The question that stood at the last edit or answer.
  const answersTo = useRef(questionKey);

  function answer(body: string) {
    answersTo.current = questionKey;
    onAnswer(body);
  }

  return (
    <>
      {/* Text typed before the question stopped taking replies stays, so it can be copied. */}
      {(canReply || reply) && (
        <Textarea
          dir="auto"
          autoFocus={focusReply}
          value={reply}
          onChange={(e) => {
            answersTo.current = questionKey;
            setReply(e.target.value);
          }}
          onKeyDown={enterToSend(() => {
            // A second Enter must not send the text to a question the person has not read.
            if (answersTo.current !== questionKey) return;
            if (canReply && text) answer(text);
          })}
          readOnly={pending}
          aria-label={t('reply')}
          placeholder={t('replyPlaceholder')}
          className="shrink-0"
        />
      )}
      {approval && (
        <p className="rounded-md bg-muted px-3 py-2 text-sm break-words">
          {t('approvingMeans')} <bdi className="font-semibold">{approval.meaning}</bdi>
        </p>
      )}
      <div className="flex flex-wrap justify-end gap-2">
        <Button variant="ghost" className="me-auto" disabled={pending} onClick={onOpenIssue}>
          {t('openIssue')}
        </Button>
        {canReply && (
          <Button variant="outline" disabled={!text || pending} onClick={() => answer(text)}>
            {t('reply')}
          </Button>
        )}
        {approval && (
          <Button disabled={text !== '' || pending} onClick={() => answer(approval.word)}>
            {t('approve')}
          </Button>
        )}
      </div>
    </>
  );
}
