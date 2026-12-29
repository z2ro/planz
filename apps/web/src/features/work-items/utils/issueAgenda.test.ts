import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { AgentSchedule } from '@/lib/api/endpoints/agentSchedules';
import type { BoardIssue } from '@/lib/api/endpoints/issues';
import type { ProjectDetail } from '@/lib/api/endpoints/projects';
import { mergeProjects } from '@/utils/mergedProjects';
import { issueAgendas } from './issueAgenda';

const NOW = Date.parse('2026-01-01T09:00:00Z');
const NEXT = '2026-01-05T09:00:00.000Z';
const DAILY = '0 9 * * *';
const ONE_DAY = '0 9 5 1 *';

const issue = (number: number, patch: object = {}) =>
  ({
    id: number,
    projectId: 1,
    identifier: `ABC-${number}`,
    columnId: 1,
    parentId: null,
    fieldValues: [],
    ...patch,
  }) as unknown as BoardIssue;

const wakeUps = (...lines: string[]) => ({
  fieldValues: [{ fieldId: 5, value: lines.join('\n'), valueEnd: null, optionIds: [] }],
});

const project = (issues: BoardIssue[], own: object = {}) =>
  ({
    project: { id: 1, key: 'ABC', ref: 'team.ABC', availableFeatures: [], ...own },
    columns: [
      { id: 1, stateType: 'started' },
      { id: 2, stateType: 'completed' },
    ],
    customFields: [{ id: 5, name: 'Sessions', fieldType: 'text', options: [] }],
    issues,
    assignees: [],
    issueTypes: [],
    labels: [],
    labelGroups: [],
    plannedCycles: [],
    permissions: {},
    viewer: { role: 'member' },
  }) as unknown as ProjectDetail;

const schedule = (patch: Partial<AgentSchedule>) =>
  ({
    id: 1,
    projectId: 1,
    name: 'ABC-13: read the metrics',
    type: 'cron',
    prompt: '',
    cron: DAILY,
    status: 'active',
    supported: true,
    nextRunAt: NEXT,
    ...patch,
  }) as AgentSchedule;

const ISSUES = [issue(13), issue(131), issue(7)];
const cardsOf = (patch: Partial<AgentSchedule>, board = project(ISSUES)) => [
  ...issueAgendas(board, [schedule(patch)], NOW).keys(),
];

describe('issueAgendas', () => {
  it('gives a schedule to the first issue its name cites, as a whole word', () => {
    for (const [name, ids] of [
      ['ABC-13: read the metrics', [13]],
      ['Read (ABC-131)', [131]],
      ['ABC-7 after ABC-13', [7]],
      ['XYZ-7, then ABC-13', [13]],
      ['ABC-1312', []],
      ['XABC-13', []],
      ['abc-13', []],
      ['Daily summary', []],
    ] as const)
      assert.deepEqual(cardsOf({ name }), ids, name);
    assert.deepEqual(issueAgendas(project(ISSUES), [schedule({})], NOW).get(13), [
      { time: NEXT, text: 'ABC-13: read the metrics', scheduleOf: 'team.ABC' },
    ]);
  });

  it('goes by the task only for a cron of one day, and never past an issue in the name', () => {
    const prompt = 'Write on ABC-13, not on ABC-7';
    const inTask = (cron: string, name = 'Look again') => cardsOf({ name, prompt, cron });
    assert.deepEqual(inTask(ONE_DAY), [13]);
    assert.deepEqual(inTask('0 0 9 5 1 *'), [13], 'with seconds');
    for (const cron of [
      DAILY,
      '0 9 5 * *',
      '0 9 * 1 *',
      '0 9 5,6 1 *',
      '0 9 5-7 1 *',
      '0 9 */5 1 *',
    ])
      assert.deepEqual(inTask(cron), [], cron);
    assert.deepEqual(inTask(ONE_DAY, 'ABC-7: look again'), [7]);
    assert.deepEqual(inTask(ONE_DAY, 'ABC-99: look again'), [], 'an issue that is not here');
  });

  it('leaves out a schedule that will not run, or whose time is over', () => {
    assert.deepEqual(cardsOf({}), [13]);
    for (const patch of [
      { status: 'paused' },
      { supported: false },
      { type: 'status' },
      { nextRunAt: null },
      { nextRunAt: new Date(NOW).toISOString() },
    ] as Partial<AgentSchedule>[])
      assert.deepEqual(cardsOf(patch), [], JSON.stringify(patch));
  });

  it('sorts wake-ups and schedules by time, and leaves out what is over', () => {
    const lines = wakeUps(
      'later | 2026-01-06T09:00:00Z | Last',
      'later | 2026-01-01T08:59:59Z | Over',
      'later | 2026-01-02T09:00:00+00:00 |',
    );
    const agendas = issueAgendas(project([issue(13, lines), issue(7)]), [schedule({})], NOW);
    assert.deepEqual([...agendas.keys()], [13]);
    assert.deepEqual(
      agendas.get(13)?.map(({ text, scheduleOf }) => [text, scheduleOf]),
      [
        ['', null],
        ['ABC-13: read the metrics', 'team.ABC'],
        ['Last', null],
      ],
    );
  });

  it('gives a closed issue none', () => {
    const closed = issue(13, { columnId: 2, ...wakeUps('later | 2026-01-06T09:00:00Z | Last') });
    assert.deepEqual(cardsOf({}, project([closed])), []);
  });

  it('gives each schedule to the issue of its own project, also when the keys are the same', () => {
    const board = mergeProjects(
      [
        project([issue(13)]),
        project([issue(213, { projectId: 2, identifier: 'ABC-13' })], { id: 2, ref: 'other.ABC' }),
        project([issue(313, { projectId: 3, identifier: 'XYZ-13' })], {
          id: 3,
          key: 'XYZ',
          ref: 'team.XYZ',
        }),
      ],
      { id: 7, name: 'Board' },
    );
    assert.ok(board);
    assert.deepEqual(cardsOf({ projectId: 1 }, board), [13]);
    assert.deepEqual(
      [...issueAgendas(board, [schedule({ projectId: 2 })], NOW)],
      [[213, [{ time: NEXT, text: 'ABC-13: read the metrics', scheduleOf: 'other.ABC' }]]],
    );
    assert.deepEqual(cardsOf({ projectId: 3 }, board), [], 'cites an issue of another project');
    assert.deepEqual(cardsOf({ projectId: 3, name: 'ABC-13 and XYZ-13' }, board), [313]);
    assert.deepEqual(cardsOf({ projectId: 4 }, board), []);
  });
});
