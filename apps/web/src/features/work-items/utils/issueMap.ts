import type { Column } from '@/lib/api/endpoints/columns';
import type { BoardIssue } from '@/lib/api/endpoints/issues';
import type { ProjectDetail } from '@/lib/api/endpoints/projects';
import { frontPause, type FrontPause } from '@/utils/frontPause';
import { frontSession, pauseBeside, type FrontSession } from '@/utils/frontSession';
import { issueSessions, type IssueSession } from '@/utils/issueSessions';
import { issueWaiting, type IssueWaiting, type WaitingViewer } from '@/utils/issueWaiting';
import { canOnIssue, projectOfIssue } from '@/utils/mergedProjects';
import { sortIssues } from '@/utils/project';
import { groupByParent, openSubtasks, subtaskProgress } from '@/utils/subtasks';
import type { Sort } from '@/utils/viewTypes';
import type { AgendaEntry } from './issueAgenda';

export const CARD_WIDTH = 260;
// Holds the longest name of an arrow in any language, with a head at each side of it.
export const COLUMN_GAP = 180;
const COLUMN_WIDTH = CARD_WIDTH + COLUMN_GAP;
const ROW_GAP = 16;
const FRONT_GAP = 24;
const FRONT_HEIGHT = 110;
const CLOSED_TOGGLE_HEIGHT = 26;
const CONTROL_HEIGHT = 32;
const ITEM_HEIGHT = 92;
const GOAL_HEIGHT = 36;
const PERCENTS_HEIGHT = 20;
const PROOF_HEIGHT = 48;
const PROOF_LINE_HEIGHT = 20;
const PROOF_LINES = 3;
const WAITING_HEIGHT = 44;
const QUESTION_HEIGHT = 36;
const ANSWER_HEIGHT = 36;
const SESSION_HEIGHT = 88;
const SESSION_PLACE_HEIGHT = 20;
const AGENDA_HEIGHT = 48;
const AGENDA_LINE_HEIGHT = 20;
const AGENDA_LINES = 3;

type MapWaitingKind = IssueWaiting['kind'];
export type MapKind = 'front' | 'item' | 'proof' | MapWaitingKind | 'session' | 'agenda';

interface MapNodeBase {
  id: string;
  issueId: number;
  x: number;
  y: number;
  height: number;
}

interface MapIssueNodeBase extends MapNodeBase {
  issue: BoardIssue;
  column: Column | undefined;
  // How far the issue is, 0 to 100, or null when nothing says it.
  percent: number | null;
  // The part of the proof that is done, when it differs from the percentage of the status line,
  // which `percent` then holds. Null otherwise.
  provenPercent: number | null;
  // Null without one, and on a public map.
  goal: string | null;
}

export interface MapFrontNode extends MapIssueNodeBase {
  kind: 'front';
  progress: { done: number; total: number };
  // The closed subtasks under the front that the map leaves out until it is expanded.
  closedCount: number;
  expanded: boolean;
  // Null when the front cannot be paused, where the control of its main session stands for the
  // pause, and on a public map.
  pause: FrontPause | null;
  // Null when there is nothing to show of the main session, and on a public map.
  session: FrontSession | null;
  // Null on a board of one project.
  projectName: string | null;
}

export interface MapItemNode extends MapIssueNodeBase {
  kind: 'item';
}

export interface MapProofNode extends MapNodeBase {
  kind: 'proof';
  done: number;
  total: number;
  // The first entries that are done, and the first that are not.
  checked: string[];
  missing: string[];
}

export interface MapWaitingNode extends MapNodeBase {
  kind: MapWaitingKind;
  name: string;
  question: string | null;
  // Whether the wait was on the viewer until a person answered. The kind is then `waiting`.
  answered: boolean;
  canAnswer: boolean;
}

export interface MapSessionNode extends MapNodeBase {
  kind: 'session';
  session: IssueSession;
}

export interface MapAgendaNode extends MapNodeBase {
  kind: 'agenda';
  // The first ones, and how many more there are.
  entries: AgendaEntry[];
  leftOut: number;
}

type MapDetailNode = MapProofNode | MapWaitingNode | MapSessionNode | MapAgendaNode;
export type MapNode = MapFrontNode | MapItemNode | MapDetailNode;

export type MapSide = 'left' | 'right';

export interface MapEdge {
  id: string;
  kind: 'contains' | 'proof' | MapWaitingKind | 'session' | 'agenda' | 'blocks';
  source: string;
  target: string;
  sourceSide: MapSide;
  targetSide: MapSide;
}

// A front that the viewer can leave out of the map.
export interface MapFrontChoice {
  issue: BoardIssue;
  hidden: boolean;
  // Whether it or something under it waits on the viewer.
  waitsOnViewer: boolean;
}

interface Branch {
  issue: BoardIssue;
  children: Branch[];
  waiting: IssueWaiting | null;
  sessions: IssueSession[];
  // Whether the issue or one under it is open. A closed issue above an open one stays on the
  // map, or the open one would have nothing to hang from.
  holdsOpen: boolean;
}

// What every arrow but a block runs between: a card and one in a later column.
const FORWARD = { sourceSide: 'right', targetSide: 'left' } as const;

const issueNodeId = (issueId: number) => `issue:${issueId}`;

// Without a chosen sort, the issues of each project in the order they were made. The board order
// goes by status first, so a card would jump each time an agent moves its issue.
function mapOrder(issues: BoardIssue[], sort: Sort, project: ProjectDetail): BoardIssue[] {
  if (sort.field === 'manual')
    return [...issues].sort((a, b) => a.projectId - b.projectId || a.id - b.id);
  return sortIssues(issues, sort, project);
}

const depthOf = (branch: Branch): number =>
  Math.max(0, ...branch.children.map((child) => 1 + depthOf(child)));

// The issues of the branch that wait on the viewer, or did until a person answered.
function watchedIn({ issue, waiting, children }: Branch): BoardIssue[] {
  const own = waiting?.kind === 'waitingOnYou' || waiting?.answered ? [issue] : [];
  return [...own, ...children.flatMap(watchedIn)];
}

const waitsOnViewer = (branch: Branch): boolean =>
  branch.waiting?.kind === 'waitingOnYou' || branch.children.some(waitsOnViewer);

function closedBelow(branch: Branch): number {
  return branch.children.reduce(
    (total, child) => total + (child.holdsOpen ? 0 : 1) + closedBelow(child),
    0,
  );
}

// Each pair of a blocker and what it blocks, once: both ends of the relation carry it.
function blockPairs(issues: BoardIssue[]): { blocker: number; blocked: number }[] {
  const pairs = new Map<string, { blocker: number; blocked: number }>();
  for (const issue of issues) {
    for (const { relation, issueId } of issue.links) {
      if (relation !== 'blocks' && relation !== 'blocked_by') continue;
      const pair =
        relation === 'blocks'
          ? { blocker: issue.id, blocked: issueId }
          : { blocker: issueId, blocked: issue.id };
      pairs.set(`${pair.blocker}-${pair.blocked}`, pair);
    }
  }
  return [...pairs.values()];
}

// The siblings in their given order, with each blocker moved ahead of what it blocks. A loop
// of blocks breaks at the sibling it is entered from.
function blockersFirst(siblings: BoardIssue[], blockersOf: Map<number, Set<number>>): BoardIssue[] {
  const visited = new Set<number>();
  const ordered: BoardIssue[] = [];
  const visit = (issue: BoardIssue) => {
    if (visited.has(issue.id)) return;
    visited.add(issue.id);
    const blockers = blockersOf.get(issue.id);
    if (blockers) siblings.filter((other) => blockers.has(other.id)).forEach(visit);
    ordered.push(issue);
  };
  siblings.forEach(visit);
  return ordered;
}

// The issues as trees, in the given order. An issue whose parent is not among them is a root,
// and so is the first issue of a parent loop, which has no root of its own.
function buildBranches(
  issues: BoardIssue[],
  project: ProjectDetail,
  columnById: Map<number, Column>,
  viewer: WaitingViewer | null,
): Branch[] {
  const ids = new Set(issues.map((issue) => issue.id));
  const isRoot = (issue: BoardIssue) =>
    issue.parentId === null ||
    !ids.has(issue.parentId) ||
    !projectOfIssue(project, issue.projectId).project.subtasksEnabled;
  const childrenOf = groupByParent(issues.filter((issue) => !isRoot(issue)));

  const blockersOf = new Map<number, Set<number>>();
  for (const { blocker, blocked } of blockPairs(issues)) {
    blockersOf.set(blocked, (blockersOf.get(blocked) ?? new Set()).add(blocker));
  }

  const placed = new Set<number>();
  const grow = (issue: BoardIssue): Branch => {
    placed.add(issue.id);
    const children = blockersFirst(childrenOf.get(issue.id) ?? [], blockersOf)
      .filter((child) => !placed.has(child.id))
      .map(grow);
    const closed = openSubtasks([issue], columnById).length === 0;
    const { customFields } = projectOfIssue(project, issue.projectId);
    return {
      issue,
      children,
      waiting: issueWaiting(issue, customFields, columnById, viewer),
      sessions: issueSessions(issue, issue.fieldValues, customFields, columnById),
      holdsOpen: !closed || children.some((child) => child.holdsOpen),
    };
  };

  const branches: Branch[] = [];
  for (const issue of [...issues.filter(isRoot), ...issues]) {
    if (!placed.has(issue.id)) branches.push(grow(issue));
  }
  return branches;
}

// The arrow leaves and enters on the sides that face each other. Two cards of one column both
// use the right one, so the arrow runs beside the column.
function blockSides(
  blocker: MapNode,
  blocked: MapNode,
): Pick<MapEdge, 'sourceSide' | 'targetSide'> {
  return {
    sourceSide: blocker.x > blocked.x ? 'left' : 'right',
    targetSide: blocker.x < blocked.x ? 'left' : 'right',
  };
}

// The percentage of the issue's own status line, beside the part of its proof that is done when
// the two differ. Without a status line, the part of the proof alone. That part is rounded down so
// that 100 means all of it. A status line that rounds the same part up does not differ, but for 100.
function issuePercents(
  issue: BoardIssue,
  proof: { done: boolean }[],
): Pick<MapIssueNodeBase, 'percent' | 'provenPercent'> {
  const declared = issue.statusPercent ?? null;
  if (proof.length === 0) return { percent: declared, provenPercent: null };
  const exact = (100 * proof.filter((item) => item.done).length) / proof.length;
  const proven = Math.floor(exact);
  const same =
    declared === null || declared === proven || (declared < 100 && Math.abs(declared - exact) < 1);
  return { percent: declared ?? proven, provenPercent: same ? null : proven };
}

// Lays the board's issues out in columns: fronts, their subtasks by depth, then the proof,
// the waiting card, the sessions and the agenda of each. `project` holds the filtered issues;
// `allIssues` the unfiltered ones, which a front's progress counts.
export function buildIssueMap({
  project,
  allIssues,
  sort,
  viewer,
  agendas,
  expandedFronts,
  hiddenFronts,
  showClosedFronts,
  readOnly,
}: {
  project: ProjectDetail;
  allIssues: BoardIssue[];
  sort: Sort;
  viewer: WaitingViewer | null;
  // By the id of the issue, each soonest first.
  agendas: ReadonlyMap<number, AgendaEntry[]>;
  expandedFronts: ReadonlySet<number>;
  hiddenFronts: ReadonlySet<string>;
  showClosedFronts: boolean;
  readOnly: boolean;
}): {
  nodes: MapNode[];
  edges: MapEdge[];
  closedFronts: number;
  frontChoices: MapFrontChoice[];
  // Those of the hidden fronts too, whose bell has to ring.
  watched: BoardIssue[];
} {
  const columnById = new Map(project.columns.map((column) => [column.id, column]));
  const branches = buildBranches(
    mapOrder(project.issues, sort, project),
    project,
    columnById,
    viewer,
  );
  const listed = branches.filter((branch) => showClosedFronts || branch.holdsOpen);
  const isHidden = (branch: Branch) => hiddenFronts.has(String(branch.issue.id));
  const fronts = listed.filter((branch) => !isHidden(branch));

  const subtasksOf = groupByParent(allIssues);
  const nodes: MapNode[] = [];
  const edges: MapEdge[] = [];
  const shownIssues: BoardIssue[] = [];
  // Closed subtasks count too, or the last column would move when one closes.
  const deepest = Math.max(0, ...fronts.map(depthOf));

  const addIssue = (branch: Branch, depth: number, y: number, expanded: boolean): number => {
    const { issue } = branch;
    const ownProject = projectOfIssue(project, issue.projectId);
    const own = ownProject.project;
    const items = own.checklistsEnabled ? issue.checklists.flatMap((list) => list.items) : [];
    const base = {
      id: issueNodeId(issue.id),
      issueId: issue.id,
      issue,
      column: columnById.get(issue.columnId),
      ...issuePercents(issue, items),
      goal: readOnly ? null : (issue.goal ?? null),
      x: depth * COLUMN_WIDTH,
      y,
    };
    const extraHeight =
      (base.goal ? GOAL_HEIGHT : 0) + (base.provenPercent === null ? 0 : PERCENTS_HEIGHT);
    let height = ITEM_HEIGHT + extraHeight;
    if (depth === 0) {
      const closedCount = closedBelow(branch);
      const session = readOnly ? null : frontSession(ownProject, issue, issue.fieldValues);
      const pause = readOnly
        ? null
        : pauseBeside(session, frontPause(ownProject, issue, issue.fieldValues));
      height =
        FRONT_HEIGHT +
        extraHeight +
        (session ? CONTROL_HEIGHT : 0) +
        (pause?.canEdit ? CONTROL_HEIGHT : 0) +
        (closedCount > 0 ? CLOSED_TOGGLE_HEIGHT : 0);
      const subtasks = own.subtasksEnabled ? (subtasksOf.get(issue.id) ?? []) : [];
      nodes.push({
        ...base,
        kind: 'front',
        height,
        progress: subtaskProgress(subtasks, columnById),
        closedCount,
        expanded,
        pause,
        session,
        projectName: project.merged ? own.name : null,
      });
    } else {
      nodes.push({ ...base, kind: 'item', height });
    }
    shownIssues.push(issue);

    // The subtasks start below the details of the issue, which share the last column with theirs.
    let nextY = y;
    const addDetail = (node: MapDetailNode) => {
      nodes.push(node);
      edges.push({ id: node.id, kind: node.kind, source: base.id, target: node.id, ...FORWARD });
      nextY += node.height + ROW_GAP;
    };
    if (items.length > 0) {
      const done = items.filter((item) => item.done);
      const firstOf = (entries: typeof items) =>
        entries.slice(0, PROOF_LINES).map((item) => item.content);
      const checked = firstOf(done);
      const missing = firstOf(items.filter((item) => !item.done));
      // The missing entries have a label above them.
      const lines = checked.length + (missing.length > 0 ? missing.length + 1 : 0);
      addDetail({
        id: `proof:${issue.id}`,
        issueId: issue.id,
        kind: 'proof',
        x: 0,
        y: nextY,
        height: PROOF_HEIGHT + lines * PROOF_LINE_HEIGHT,
        done: done.length,
        total: items.length,
        checked,
        missing,
      });
    }
    if (branch.waiting) {
      const { kind, answered } = branch.waiting;
      const canAnswer =
        !readOnly && (kind === 'waitingOnYou' || answered) && canOnIssue(project, issue, 'edit');
      addDetail({
        id: `waiting:${issue.id}`,
        issueId: issue.id,
        ...branch.waiting,
        canAnswer,
        x: 0,
        y: nextY,
        height:
          WAITING_HEIGHT +
          (branch.waiting.question ? QUESTION_HEIGHT : 0) +
          (canAnswer ? ANSWER_HEIGHT : 0),
      });
    }
    branch.sessions.forEach((session, index) => {
      addDetail({
        id: `session:${issue.id}:${index}`,
        issueId: issue.id,
        kind: 'session',
        x: 0,
        y: nextY,
        height: SESSION_HEIGHT + (session.repository || session.branch ? SESSION_PLACE_HEIGHT : 0),
        session,
      });
    });
    const agenda = agendas.get(issue.id);
    if (agenda) {
      const entries = agenda.slice(0, AGENDA_LINES);
      addDetail({
        id: `agenda:${issue.id}`,
        issueId: issue.id,
        kind: 'agenda',
        x: 0,
        y: nextY,
        height: AGENDA_HEIGHT + entries.length * AGENDA_LINE_HEIGHT,
        entries,
        leftOut: agenda.length - entries.length,
      });
    }

    for (const child of branch.children) {
      if (!expanded && !child.holdsOpen) continue;
      const target = issueNodeId(child.issue.id);
      edges.push({
        id: `contains:${child.issue.id}`,
        kind: 'contains',
        source: base.id,
        target,
        ...FORWARD,
      });
      nextY = addIssue(child, depth + 1, nextY, expanded);
    }
    return Math.max(nextY, y + height + ROW_GAP);
  };

  let y = 0;
  for (const front of fronts) {
    y = addIssue(front, 0, y, expandedFronts.has(front.issue.id)) + FRONT_GAP;
  }
  for (const node of nodes) {
    if (node.kind !== 'front' && node.kind !== 'item') node.x = (deepest + 1) * COLUMN_WIDTH;
  }

  const nodeById = new Map(nodes.map((node) => [node.id, node]));
  for (const { blocker, blocked } of blockPairs(shownIssues)) {
    const source = nodeById.get(issueNodeId(blocker));
    const target = nodeById.get(issueNodeId(blocked));
    if (!source || !target) continue;
    edges.push({
      id: `blocks:${blocker}-${blocked}`,
      kind: 'blocks',
      source: source.id,
      target: target.id,
      ...blockSides(source, target),
    });
  }

  return {
    nodes,
    edges,
    closedFronts: branches.filter((branch) => !branch.holdsOpen).length,
    watched: listed.flatMap(watchedIn),
    frontChoices: listed.map((branch) => ({
      issue: branch.issue,
      hidden: isHidden(branch),
      waitsOnViewer: waitsOnViewer(branch),
    })),
  };
}
