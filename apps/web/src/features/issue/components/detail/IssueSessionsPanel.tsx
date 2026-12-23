import { useTranslations } from 'next-intl';
import type { IssueDetail } from '@/lib/api/endpoints/issues';
import type { ProjectDetail } from '@/lib/api/endpoints/projects';
import { usePersistedOpen } from '@/hooks/usePersistedOpen';
import { issueSessions } from '@/utils/issueSessions';
import IssueSection from './IssueSection';
import IssueSectionHeading from './IssueSectionHeading';
import IssueSessionRow from './IssueSessionRow';

// The open Claude Code sessions of the issue. The section stays off the page while there are
// none, and nobody adds one here.
export default function IssueSessionsPanel({
  project,
  issue,
}: {
  project: ProjectDetail;
  issue: IssueDetail;
}) {
  const t = useTranslations('issue.sessions');
  const { open, toggle } = usePersistedOpen('issue-sessions-open');
  const columnById = new Map(project.columns.map((column) => [column.id, column]));
  const sessions = issueSessions(issue, issue.fields, project.customFields, columnById);
  if (sessions.length === 0) return null;

  return (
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
              <IssueSessionRow session={session} />
            </li>
          ))}
        </ul>
      )}
    </IssueSection>
  );
}
