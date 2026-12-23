import { useMemo, useState } from 'react';
import dynamic from 'next/dynamic';
import { useTranslations } from 'next-intl';
import type { IssueDetail } from '@/lib/api/endpoints/issues';
import type { ProjectDetail } from '@/lib/api/endpoints/projects';
import { usePersistedOpen } from '@/hooks/usePersistedOpen';
import { issueSessions, type IssueSession } from '@/utils/issueSessions';
import { runtimeEnv } from '@/utils/runtimeEnv';
import IssueSection from './IssueSection';
import IssueSectionHeading from './IssueSectionHeading';
import IssueSessionRow from './IssueSessionRow';

const SessionPanel = dynamic(() => import('@/components/common/sessions/SessionPanel'));

// The open Claude Code sessions of the issue. The section stays off the page while there are
// none, and nobody adds one here. An open conversation outlives its session.
export default function IssueSessionsPanel({
  project,
  issue,
}: {
  project: ProjectDetail;
  issue: IssueDetail;
}) {
  const t = useTranslations('issue.sessions');
  const { open, toggle } = usePersistedOpen('issue-sessions-open');
  const [talk, setTalk] = useState<{ issueId: number; session: IssueSession } | null>(null);
  const sessions = useMemo(() => {
    const columnById = new Map(project.columns.map((column) => [column.id, column]));
    return issueSessions(issue, issue.fields, project.customFields, columnById);
  }, [project, issue]);
  const canOpen = runtimeEnv().sessionTalk === true;

  const section = sessions.length > 0 && (
    <IssueSection collapsed={!open}>
      <IssueSectionHeading
        label={t('title')}
        tally={String(sessions.length)}
        open={open}
        onToggle={toggle}
      />
      {open && (
        <ul className="-mx-2 flex flex-col">
          {sessions.map((session, index) => (
            <li key={index}>
              <IssueSessionRow
                session={session}
                onOpen={
                  canOpen && session.key ? () => setTalk({ issueId: issue.id, session }) : undefined
                }
              />
            </li>
          ))}
        </ul>
      )}
    </IssueSection>
  );

  return (
    <>
      {section}
      {/* The page keeps this component when it goes on to another issue. */}
      {talk && talk.issueId === issue.id && (
        <SessionPanel
          project={project}
          issueId={issue.id}
          sessions={sessions}
          opened={talk.session}
          onClose={() => setTalk(null)}
        />
      )}
    </>
  );
}
