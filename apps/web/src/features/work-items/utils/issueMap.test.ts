import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { StateType } from '@/lib/api/endpoints/columns';
import type { CustomField } from '@/lib/api/endpoints/customFields';
import type { BoardIssue } from '@/lib/api/endpoints/issues';
import type { ProjectDetail } from '@/lib/api/endpoints/projects';
import { mergeProjects } from '@/utils/mergedProjects';
import type { Sort } from '@/utils/viewTypes';
import { buildIssueMap, type MapNode } from './issueMap';

const TODO = 1;
const DONE = 2;
const CANCELED = 3;
const WAITING_SELECT = 10;
const QUESTION = 11;
const WAITING_TEXT = 12;
const SESSIONS = 13;

const columns = (
  [
    // The names say nothing about the state: only the state type does.
    [TODO, 'Done soon', 'started'],
    [DONE, 'Shipped', 'completed'],
    [CANCELED, 'Dropped', 'canceled'],
  ] as [number, string, StateType][]
).map(([id, name, stateType]) => ({ id, name, stateType, color: '#888888', position: id }));

const field = (id: number, name: string, fieldType: string, options: string[] = []) =>
  ({
    id,
    name,
    fieldType,
    options: options.map((value, index) => ({ id: index + 1, value })),
  }) as unknown as CustomField;

const customFields = [
  field(WAITING_SELECT, 'WAITING ON', 'select', ['Ada Example', 'Bob Example']),
  field(QUESTION, 'Pergunta', 'text'),
  field(WAITING_TEXT, 'esperando', 'text'),
  field(SESSIONS, 'Sessions', 'text'),
];

const viewer = { name: 'Ada Example', username: 'ada' };

const issue = (id: number, patch: Partial<BoardIssue> = {}): BoardIssue =>
  ({
    id,
    projectId: 1,
    identifier: `DEMO-${id}`,
    title: `Issue ${id}`,
    columnId: TODO,
    parentId: null,
    position: id,
    links: [],
    checklists: [],
    fieldValues: [],
    ...patch,
  }) as BoardIssue;

const waitingOn = (value: string) => ({
  fieldValues: [{ fieldId: WAITING_TEXT, value, valueEnd: null, optionIds: [] }],
});

const IDLE = 'main | idle | 2026-01-01T09:00:00Z | demo-laptop | | |';
const RUNNING =
  'implement | running | 2026-01-01T10:00:00Z | demo-laptop | demo-shop | feat/demo-cart |';
const inSessions = (...lines: string[]) => ({
  fieldId: SESSIONS,
  value: lines.join('\n'),
  valueEnd: null,
  optionIds: [],
});

const checklist = (...done: boolean[]) => ({
  id: 1,
  title: 'Evidence',
  position: 0,
  items: done.map((isDone, index) => ({
    id: index,
    content: `Step ${index + 1}`,
    done: isDone,
    position: index,
  })),
});

const project = (issues: BoardIssue[], flags: object = {}): ProjectDetail =>
  ({
    project: {
      id: 1,
      key: 'DEMO',
      name: 'Demo',
      subtasksEnabled: true,
      checklistsEnabled: true,
      availableFeatures: [],
      ...flags,
    },
    columns,
    customFields,
    issues,
    assignees: [],
    issueTypes: [],
    labels: [],
    labelGroups: [],
    plannedCycles: [],
    permissions: {},
    viewer: { role: 'member' },
  }) as unknown as ProjectDetail;

const build = (issues: BoardIssue[], options: Partial<Parameters<typeof buildIssueMap>[0]> = {}) =>
  buildIssueMap({
    project: project(issues),
    allIssues: issues,
    sort: { field: 'manual', dir: 'asc' },
    viewer,
    agendas: new Map(),
    expandedFronts: new Set(),
    hiddenFronts: new Set(),
    showClosedFronts: false,
    readOnly: false,
    ...options,
  });

const fronts = (nodes: MapNode[]) =>
  nodes.filter((node) => node.kind === 'front').map((node) => node.issueId);
const byId = (nodes: MapNode[], id: string) => {
  const node = nodes.find((each) => each.id === id);
  assert.ok(node, `no node ${id}`);
  return node;
};
const frontOf = (nodes: MapNode[], issueId: number) => {
  const node = byId(nodes, `issue:${issueId}`);
  assert.ok(node.kind === 'front');
  return node;
};

function assertNoOverlap(nodes: MapNode[]) {
  for (const a of nodes) {
    for (const b of nodes) {
      if (a === b || a.x !== b.x) continue;
      assert.ok(a.y + a.height <= b.y || b.y + b.height <= a.y, `${a.id} overlaps ${b.id}`);
    }
  }
}

describe('buildIssueMap', () => {
  it('puts fronts, subtasks by depth and details in columns from left to right', () => {
    const { nodes, edges } = build([
      issue(1, { checklists: [checklist(true)], ...waitingOn('Bob Example') }),
      issue(2, { parentId: 1, checklists: [checklist(false)] }),
      issue(3, { parentId: 2 }),
      issue(4),
    ]);
    const x = (id: string) => byId(nodes, id).x;
    assert.equal(byId(nodes, 'issue:2').kind, 'item');
    assert.equal(x('issue:1'), x('issue:4'));
    assert.ok(x('issue:1') < x('issue:2'));
    assert.ok(x('issue:2') < x('issue:3'));
    assert.ok(x('issue:3') < x('proof:1'));
    assert.equal(x('proof:1'), x('waiting:1'));
    assert.equal(x('proof:1'), x('proof:2'));
    assertNoOverlap(nodes);
    assert.deepEqual(
      edges.filter((edge) => edge.kind === 'contains').map((edge) => [edge.source, edge.target]),
      [
        ['issue:1', 'issue:2'],
        ['issue:2', 'issue:3'],
      ],
    );
    assert.equal(new Set(edges.map((edge) => edge.id)).size, edges.length);
  });

  it('says how far an issue is: by its status line, else by its proof, else not at all', () => {
    const { nodes } = build([
      issue(1, { statusPercent: 0, checklists: [checklist(true)] }),
      issue(2, { parentId: 1, statusPercent: 94 }),
      issue(3, { parentId: 1, statusPercent: null, checklists: [checklist(true, true, false)] }),
      issue(4, { statusPercent: null }),
    ]);
    const percent = (id: number) => {
      const node = byId(nodes, `issue:${id}`);
      assert.ok(node.kind === 'front' || node.kind === 'item');
      return node.percent;
    };
    assert.deepEqual([1, 2, 3, 4].map(percent), [0, 94, 66, null]);
  });

  it('tells the declared percentage from the proven one only when they differ', () => {
    const half = [checklist(true, false)];
    const issues = [
      issue(1, { statusPercent: 90, checklists: half }),
      issue(2, { statusPercent: 50, checklists: half }),
      issue(3, { statusPercent: 90 }),
      issue(4, { checklists: half }),
      issue(5, { statusPercent: 0, checklists: [checklist(true)] }),
      issue(6, { statusPercent: 50, checklists: [checklist(false)] }),
      issue(7, { statusPercent: 67, checklists: [checklist(true, true, false)] }),
      issue(8, {
        statusPercent: 100,
        checklists: [checklist(...Array.from({ length: 200 }, (_, n) => n > 0))],
      }),
    ];
    const { nodes } = build(issues);
    assert.deepEqual(
      issues.map(({ id }) => [frontOf(nodes, id).percent, frontOf(nodes, id).provenPercent]),
      [
        [90, 50],
        [50, null],
        [90, null],
        [50, null],
        [0, 100],
        [50, 0],
        [67, null],
        [100, 99],
      ],
    );
    assert.ok(frontOf(nodes, 1).height > frontOf(nodes, 2).height);
    assert.equal(frontOf(nodes, 2).height, frontOf(nodes, 3).height);
    assertNoOverlap(nodes);
  });

  it('gives a front and an item room for their goal, and leaves it out of a public map', () => {
    const issues = (goal?: string | null) => [
      issue(1, { goal }),
      issue(2, { parentId: 1, goal }),
      issue(3, { parentId: 1, goal }),
      issue(4, { goal }),
    ];
    const plain = build(issues()).nodes;
    assert.deepEqual(
      build(issues(null)).nodes.map(({ height }) => height),
      plain.map(({ height }) => height),
    );
    const { nodes } = build(issues('Ship the shop'));
    for (const id of ['issue:1', 'issue:2']) {
      const node = byId(nodes, id);
      assert.ok(node.kind === 'front' || node.kind === 'item');
      assert.equal(node.goal, 'Ship the shop');
      assert.ok(node.height > byId(plain, id).height);
    }
    assertNoOverlap(nodes);

    const publicMap = build(issues('Ship the shop'), { readOnly: true }).nodes;
    assert.equal(frontOf(publicMap, 1).goal, null);
    assert.deepEqual(
      publicMap.map(({ height }) => height),
      plain.map(({ height }) => height),
    );
  });

  it('gives each session a card and an arrow from its issue, clear of every other card', () => {
    const { nodes, edges } = build([
      issue(1, {
        checklists: [checklist(true, true)],
        fieldValues: [...waitingOn('Ada Example').fieldValues, inSessions(IDLE, RUNNING, RUNNING)],
      }),
      issue(2, { parentId: 1, fieldValues: [inSessions(RUNNING, IDLE)] }),
      issue(3, { parentId: 2, checklists: [checklist(false)] }),
      issue(4, { fieldValues: [inSessions(IDLE)] }),
    ]);
    const ids = ['session:1:0', 'session:1:1', 'session:1:2', 'session:2:0', 'session:2:1'];
    ids.push('session:4:0');
    assert.deepEqual(
      nodes.filter((node) => node.kind === 'session').map((node) => node.id),
      ids,
    );
    assert.deepEqual(
      edges.filter((edge) => edge.kind === 'session').map((edge) => [edge.source, edge.target]),
      ids.map((id) => [`issue:${id.split(':')[1]}`, id]),
    );
    assert.equal(byId(nodes, 'session:1:0').x, byId(nodes, 'proof:1').x);
    assert.ok(byId(nodes, 'session:1:0').height < byId(nodes, 'session:1:1').height);
    assertNoOverlap(nodes);
  });

  it('gives a closed issue no session, and leaves the fronts in their order', () => {
    const issues = [
      issue(1),
      issue(2, waitingOn('Bob Example')),
      issue(3, { fieldValues: [inSessions(RUNNING)] }),
      issue(4, { columnId: DONE, fieldValues: [inSessions(RUNNING)] }),
      issue(5, { columnId: CANCELED, fieldValues: [inSessions(RUNNING)] }),
    ];
    const { nodes } = build(issues, { showClosedFronts: true });
    assert.deepEqual(fronts(nodes), [1, 2, 3, 4, 5]);
    assert.deepEqual(
      nodes.filter((node) => node.kind === 'session').map((node) => node.issueId),
      [3],
    );
  });

  it('keeps each card in its place when it waits, is answered or changes status', () => {
    const issues = (four: Partial<BoardIssue> = {}, five: Partial<BoardIssue> = {}) => [
      issue(1),
      issue(3),
      issue(4, four),
      issue(5, { parentId: 4, ...five }),
      issue(6, { parentId: 4 }),
    ];
    const order = (list: BoardIssue[], sort: Sort = { field: 'manual', dir: 'asc' }) =>
      build(list, { sort }).nodes.flatMap((node) =>
        node.kind === 'front' || node.kind === 'item' ? [node.issueId] : [],
      );
    const steady = [1, 3, 4, 5, 6];
    assert.deepEqual(order(issues()), steady);
    assert.deepEqual(order(issues(waitingOn('Ada Example'))), steady);
    assert.deepEqual(order(issues({}, waitingOn('Ada Example'))), steady);
    assert.deepEqual(order(issues({}, { ...waitingOn('Ada Example'), answered: true })), steady);
    // The API gives the issues by status, so one that moved comes at another place.
    assert.deepEqual(order(issues().reverse()), steady);
    assert.deepEqual(order(issues(), { field: 'title', dir: 'desc' }), [4, 6, 5, 3, 1]);
  });

  it('leaves out the hidden fronts with all under them, and says what they are', () => {
    const issues = [
      issue(1),
      issue(2),
      issue(3, { parentId: 2, checklists: [checklist(true)], ...waitingOn('Ada Example') }),
      issue(4, { columnId: DONE }),
    ];
    const { nodes, edges, frontChoices, closedFronts, watched } = build(issues, {
      hiddenFronts: new Set(['2', '99']),
    });
    assert.deepEqual([...new Set(nodes.map((node) => node.issueId))], [1]);
    assert.equal(byId(nodes, 'issue:1').y, 0);
    assert.deepEqual(edges, []);
    assert.equal(closedFronts, 1);
    assert.deepEqual(
      watched.map(({ id }) => id),
      [3],
    );
    assert.deepEqual(
      frontChoices.map((front) => [front.issue.id, front.hidden, front.waitsOnViewer]),
      [
        [1, false, false],
        [2, true, true],
      ],
    );
  });

  it('keeps the last column in its place when the deepest subtask closes', () => {
    const x = (columnId?: number) => {
      const deepest = issue(4, { parentId: 3, ...(columnId ? { columnId } : {}) });
      const list = [
        issue(1, waitingOn('Ada Example')),
        issue(2),
        issue(3, { parentId: 2 }),
        deepest,
      ];
      return byId(build(list).nodes, 'waiting:1').x;
    };
    assert.equal(x(DONE), x());
  });

  it('tells a wait on the viewer, by name or username, from a wait on someone else', () => {
    const { nodes } = build([
      issue(1, waitingOn(' ada example ')),
      issue(2, waitingOn('ADA')),
      issue(3, waitingOn('Bob Example')),
      issue(4, waitingOn('  ')),
      issue(5),
    ]);
    assert.equal(byId(nodes, 'waiting:1').kind, 'waitingOnYou');
    assert.equal(byId(nodes, 'waiting:2').kind, 'waitingOnYou');
    assert.equal(byId(nodes, 'waiting:3').kind, 'waiting');
    assert.equal(nodes.filter((node) => node.id.startsWith('waiting:')).length, 3);
    const signedOut = build([issue(1, waitingOn('Ada Example'))], { viewer: null });
    assert.equal(byId(signedOut.nodes, 'waiting:1').kind, 'waiting');
  });

  it('lets an answered question wait on someone else, until the agent writes again', () => {
    const asked = (answered: boolean) => [
      issue(1),
      issue(2, waitingOn('Bob Example')),
      issue(3, { ...waitingOn('Ada Example'), answered }),
      issue(4, waitingOn('Ada Example')),
    ];
    const editable = (issues: BoardIssue[]) => ({
      ...project(issues),
      permissions: { work_items: { edit: true } } as ProjectDetail['permissions'],
    });
    const { nodes, edges } = build(asked(true), { project: editable(asked(true)) });
    const node = byId(nodes, 'waiting:3');
    assert.ok(node.kind === 'waiting');
    assert.equal(node.answered, true);
    assert.equal(node.canAnswer, true);
    assert.equal(node.height, byId(nodes, 'waiting:4').height);
    const publicNode = byId(
      build(asked(true), { project: editable(asked(true)), readOnly: true }).nodes,
      'waiting:3',
    );
    assert.ok(publicNode.kind === 'waiting' && !publicNode.canAnswer);
    assert.ok(publicNode.height < node.height);
    assertNoOverlap(nodes);
    assert.equal(edges.find(({ id }) => id === 'waiting:3')?.kind, 'waiting');
    assert.deepEqual(fronts(nodes), [1, 2, 3, 4]);

    const again = build(asked(false));
    assert.equal(byId(again.nodes, 'waiting:3').kind, 'waitingOnYou');
    assert.deepEqual(fronts(again.nodes), [1, 2, 3, 4]);
  });

  it('shows no answer on a wait on someone else, and no card without the field', () => {
    const issues = [
      issue(1, { ...waitingOn('Bob Example'), answered: true }),
      issue(2, { answered: true }),
    ];
    const permissions = { work_items: { edit: true } } as ProjectDetail['permissions'];
    const { nodes } = build(issues, { project: { ...project(issues), permissions } });
    const node = byId(nodes, 'waiting:1');
    assert.ok(node.kind === 'waiting');
    assert.equal(node.answered, false);
    assert.equal(node.canAnswer, false);
    assert.equal(nodes.filter(({ id }) => id.startsWith('waiting:')).length, 1);
  });

  it('reads the wait from a select field and the question beside it', () => {
    const { nodes } = build([
      issue(1, {
        fieldValues: [
          { fieldId: WAITING_SELECT, value: null, valueEnd: null, optionIds: [2] },
          { fieldId: QUESTION, value: 'Which region?', valueEnd: null, optionIds: [] },
        ],
      }),
    ]);
    const node = byId(nodes, 'waiting:1');
    assert.ok(node.kind === 'waiting');
    assert.equal(node.name, 'Bob Example');
    assert.equal(node.question, 'Which region?');
  });

  it('counts every checklist of an issue in one proof with at most three entries of each kind', () => {
    const { nodes } = build([
      issue(1, { checklists: [checklist(true, false, true), checklist(true, true)] }),
      issue(2, { checklists: [checklist()] }),
      issue(3),
    ]);
    const proofs = nodes.filter((node) => node.kind === 'proof');
    assert.equal(proofs.length, 1);
    assert.equal(proofs[0].done, 4);
    assert.equal(proofs[0].total, 5);
    assert.deepEqual(proofs[0].checked, ['Step 1', 'Step 3', 'Step 1']);
    assert.deepEqual(proofs[0].missing, ['Step 2']);
  });

  it('gives a proof room for its missing entries and their label, and none when all is done', () => {
    const { nodes } = build([
      issue(1, { checklists: [checklist(true, true)] }),
      issue(2, { checklists: [checklist(false)] }),
      issue(3, { checklists: [checklist(false, false, false, false, false)] }),
      issue(4, { checklists: [checklist(true, true, true, true, false, false, false, false)] }),
    ]);
    const proofs = [1, 2, 3, 4].map((id) => {
      const node = byId(nodes, `proof:${id}`);
      assert.ok(node.kind === 'proof');
      return node;
    });
    assert.deepEqual(
      proofs.map(({ checked, missing }) => [checked.length, missing.length]),
      [
        [2, 0],
        [0, 1],
        [0, 3],
        [3, 3],
      ],
    );
    // The label takes a line of its own.
    const [twoLines, ...others] = proofs.map(({ height }) => height);
    const line = (others[1] - others[0]) / 2;
    assert.ok(line > 0);
    assert.deepEqual(others, [twoLines, twoLines + 2 * line, twoLines + 5 * line]);
    assertNoOverlap(nodes);
  });

  it('draws a block once, from the blocker, and only between shown issues', () => {
    const { edges } = build([
      issue(1, {
        links: [
          { id: 1, relation: 'blocks', issueId: 2 },
          { id: 2, relation: 'blocks', issueId: 99 },
          { id: 3, relation: 'relates', issueId: 3 },
        ],
      }),
      issue(2, { links: [{ id: 1, relation: 'blocked_by', issueId: 1 }] }),
      issue(3, { links: [{ id: 4, relation: 'blocked_by', issueId: 2 }] }),
    ]);
    assert.deepEqual(
      edges.map((edge) => [edge.kind, edge.source, edge.target]),
      [
        ['blocks', 'issue:1', 'issue:2'],
        ['blocks', 'issue:2', 'issue:3'],
      ],
    );
  });

  it('runs a block beside a column, and between columns on the sides that face each other', () => {
    const { edges } = build([
      issue(1, { links: [{ id: 1, relation: 'blocks', issueId: 2 }] }),
      issue(2, { links: [{ id: 2, relation: 'blocks', issueId: 4 }] }),
      issue(3),
      issue(4, { parentId: 3, links: [{ id: 3, relation: 'blocks', issueId: 1 }] }),
    ]);
    const sides = (id: string) => {
      const edge = edges.find((each) => each.id === id);
      return [edge?.sourceSide, edge?.targetSide];
    };
    assert.deepEqual(sides('blocks:1-2'), ['right', 'right']);
    assert.deepEqual(sides('blocks:2-4'), ['right', 'left']);
    assert.deepEqual(sides('blocks:4-1'), ['left', 'right']);
    assert.deepEqual(sides('contains:4'), ['right', 'left']);
  });

  it('puts a blocker ahead of the siblings it blocks and keeps the order elsewhere', () => {
    const { nodes } = build([
      issue(1),
      issue(2, { parentId: 1 }),
      issue(3, { parentId: 1, links: [{ id: 1, relation: 'blocked_by', issueId: 5 }] }),
      issue(4, { parentId: 1 }),
      issue(5, { parentId: 1, links: [{ id: 2, relation: 'blocked_by', issueId: 6 }] }),
      issue(6, { parentId: 1 }),
    ]);
    assert.deepEqual(
      nodes.map((node) => node.issueId),
      [1, 2, 6, 5, 3, 4],
    );
  });

  it('keeps every sibling of a loop of blocks', () => {
    const { nodes, edges } = build([
      issue(1),
      issue(2, { parentId: 1, links: [{ id: 1, relation: 'blocks', issueId: 3 }] }),
      issue(3, { parentId: 1, links: [{ id: 2, relation: 'blocks', issueId: 4 }] }),
      issue(4, { parentId: 1, links: [{ id: 3, relation: 'blocks', issueId: 2 }] }),
      issue(5, { parentId: 1 }),
    ]);
    assert.deepEqual(nodes.map((node) => node.issueId).sort(), [1, 2, 3, 4, 5]);
    assert.equal(nodes.at(-1)?.issueId, 5);
    assert.equal(edges.filter((edge) => edge.kind === 'blocks').length, 3);
  });

  it('gives a front room for the closed count only when it has one', () => {
    const { nodes } = build([issue(1), issue(2), issue(3, { parentId: 2, columnId: DONE })]);
    assert.ok(frontOf(nodes, 1).height < frontOf(nodes, 2).height);
  });

  it('puts the agenda after the sessions, with room for three lines at most', () => {
    const entries = (count: number) =>
      Array.from({ length: count }, (_, index) => ({
        time: `2026-01-02T0${index}:00:00Z`,
        text: `Step ${index}`,
        scheduleOf: null,
      }));
    const issues = [
      issue(1, { fieldValues: [inSessions(IDLE, RUNNING)] }),
      issue(2, { parentId: 1 }),
      issue(3),
    ];
    const { nodes, edges } = build(issues, {
      agendas: new Map([
        [1, entries(5)],
        [2, entries(3)],
        [3, entries(1)],
      ]),
    });
    const agendaOf = (id: number) => {
      const node = byId(nodes, `agenda:${id}`);
      assert.ok(node.kind === 'agenda');
      return node;
    };
    assert.deepEqual(agendaOf(1).entries, entries(3));
    assert.deepEqual(
      [1, 2, 3].map((id) => agendaOf(id).leftOut),
      [2, 0, 0],
    );
    const session = byId(nodes, 'session:1:1');
    assert.equal(agendaOf(1).x, session.x);
    assert.ok(agendaOf(1).y >= session.y + session.height);
    assert.equal(agendaOf(3).y, byId(nodes, 'issue:3').y);
    assert.equal(agendaOf(1).height, agendaOf(2).height);
    assert.ok(agendaOf(3).height < agendaOf(2).height);
    assertNoOverlap(nodes);
    assert.deepEqual(
      edges.filter(({ kind }) => kind === 'agenda').map(({ source, target }) => [source, target]),
      [1, 2, 3].map((id) => [`issue:${id}`, `agenda:${id}`]),
    );
  });

  it('gives a front that can be paused room for the button, beside the closed count or not', () => {
    const issues = [issue(1), issue(2), issue(3, { parentId: 2, columnId: DONE })];
    const paused = [{ fieldId: 20, value: true, valueEnd: null, optionIds: [] }];
    const heights = (canEdit: boolean, readOnly = false) => {
      const own = {
        ...project(issues.map((each) => ({ ...each, fieldValues: paused }))),
        customFields: [field(20, 'Paused', 'boolean')],
        permissions: { work_items: { edit: canEdit } },
      } as unknown as ProjectDetail;
      const { nodes } = build(own.issues, { project: own, readOnly });
      return [1, 2].map((id) => {
        const { pause, height } = frontOf(nodes, id);
        assert.equal(pause?.paused, readOnly ? undefined : true);
        return height;
      });
    };
    const [plain, withCount] = heights(false);
    assert.deepEqual(heights(true, true), [plain, withCount]);
    const [button, both] = heights(true);
    assert.ok(button > plain);
    assert.equal(both - button, withCount - plain);
  });

  it('gives each control of a front a row of its own', () => {
    const height = (values: object, canEdit = true) => {
      const { asked = false, paused = false, line = '' } = values as Record<string, never>;
      const yesNo = (fieldId: number, value: boolean) => ({
        fieldId,
        value,
        valueEnd: null,
        optionIds: [],
      });
      const own = {
        ...project([
          issue(1, { fieldValues: [yesNo(20, paused), yesNo(21, asked), inSessions(line)] }),
        ]),
        customFields: [
          ...customFields,
          field(20, 'Paused', 'boolean'),
          field(21, 'Open session', 'boolean'),
        ],
        permissions: { work_items: { edit: canEdit } },
      } as unknown as ProjectDetail;
      return frontOf(build(own.issues, { project: own }).nodes, 1).height;
    };
    const plain = height({}, false);
    const row = height({}) - plain;
    assert.ok(row > 0);
    assert.equal(height({ asked: true }), plain + row);
    assert.equal(height({ asked: true }, false), plain + row);
    assert.equal(height({ line: IDLE }), plain + row, 'only the pause');
    assert.equal(height({ line: `${IDLE} https://claude.ai/code/demo` }), plain + 2 * row);
    assert.equal(height({ paused: true }), plain + 2 * row);
  });

  it('reads the main session of a front in its own project, on a board of several', () => {
    const own = (id: number, fieldId: number | null, canEdit: boolean) =>
      ({
        ...project([
          issue(id, {
            projectId: id,
            fieldValues: [{ fieldId: 21, value: id === 3, valueEnd: null, optionIds: [] }],
          }),
        ]),
        project: { ...project([]).project, id, ref: `demo.P${id}` },
        customFields: fieldId === null ? [] : [field(fieldId, 'Open session', 'boolean')],
        permissions: { work_items: { edit: canEdit } },
      }) as unknown as ProjectDetail;
    const merged = mergeProjects(
      [own(1, 20, true), own(2, 22, false), own(3, 21, false), own(4, null, true)],
      { id: 7, name: 'Board' },
    );
    assert.ok(merged);
    const { nodes } = build(merged.issues, { project: merged });
    assert.deepEqual(
      [1, 2, 3, 4].map((id) => frontOf(nodes, id).session),
      [
        { projectRef: 'demo.P1', fieldId: 20, state: 'none', link: null },
        null,
        { projectRef: 'demo.P3', fieldId: 21, state: 'opening', link: null },
        null,
      ],
    );
  });

  it('reads the pause of a front in its own project, on a board of several', () => {
    const pausable = (id: number, fieldId: number, canEdit: boolean) =>
      ({
        ...project([
          issue(id, {
            projectId: id,
            fieldValues: [{ fieldId, value: true, valueEnd: null, optionIds: [] }],
          }),
        ]),
        project: { ...project([]).project, id, ref: `demo.P${id}` },
        customFields: [field(fieldId, 'Paused', 'boolean')],
        permissions: { work_items: { edit: canEdit } },
      }) as unknown as ProjectDetail;
    const merged = mergeProjects([pausable(1, 20, true), pausable(2, 21, false)], {
      id: 7,
      name: 'Board',
    });
    assert.ok(merged);
    const { nodes } = build(merged.issues, { project: merged });
    assert.deepEqual(frontOf(nodes, 1).pause, {
      projectRef: 'demo.P1',
      fieldId: 20,
      paused: true,
      canEdit: true,
    });
    assert.deepEqual(frontOf(nodes, 2).pause, {
      projectRef: 'demo.P2',
      fieldId: 21,
      paused: true,
      canEdit: false,
    });
  });

  it('folds the closed subtasks into a count until the front is expanded', () => {
    const issues = [
      issue(1),
      issue(2, { parentId: 1, columnId: DONE }),
      issue(3, { parentId: 1, columnId: CANCELED }),
      issue(4, { parentId: 1 }),
      // Closed, but an open subtask hangs from it.
      issue(5, { parentId: 1, columnId: DONE }),
      issue(6, { parentId: 5 }),
    ];
    const ids = (nodes: MapNode[]) => nodes.map((node) => node.issueId);
    const folded = build(issues).nodes;
    assert.deepEqual(ids(folded), [1, 4, 5, 6]);
    assert.equal(frontOf(folded, 1).closedCount, 2);
    assert.deepEqual(frontOf(folded, 1).progress, { done: 2, total: 3 });
    const expanded = build(issues, { expandedFronts: new Set([1]) }).nodes;
    assert.deepEqual(ids(expanded), [1, 2, 3, 4, 5, 6]);
    assert.equal(frontOf(expanded, 1).closedCount, 2);
  });

  it('leaves out closed fronts until asked, and a closed issue waits on no one', () => {
    const issues = [
      issue(1),
      issue(2, { columnId: DONE, ...waitingOn('Ada Example') }),
      issue(3, { columnId: CANCELED }),
    ];
    const open = build(issues);
    assert.deepEqual(fronts(open.nodes), [1]);
    assert.equal(open.closedFronts, 2);
    const all = build(issues, { showClosedFronts: true }).nodes;
    assert.deepEqual(fronts(all), [1, 2, 3]);
    assert.equal(all.length, 3);
  });

  it('keeps a closed front that holds an open subtask, and does not count it as closed', () => {
    const issues = [
      issue(1, { columnId: DONE }),
      issue(2, { parentId: 1, columnId: DONE }),
      issue(3, { parentId: 2 }),
      issue(4, { columnId: CANCELED }),
      issue(5, { parentId: 4, columnId: DONE }),
    ];
    const { nodes, closedFronts } = build(issues);
    assert.deepEqual(
      nodes.map((node) => node.issueId),
      [1, 2, 3],
    );
    assert.equal(closedFronts, 1);
  });

  it('makes a subtask whose parent is filtered out a front', () => {
    const child = issue(2, { parentId: 1 });
    const { nodes, edges } = build([child], { allIssues: [issue(1), child] });
    assert.deepEqual(fronts(nodes), [2]);
    assert.deepEqual(edges, []);
  });

  it('counts the progress of a front over the unfiltered subtasks', () => {
    const front = issue(1);
    const done = issue(2, { parentId: 1, columnId: DONE });
    const { nodes } = build([front], { allIssues: [front, done] });
    assert.deepEqual(frontOf(nodes, 1).progress, { done: 1, total: 1 });
    assert.equal(frontOf(nodes, 1).closedCount, 0);
  });

  it('places every issue of a parent loop once', () => {
    const { nodes, edges } = build([
      issue(1, { parentId: 2 }),
      issue(2, { parentId: 3 }),
      issue(3, { parentId: 1 }),
      issue(4, { parentId: 4 }),
      issue(5),
    ]);
    assert.deepEqual(nodes.map((node) => node.issueId).sort(), [1, 2, 3, 4, 5]);
    assert.deepEqual(fronts(nodes), [5, 1, 4]);
    assert.equal(edges.length, 2);
  });

  it('leaves out the hierarchy and the proofs of sections the project turned off', () => {
    const issues = [issue(1), issue(2, { parentId: 1, checklists: [checklist(true)] })];
    const { nodes } = build(issues, {
      project: project(issues, { subtasksEnabled: false, checklistsEnabled: false }),
    });
    assert.deepEqual(fronts(nodes), [1, 2]);
    assert.equal(nodes.length, 2);
  });

  it('names the project of a front and reads its fields on a board of several projects', () => {
    const one = project([issue(1)]);
    const other = {
      ...project([issue(2, { projectId: 2, ...waitingOn('ada') })], { id: 2, name: 'Other' }),
    };
    const merged = mergeProjects([one, other], { id: 7, name: 'Board' });
    assert.ok(merged);
    const { nodes } = build(merged.issues, { project: merged });
    assert.deepEqual(fronts(nodes), [1, 2]);
    assert.equal(frontOf(nodes, 2).projectName, 'Other');
    assert.equal(frontOf(build([issue(1)]).nodes, 1).projectName, null);
  });
});
