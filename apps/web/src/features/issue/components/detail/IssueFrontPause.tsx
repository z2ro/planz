import FrontPauseButton from '@/components/common/front-pause/FrontPauseButton';
import FrontPausedBadge from '@/components/common/front-pause/FrontPausedBadge';
import FrontSessionControl from '@/components/common/front-session/FrontSessionControl';
import type { IssueDetail } from '@/lib/api/endpoints/issues';
import type { FrontPause } from '@/utils/frontPause';
import type { FrontSession } from '@/utils/frontSession';

export default function IssueFrontPause({
  issue,
  pause,
  session,
}: {
  issue: IssueDetail;
  pause: FrontPause | null;
  session: FrontSession | null;
}) {
  if (!session && !pause?.paused && !pause?.canEdit) return null;
  return (
    <div className="mt-2 flex flex-wrap items-center gap-2">
      {pause?.paused && <FrontPausedBadge />}
      {session && <FrontSessionControl issue={issue} session={session} className="h-7" />}
      {pause?.canEdit && <FrontPauseButton issue={issue} pause={pause} className="h-7" />}
    </div>
  );
}
