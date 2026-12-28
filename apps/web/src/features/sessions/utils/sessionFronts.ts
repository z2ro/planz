import type { BoardIssue } from '@/lib/api/endpoints/issues';
import type { ProjectDetail } from '@/lib/api/endpoints/projects';
import { issueSessions, type IssueSession } from '@/utils/issueSessions';
import { issueWaiting, type WaitingViewer } from '@/utils/issueWaiting';
import type { EndedSession } from '@/utils/sessionTalk';
import { groupByParent, isOpenFront } from '@/utils/subtasks';

export interface FrontRow {
  session: IssueSession;
  // The issue whose file holds the conversation.
  fileId: number;
  // The key of the card, and the card itself while the board has it.
  card: string;
  issue: BoardIssue | null;
  // Null for an open session.
  ended: EndedSession | null;
}

export interface SessionFront {
  project: ProjectDetail;
  issue: BoardIssue;
  // The open sessions of the front and of the issues below it.
  rows: FrontRow[];
  // Whether the front or an issue below it waits on the viewer.
  waiting: boolean;
  // The issues that wait on the viewer, or did until a person answered.
  watched: number[];
}

const STATE_RANK = { running: 1, queued: 2, idle: 3 };
const rank = ({ session: { kind, state } }: FrontRow) => (kind === 'main' ? 0 : STATE_RANK[state]);

// The open issues without a parent that have a session, themselves or below them, in the order of
// the projects and of their boards. The main session of a front comes first, then the workers that
// run, then those that wait.
export function sessionFronts(
  projects: ProjectDetail[],
  viewer: WaitingViewer | null,
): SessionFront[] {
  return projects.flatMap((project) => {
    const { columns, customFields } = project;
    const columnById = new Map(columns.map((column) => [column.id, column]));
    const childrenOf = groupByParent(project.issues);
    const withBelow = (issue: BoardIssue): BoardIssue[] => [
      issue,
      ...(childrenOf.get(issue.id) ?? []).flatMap(withBelow),
    ];
    return project.issues
      .filter((issue) => issue.parentId === null)
      .flatMap((issue): SessionFront[] => {
        const issues = withBelow(issue);
        const rows = issues
          .flatMap((each) =>
            issueSessions(each, each.fieldValues, customFields, columnById).map((session) => ({
              session,
              fileId: each.id,
              card: each.identifier,
              issue: each,
              ended: null,
            })),
          )
          .sort((a, b) => rank(a) - rank(b));
        if (rows.length === 0 || !isOpenFront(issue, columns)) return [];
        const waits = issues.flatMap((each) => {
          const wait = issueWaiting(each, customFields, columnById, viewer);
          return wait && (wait.kind === 'waitingOnYou' || wait.answered) ? [{ each, wait }] : [];
        });
        return [
          {
            project,
            issue,
            rows,
            waiting: waits.some(({ wait }) => wait.kind === 'waitingOnYou'),
            watched: waits.map(({ each }) => each.id),
          },
        ];
      });
  });
}

// The ended workers from the file of the front, newest first. One whose session is open again, or
// that the file names twice, shows once.
export function endedRows(front: SessionFront, ended: EndedSession[] = []): FrontRow[] {
  const seen = new Set(front.rows.map((row) => row.session.key));
  return ended.flatMap((worker) => {
    if (seen.has(worker.key)) return [];
    seen.add(worker.key);
    const { key, kind, since, branch, card } = worker;
    return [
      {
        session: {
          key,
          kind,
          since,
          branch,
          state: 'idle' as const,
          machine: '',
          repository: '',
          link: null,
        },
        fileId: front.issue.id,
        card,
        issue: front.project.issues.find((issue) => issue.identifier === card) ?? null,
        ended: worker,
      },
    ];
  });
}
