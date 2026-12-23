import FrontPauseButton from '@/components/common/front-pause/FrontPauseButton';
import FrontPausedBadge from '@/components/common/front-pause/FrontPausedBadge';
import type { IssueDetail } from '@/lib/api/endpoints/issues';
import type { FrontPause } from '@/utils/frontPause';

export default function IssueFrontPause({
  issue,
  pause,
}: {
  issue: IssueDetail;
  pause: FrontPause;
}) {
  if (!pause.paused && !pause.canEdit) return null;
  return (
    <div className="mt-2 flex items-center gap-2">
      {pause.paused && <FrontPausedBadge />}
      {pause.canEdit && <FrontPauseButton issue={issue} pause={pause} className="h-7" />}
    </div>
  );
}
