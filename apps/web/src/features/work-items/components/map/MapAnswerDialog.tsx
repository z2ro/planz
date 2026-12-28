import { useRef } from 'react';
import { useTranslations } from 'next-intl';
import { toast } from 'sonner';
import type { BoardIssue } from '@/lib/api/endpoints/issues';
import type { Assignee } from '@/lib/api/endpoints/projects';
import Modal from '@/components/common/overlay/Modal';
import ListSkeleton from '@/components/common/skeleton/ListSkeleton';
import { useIssueQuestion } from '../../services/issueQuestion.service';
import type { QuestionViewer } from '../../utils/issueQuestion';
import MapAnswerForm from './MapAnswerForm';
import MapAnswerQuestion from './MapAnswerQuestion';

export default function MapAnswerDialog({
  issue,
  assignees,
  viewer,
  focusReply,
  onOpenIssue,
  onClose,
}: {
  issue: BoardIssue;
  assignees: Assignee[];
  viewer: QuestionViewer;
  focusReply: boolean;
  onOpenIssue: (issueId: number) => void;
  onClose: () => void;
}) {
  const t = useTranslations('workItems.map.answer');
  const tIssue = useTranslations('issue');
  const { query, send } = useIssueQuestion(issue.id, assignees, viewer);
  // Set at once: `isPending` arrives a render later, after a second send could.
  const sending = useRef(false);
  const question = query.data?.question ?? null;
  const ending = query.data?.ending ?? null;
  const refused = send.data === false;

  async function answer(body: string) {
    if (!question || sending.current) return;
    sending.current = true;
    try {
      if (await send.mutateAsync({ shown: question, body })) {
        toast.success(t('sent'));
        onClose();
      }
    } catch {
      // Toasted by the MutationCache; the dialog stays open with the text.
    } finally {
      sending.current = false;
    }
  }

  return (
    <Modal
      scope={issue.identifier}
      title={issue.title}
      wide
      className="outline-none"
      // The first control is Open issue: Enter right after opening would leave the map.
      onOpenAutoFocus={(e) => {
        e.preventDefault();
        (e.currentTarget as HTMLElement).focus();
      }}
      onClose={() => {
        if (!sending.current) onClose();
      }}
    >
      <div className="flex flex-col gap-4">
        {query.isPending && <ListSkeleton rows={3} rowClassName="h-8" />}
        {query.isError && (
          <p className="text-sm text-muted-foreground">{tIssue('activityLoadFailed')}</p>
        )}
        {query.data && <MapAnswerQuestion {...query.data} assignees={assignees} />}
        {refused && (
          <p role="alert" className="text-sm text-warning">
            {question ? t('changed') : t('gone')}
          </p>
        )}
        <MapAnswerForm
          canReply={question !== null && ending !== 'conversation'}
          approval={ending === 'conversation' || question?.editedAt ? null : ending}
          focusReply={focusReply}
          pending={send.isPending}
          refused={refused}
          onAnswer={(body) => void answer(body)}
          onOpenIssue={() => {
            onClose();
            onOpenIssue(issue.id);
          }}
        />
      </div>
    </Modal>
  );
}
