import { useRef } from 'react';
import { useTranslations } from 'next-intl';
import { toast } from 'sonner';
import type { BoardIssue } from '@/lib/api/endpoints/issues';
import type { ProjectDetail } from '@/lib/api/endpoints/projects';
import Modal from '@/components/common/overlay/Modal';
import ListSkeleton from '@/components/common/skeleton/ListSkeleton';
import { talkAgent } from '@/utils/sessionTalk';
import { useIssueQuestion } from '../../services/issueQuestion.service';
import { waitingOf, type MapViewer } from '../../utils/issueMap';
import type { QuestionViewer } from '../../utils/issueQuestion';
import MapAnswerForm from './MapAnswerForm';
import MapAnswerQuestion from './MapAnswerQuestion';

export default function MapAnswerDialog({
  issue,
  project,
  viewer,
  focusReply,
  onOpenIssue,
  onClose,
}: {
  issue: BoardIssue;
  // The project of the issue.
  project: ProjectDetail;
  viewer: QuestionViewer & MapViewer;
  focusReply: boolean;
  onOpenIssue: (issueId: number) => void;
  onClose: () => void;
}) {
  const t = useTranslations('workItems.map.answer');
  const tIssue = useTranslations('issue');
  const { assignees, customFields } = project;
  const { query, send } = useIssueQuestion(issue.id, assignees, viewer);
  // Set at once: `isPending` arrives a render later, after a second send could.
  const sending = useRef(false);
  const question = query.data?.question ?? null;
  const ending = query.data?.ending ?? null;
  const waiting = waitingOf(issue, customFields, viewer);
  const waitsOnViewer = waiting?.kind === 'waitingOnYou' || waiting?.answered;
  const agent = talkAgent(assignees, viewer.id);
  // Stands for the question when no comment asks one.
  const fieldQuestion = query.data && !question && waitsOnViewer && agent ? waiting.question : null;
  const refused = send.data === false;

  async function answer(body: string) {
    if (!(question || fieldQuestion) || sending.current) return;
    sending.current = true;
    const message = question ? body : `@${agent?.username}\n\n${body}`;
    try {
      if (await send.mutateAsync({ shown: question, body: message })) {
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
        {query.data && (
          <MapAnswerQuestion {...query.data} fieldQuestion={fieldQuestion} assignees={assignees} />
        )}
        {refused && (
          <p role="alert" className="text-sm text-warning">
            {question ? t('changed') : t('gone')}
          </p>
        )}
        <MapAnswerForm
          canReply={fieldQuestion !== null || (question !== null && ending !== 'conversation')}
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
