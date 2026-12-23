import type { FeedItem } from '@/lib/api/endpoints/activity';
import type { Permissions } from '@/lib/api/endpoints/roles';
import type { ProjectDetail } from '@/lib/api/endpoints/projects';
import type { BoardIssue } from '@/lib/api/endpoints/issues';
import type { PublicScaffold } from '@/lib/api/endpoints/share';
import { isSessionField } from '@/utils/issueSessions';

// Assembles a ProjectDetail from a public share bundle so the read-only pages can
// reuse the same components as the authenticated app (the board layouts, the issue
// Properties grid). The public scaffold carries no viewer/permissions (a public
// page has no session) and its assignees carry neither an email nor a handle; this
// fills the shape with an empty permission matrix (every can() check resolves false),
// a placeholder email and no handle. It leaves out the field that holds the sessions, so no
// public page reads one.
export function toPublicProjectDetail(
  scaffold: PublicScaffold,
  issues: BoardIssue[] = [],
): ProjectDetail {
  return {
    project: scaffold.project,
    columns: scaffold.columns,
    issueTypes: scaffold.issueTypes,
    labels: scaffold.labels,
    labelGroups: scaffold.labelGroups,
    assignees: scaffold.assignees.map((a) => ({
      ...a,
      email: '',
      username: null,
      canReadWorkItems: false,
      canAssign: true,
    })),
    customFields: scaffold.customFields.filter((field) => !isSessionField(field)),
    // A public page creates nothing, so it needs no templates.
    issueTemplates: [],
    viewer: { role: 'member', teamRole: null, via: 'member' },
    permissions: {} as Permissions,
    sharingEnabled: false,
    issues,
    // A share bundle carries no cycle list; a view grouped by cycle gets its lanes
    // from the cycles the shared issues are planned into.
    plannedCycles: [],
  };
}

// The feed of a shared issue without the changes of the session field. An entry keeps the name
// the field had at the time, so one of a renamed or deleted field is recognized by either name.
export function toPublicFeed(scaffold: PublicScaffold, feed: FeedItem[]): FeedItem[] {
  return feed.filter(({ action, payload }) => {
    if (action !== 'field') return true;
    const field = scaffold.customFields.find((each) => each.id === payload.subject?.id);
    if (field && isSessionField(field)) return false;
    return !isSessionField({
      name: payload.subject?.value ?? '',
      fieldType: field?.fieldType ?? 'text',
    });
  });
}
