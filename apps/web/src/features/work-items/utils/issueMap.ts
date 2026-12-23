import type { Column } from '@/lib/api/endpoints/columns';
import type { CustomField, CustomFieldType } from '@/lib/api/endpoints/customFields';
import type { BoardIssue } from '@/lib/api/endpoints/issues';
import type { ProjectDetail } from '@/lib/api/endpoints/projects';
import { projectOfIssue } from '@/utils/mergedProjects';
import { sortIssues } from '@/utils/project';
import { openSubtasks, subtaskProgress } from '@/utils/subtasks';
import type { Sort } from '@/utils/viewTypes';

export const CARD_WIDTH = 260;
const COLUMN_WIDTH = 340;
const ROW_GAP = 16;
const FRONT_GAP = 24;
const FRONT_HEIGHT = 136;
const ITEM_HEIGHT = 92;
const PROOF_HEIGHT = 48;
const PROOF_LINE_HEIGHT = 20;
const PROOF_LINES = 3;
const WAITING_HEIGHT = 44;
const QUESTION_HEIGHT = 36;

// The custom fields the map reads are found by name, in English or in Portuguese.
const WAITING_FIELDS = ['waiting on', 'esperando'];
const QUESTION_FIELDS = ['question', 'pergunta'];

type MapWaitingKind = 'waiting' | 'waitingOnYou';
export type MapKind = 'front' | 'item' | 'proof' | MapWaitingKind;

interface MapNodeBase {
  id: string;
  issueId: number;
  x: number;
  y: number;
  height: number;
}

export interface MapFrontNode extends MapNodeBase {
  kind: 'front';
  issue: BoardIssue;
  column: Column | undefined;
  progress: { done: number; total: number };
  // The closed subtasks under the front that the map leaves out until it is expanded.
  closedCount: number;
  expanded: boolean;
  // Null on a board of one project.
  projectName: string | null;
}

export interface MapItemNode extends MapNodeBase {
  kind: 'item';
  issue: BoardIssue;
  column: Column | undefined;
}

export interface MapProofNode extends MapNodeBase {
  kind: 'proof';
  done: number;
  total: number;
  checked: string[];
}

export interface MapWaitingNode extends MapNodeBase {
  kind: MapWaitingKind;
  name: string;
  question: string | null;
}

export type MapNode = MapFrontNode | MapItemNode | MapProofNode | MapWaitingNode;

export interface MapEdge {
  id: string;
  kind: 'contains' | 'proof' | MapWaitingKind | 'blocks';
  source: string;
  target: string;
}

interface MapViewer {
  name: string;
  username?: string | null;
}

interface Waiting {
  kind: MapWaitingKind;
  name: string;
  question: string | null;
}

interface Branch {
  issue: BoardIssue;
  children: Branch[];
  waiting: Waiting | null;
  closed: boolean;
  // Whether the issue or one under it is open. A closed subtask above an open one stays on
  // the map, or the open one would have nothing to hang from.
  holdsOpen: boolean;
}

const issueNodeId = (issueId: number) => `issue:${issueId}`;

function fieldText(
  issue: BoardIssue,
  fields: CustomField[],
  names: string[],
  types: CustomFieldType[],
): string | null {
  for (const field of fields) {
    if (!types.includes(field.fieldType)) continue;
    if (!names.includes(field.name.trim().toLowerCase())) continue;
    const entry = issue.fieldValues.find((value) => value.fieldId === field.id);
    const text =
      field.fieldType === 'select'
        ? field.options.find((option) => option.id === entry?.optionIds[0])?.value
        : entry?.value;
    if (typeof text === 'string' && text.trim()) return text.trim();
  }
  return null;
}

function isViewer(name: string, viewer: MapViewer | null): boolean {
  const wanted = name.toLowerCase();
  return [viewer?.name, viewer?.username].some((own) => own?.trim().toLowerCase() === wanted);
}

function waitingOf(
  issue: BoardIssue,
  fields: CustomField[],
  viewer: MapViewer | null,
): Waiting | null {
  const name = fieldText(issue, fields, WAITING_FIELDS, ['select', 'text']);
  if (name === null) return null;
  return {
    kind: isViewer(name, viewer) ? 'waitingOnYou' : 'waiting',
    name,
    question: fieldText(issue, fields, QUESTION_FIELDS, ['text']),
  };
}

// 0 when something in the branch waits on the viewer, 1 when it waits on someone else.
function waitingRank(branch: Branch): number {
  let own = 2;
  if (branch.waiting) own = branch.waiting.kind === 'waitingOnYou' ? 0 : 1;
  return Math.min(own, ...branch.children.map(waitingRank));
}

function closedBelow(branch: Branch): number {
  return branch.children.reduce(
    (total, child) => total + (child.holdsOpen ? 0 : 1) + closedBelow(child),
    0,
  );
}

function groupByParent(issues: BoardIssue[]): Map<number, BoardIssue[]> {
  const byParent = new Map<number, BoardIssue[]>();
  for (const issue of issues) {
    if (issue.parentId === null) continue;
    const siblings = byParent.get(issue.parentId);
    if (siblings) siblings.push(issue);
    else byParent.set(issue.parentId, [issue]);
  }
  return byParent;
}

// The issues as trees, in the given order. An issue whose parent is not among them is a root,
// and so is the first issue of a parent loop, which has no root of its own.
function buildBranches(
  issues: BoardIssue[],
  project: ProjectDetail,
  columnById: Map<number, Column>,
  viewer: MapViewer | null,
): Branch[] {
  const ids = new Set(issues.map((issue) => issue.id));
  const isRoot = (issue: BoardIssue) =>
    issue.parentId === null ||
    !ids.has(issue.parentId) ||
    !projectOfIssue(project, issue.projectId).project.subtasksEnabled;
  const childrenOf = groupByParent(issues.filter((issue) => !isRoot(issue)));

  const placed = new Set<number>();
  const grow = (issue: BoardIssue): Branch => {
    placed.add(issue.id);
    const children = (childrenOf.get(issue.id) ?? [])
      .filter((child) => !placed.has(child.id))
      .map(grow);
    const closed = openSubtasks([issue], columnById).length === 0;
    const { customFields } = projectOfIssue(project, issue.projectId);
    return {
      issue,
      children,
      // A closed issue waits on no one, whatever its field still says.
      waiting: closed ? null : waitingOf(issue, customFields, viewer),
      closed,
      holdsOpen: !closed || children.some((child) => child.holdsOpen),
    };
  };

  const branches: Branch[] = [];
  for (const issue of [...issues.filter(isRoot), ...issues]) {
    if (!placed.has(issue.id)) branches.push(grow(issue));
  }
  return branches;
}

// Both ends of a relation carry it, so each pair is keyed by its blocker.
function blockEdges(issues: BoardIssue[]): MapEdge[] {
  const shown = new Set(issues.map((issue) => issue.id));
  const edges = new Map<string, MapEdge>();
  for (const issue of issues) {
    for (const { relation, issueId } of issue.links) {
      if (relation !== 'blocks' && relation !== 'blocked_by') continue;
      if (!shown.has(issueId)) continue;
      const [blocker, blocked] = relation === 'blocks' ? [issue.id, issueId] : [issueId, issue.id];
      const id = `blocks:${blocker}-${blocked}`;
      edges.set(id, {
        id,
        kind: 'blocks',
        source: issueNodeId(blocker),
        target: issueNodeId(blocked),
      });
    }
  }
  return [...edges.values()];
}

// Lays the board's issues out in columns: fronts, their subtasks by depth, then the proof and
// the waiting card of each. `project` holds the filtered issues; `allIssues` the unfiltered
// ones, which a front's progress counts.
export function buildIssueMap({
  project,
  allIssues,
  sort,
  viewer,
  expandedFronts,
  showClosedFronts,
}: {
  project: ProjectDetail;
  allIssues: BoardIssue[];
  sort: Sort;
  viewer: MapViewer | null;
  expandedFronts: ReadonlySet<number>;
  showClosedFronts: boolean;
}): { nodes: MapNode[]; edges: MapEdge[]; closedFronts: number } {
  const columnById = new Map(project.columns.map((column) => [column.id, column]));
  const branches = buildBranches(
    sortIssues(project.issues, sort, project),
    project,
    columnById,
    viewer,
  );
  const fronts = branches
    .filter((branch) => showClosedFronts || !branch.closed)
    .sort((a, b) => waitingRank(a) - waitingRank(b));

  const subtasksOf = groupByParent(allIssues);
  const nodes: MapNode[] = [];
  const edges: MapEdge[] = [];
  const shownIssues: BoardIssue[] = [];
  let deepest = 0;

  const addIssue = (branch: Branch, depth: number, y: number, expanded: boolean): number => {
    const { issue } = branch;
    const own = projectOfIssue(project, issue.projectId).project;
    const base = {
      id: issueNodeId(issue.id),
      issueId: issue.id,
      issue,
      column: columnById.get(issue.columnId),
      x: depth * COLUMN_WIDTH,
      y,
    };
    if (depth === 0) {
      const subtasks = own.subtasksEnabled ? (subtasksOf.get(issue.id) ?? []) : [];
      nodes.push({
        ...base,
        kind: 'front',
        height: FRONT_HEIGHT,
        progress: subtaskProgress(subtasks, columnById),
        closedCount: closedBelow(branch),
        expanded,
        projectName: project.merged ? own.name : null,
      });
    } else {
      nodes.push({ ...base, kind: 'item', height: ITEM_HEIGHT });
    }
    shownIssues.push(issue);
    deepest = Math.max(deepest, depth);

    // The subtasks start below the proof and the waiting card, which share the last column
    // with theirs.
    let nextY = y;
    const addDetail = (node: MapProofNode | MapWaitingNode) => {
      nodes.push(node);
      edges.push({ id: node.id, kind: node.kind, source: base.id, target: node.id });
      nextY += node.height + ROW_GAP;
    };
    const items = own.checklistsEnabled ? issue.checklists.flatMap((list) => list.items) : [];
    if (items.length > 0) {
      const done = items.filter((item) => item.done);
      const checked = done.slice(0, PROOF_LINES).map((item) => item.content);
      addDetail({
        id: `proof:${issue.id}`,
        issueId: issue.id,
        kind: 'proof',
        x: 0,
        y: nextY,
        height: PROOF_HEIGHT + checked.length * PROOF_LINE_HEIGHT,
        done: done.length,
        total: items.length,
        checked,
      });
    }
    if (branch.waiting) {
      addDetail({
        id: `waiting:${issue.id}`,
        issueId: issue.id,
        ...branch.waiting,
        x: 0,
        y: nextY,
        height: WAITING_HEIGHT + (branch.waiting.question ? QUESTION_HEIGHT : 0),
      });
    }

    for (const child of branch.children) {
      if (!expanded && !child.holdsOpen) continue;
      const target = issueNodeId(child.issue.id);
      edges.push({ id: `contains:${child.issue.id}`, kind: 'contains', source: base.id, target });
      nextY = addIssue(child, depth + 1, nextY, expanded);
    }
    return Math.max(nextY, y + (depth === 0 ? FRONT_HEIGHT : ITEM_HEIGHT) + ROW_GAP);
  };

  let y = 0;
  for (const front of fronts) {
    y = addIssue(front, 0, y, expandedFronts.has(front.issue.id)) + FRONT_GAP;
  }
  for (const node of nodes) {
    if (node.kind !== 'front' && node.kind !== 'item') node.x = (deepest + 1) * COLUMN_WIDTH;
  }

  return {
    nodes,
    edges: [...edges, ...blockEdges(shownIssues)],
    closedFronts: branches.filter((branch) => branch.closed).length,
  };
}
