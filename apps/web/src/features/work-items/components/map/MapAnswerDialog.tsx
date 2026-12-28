import { useEffect, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { toast } from 'sonner';
import type { BoardIssue } from '@/lib/api/endpoints/issues';
import type { ProjectDetail } from '@/lib/api/endpoints/projects';
import Modal from '@/components/common/overlay/Modal';
import ListSkeleton from '@/components/common/skeleton/ListSkeleton';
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
  const { query, shown, field, agent, send } = useIssueQuestion(issue, project, viewer);
  // Set at once: `isPending` arrives a render later, after a second send could.
  const sending = useRef(false);
  const question = shown?.comment ?? null;
  const ending = question && query.data!.ending;
  const fieldQuestion = shown && !question ? field : null;
  // The card then asks something new that cannot be shown without an agent to answer.
  const asksAnew =
    !agent &&
    query.data?.answer &&
    waitingOf(issue, project.customFields, viewer)?.kind === 'waitingOnYou';
  const cannotApprove = ending === 'conversation' || question?.editedAt || asksAnew;

  const shownKey = shown?.key ?? null;
  // The question shown first, then the one last answered.
  const [readKey, setReadKey] = useState(shownKey);
  if (readKey === null && shownKey !== null) setReadKey(shownKey);
  const changed = readKey !== null && shownKey !== readKey;
  const alert = useRef<HTMLParagraphElement>(null);
  // Takes the focus, so that keys pressed before the change was seen do not reach the form.
  useEffect(() => {
    if (changed) alert.current?.focus();
  }, [changed, shownKey]);

  async function answer(body: string) {
    if (!shown || sending.current) return;
    sending.current = true;
    setReadKey(shown.key);
    try {
      if (await send.mutateAsync({ asked: shown, body })) {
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
          <MapAnswerQuestion
            {...query.data}
            fieldQuestion={fieldQuestion}
            assignees={project.assignees}
          />
        )}
        {changed && (
          <p ref={alert} role="alert" tabIndex={-1} className="text-sm text-warning outline-none">
            {shown ? t('changed') : t('gone')}
          </p>
        )}
        <MapAnswerForm
          canReply={fieldQuestion !== null || (question !== null && ending !== 'conversation')}
          approval={cannotApprove ? null : ending}
          focusReply={focusReply}
          pending={send.isPending}
          questionKey={shownKey}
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
