import { useTranslations } from 'next-intl';
import type { Assignee } from '@/lib/api/endpoints/projects';
import CommentItem from '@/features/issue/components/detail/CommentItem';
import type { IssueQuestion } from '../../utils/issueQuestion';

export default function MapAnswerQuestion({
  question,
  ending,
  answer,
  fieldQuestion,
  assignees,
}: IssueQuestion & { fieldQuestion: string | null; assignees: Assignee[] }) {
  const t = useTranslations('workItems.map.answer');
  const imageOf = (userId: string | null) =>
    assignees.find((a) => a.userId === userId)?.image ?? null;

  if (!question && fieldQuestion)
    return (
      <p dir="auto" className="text-sm break-words whitespace-pre-wrap">
        {fieldQuestion}
      </p>
    );
  if (!question) return <p className="text-sm text-muted-foreground">{t('noQuestion')}</p>;

  return (
    <>
      <CommentItem item={question} image={imageOf(question.actorUserId)} />
      {question.editedAt && <p className="text-sm text-warning">{t('edited')}</p>}
      {ending === 'conversation' && <p className="text-sm text-warning">{t('inConversation')}</p>}
      {answer && (
        <>
          {ending !== 'conversation' && (
            <p className="text-sm text-muted-foreground">{t('answered')}</p>
          )}
          <CommentItem item={answer} image={imageOf(answer.actorUserId)} />
        </>
      )}
    </>
  );
}
