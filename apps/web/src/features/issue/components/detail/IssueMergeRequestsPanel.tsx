import { useTranslations } from 'next-intl';
import FrontMergeRequestRow from '@/components/common/front-merge-requests/FrontMergeRequestRow';
import { usePersistedOpen } from '@/hooks/usePersistedOpen';
import type { IssueDetail } from '@/lib/api/endpoints/issues';
import type { ProjectDetail } from '@/lib/api/endpoints/projects';
import { frontMergeRequests } from '@/utils/frontMergeRequests';
import IssueSection from './IssueSection';
import IssueSectionHeading from './IssueSectionHeading';

// A script writes the merge requests, so the section has nothing that adds one.
export default function IssueMergeRequestsPanel({
  project,
  issue,
}: {
  project: ProjectDetail;
  issue: IssueDetail;
}) {
  const t = useTranslations('issue.mergeRequests');
  const { open, toggle } = usePersistedOpen('issue-merge-requests-open');
  const mergeRequests = frontMergeRequests(
    issue,
    issue.fields,
    project.customFields,
    project.columns,
  );
  if (mergeRequests.length === 0) return null;

  return (
    <IssueSection collapsed={!open}>
      <IssueSectionHeading
        label={t('title')}
        tally={String(mergeRequests.length)}
        open={open}
        onToggle={toggle}
      />
      {open && (
        <ul className="flex flex-col gap-3">
          {mergeRequests.map((mergeRequest, index) => (
            <li key={index}>
              <FrontMergeRequestRow mergeRequest={mergeRequest} />
            </li>
          ))}
        </ul>
      )}
    </IssueSection>
  );
}
