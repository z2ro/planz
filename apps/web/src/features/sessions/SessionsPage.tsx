'use client';

import { useMemo } from 'react';
import { useTranslations } from 'next-intl';
import { useSession } from '@/lib/auth-client';
import { WorkItemsLiveRefresh } from '@/components/common/live-refresh/WorkItemsLiveRefresh';
import ListSkeleton from '@/components/common/skeleton/ListSkeleton';
import { useProjectsWorkItems } from '@/hooks/useProjectsWorkItems';
import { useWorkspaceProjectIds } from '@/hooks/useWorkspaceProjectIds';
import { useWorkspaceSlug } from '@/hooks/useWorkspaceSlug';
import SessionsView from './components/SessionsView';
import { sessionFronts } from './utils/sessionFronts';

// The Claude Code sessions of every open front of the workspace (/acme/-/sessions).
export default function SessionsPage() {
  const t = useTranslations('issue.sessions.page');
  const viewer = useSession().data?.user ?? null;
  const ids = useWorkspaceProjectIds(useWorkspaceSlug());
  const { projects, load, scaffoldError, issuesError } = useProjectsWorkItems(
    { ids: ids ?? [] },
    ids !== undefined,
  );
  const fronts = useMemo(() => projects && sessionFronts(projects, viewer), [projects, viewer]);
  const noProjects = load.isSuccess && load.data.length === 0;

  if (!fronts && !noProjects) {
    const failed = load.error ?? scaffoldError ?? issuesError;
    return failed ? (
      <p role="alert" className="p-4 text-sm text-muted-foreground">
        {t('loadFailed')}
      </p>
    ) : (
      <ListSkeleton rows={6} className="p-4 md:max-w-sm" rowClassName="h-14" />
    );
  }
  return (
    <>
      {projects?.map((project) => (
        <WorkItemsLiveRefresh key={project.project.id} project={project} />
      ))}
      <SessionsView fronts={fronts ?? []} />
    </>
  );
}
