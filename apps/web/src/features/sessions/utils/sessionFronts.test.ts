import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { BoardIssue } from '@/lib/api/endpoints/issues';
import type { EndedSession } from '@/utils/sessionTalk';
import { demoProject } from '../../../../test/sessionTalk';
import { endedRows, sessionFronts } from './sessionFronts';

const SINCE = '2026-01-01T09:00:00Z';
const line = (kind: string, state: string, key: string) =>
  `${kind} | ${state} | ${SINCE} | demo-laptop | demo-shop | feat/demo | | ${key}`;

const issue = (id: number, lines: string[] = [], patch: object = {}) =>
  ({
    id,
    projectId: 1,
    identifier: `DEMO-${id}`,
    title: `Issue ${id}`,
    columnId: 1,
    parentId: null,
    fieldValues: [{ fieldId: 5, value: lines.join('\n'), valueEnd: null, optionIds: [] }],
    ...patch,
  }) as unknown as BoardIssue;

const fields = [
  { id: 5, name: 'Sessions', fieldType: 'text', issueTypeId: null, options: [] },
  { id: 6, name: 'Waiting on', fieldType: 'text', issueTypeId: null, options: [] },
];
const project = (issues: BoardIssue[], patch: object = {}) =>
  demoProject({ issues, customFields: fields, ...patch });
const viewer = { name: 'Ada Example', username: 'ada' };
const waitsOn = (name: string) => ({
  fieldValues: [
    { fieldId: 5, value: line('main', 'idle', 'w'), valueEnd: null, optionIds: [] },
    { fieldId: 6, value: name, valueEnd: null, optionIds: [] },
  ],
});

const shape = (issues: BoardIssue[]) =>
  sessionFronts([project(issues)], viewer).map((front) => [
    front.issue.id,
    front.rows.map((row) => `${row.session.key}@${row.card}`),
  ]);

describe('sessionFronts', () => {
  it('puts the main session first, then the workers that run, then those that wait', () => {
    assert.deepEqual(
      shape([
        issue(2, [line('review', 'idle', 'c'), line('implement', 'queued', 'b')], { parentId: 1 }),
        issue(1, [line('implement', 'running', 'a'), line('main', 'idle', 'm')]),
        issue(3, [line('review', 'running', 'd')], { parentId: 2 }),
      ]),
      [[1, ['m@DEMO-1', 'a@DEMO-1', 'd@DEMO-3', 'b@DEMO-2', 'c@DEMO-2']]],
    );
  });

  it('has a front of which only a subtask has a session, and none without a session', () => {
    assert.deepEqual(
      shape([
        issue(1),
        issue(2, [], { parentId: 1 }),
        issue(4),
        issue(3, [line('implement', 'running', 'a')], { parentId: 2 }),
      ]),
      [[1, ['a@DEMO-3']]],
    );
  });

  it('leaves out a closed front, and an issue whose parent is not on the board', () => {
    const main = [line('main', 'idle', 'm')];
    assert.deepEqual(
      shape([
        issue(1, main, { columnId: 2 }),
        issue(2, main, { parentId: 1 }),
        issue(3, main, { parentId: 99 }),
      ]),
      [],
    );
  });

  it('keeps the fronts of each project with that project', () => {
    const other = project([issue(9, [line('main', 'idle', 'm')])], {
      project: { id: 2, ref: 'demo.OTHER' },
    });
    const fronts = sessionFronts([project([issue(1, [line('main', 'idle', 'm')])]), other], viewer);
    assert.deepEqual(
      fronts.map((front) => [front.project.project.ref, front.issue.id]),
      [
        ['demo.DEMO', 1],
        ['demo.OTHER', 9],
      ],
    );
  });

  it('marks a front that waits on the viewer, itself or below, until a person answered', () => {
    const waiting = (...issues: BoardIssue[]) => {
      const [front] = sessionFronts([project(issues)], viewer);
      return [front.waiting, front.watched];
    };
    const main = [line('main', 'idle', 'm')];
    assert.deepEqual(waiting(issue(1, [], waitsOn('ADA'))), [true, [1]]);
    assert.deepEqual(waiting(issue(1, main), issue(2, [], { ...waitsOn('ada'), parentId: 1 })), [
      true,
      [2],
    ]);
    assert.deepEqual(waiting(issue(1, [], { ...waitsOn('ada'), answered: true })), [false, [1]]);
    assert.deepEqual(waiting(issue(1, [], waitsOn('grace'))), [false, []]);
  });
});

describe('endedRows', () => {
  const ended = (key: string, patch: Partial<EndedSession> = {}): EndedSession => ({
    key,
    kind: 'implement',
    branch: 'feat/demo',
    since: SINCE,
    until: '2026-01-01T10:00:00Z',
    card: 'DEMO-2',
    result: 'done',
    verdict: null,
    items: [],
    ...patch,
  });
  const [front] = sessionFronts(
    [project([issue(1, [line('main', 'idle', 'm')]), issue(2, [], { parentId: 1, columnId: 2 })])],
    viewer,
  );

  it('keeps the order of the file, finds the card, and reads them from the file of the front', () => {
    const rows = endedRows(front, [ended('b', { card: 'DEMO-77' }), ended('a')]);
    assert.deepEqual(
      rows.map((row) => [row.session.key, row.card, row.issue?.id ?? null, row.fileId]),
      [
        ['b', 'DEMO-77', null, 1],
        ['a', 'DEMO-2', 2, 1],
      ],
    );
  });

  it('is empty without the part, and shows a session once', () => {
    assert.deepEqual(endedRows(front), []);
    const rows = endedRows(front, [ended('m'), ended('a', { result: 'failed' }), ended('a')]);
    assert.deepEqual(
      rows.map((row) => row.ended?.result),
      ['failed'],
    );
  });
});
