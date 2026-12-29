import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import { LOCALES } from '@/i18n/locales';
import type { BoardIssue } from '@/lib/api/endpoints/issues';
import type { ProjectDetail } from '@/lib/api/endpoints/projects';
import { buildIssueMap, CARD_WIDTH, COLUMN_GAP, type MapNode } from './issueMap';
import { toFlowEdges } from './mapFlow';

// The sizes the map is meant to have, apart from the constants of the code.
const HEAD_SIZE = 18;
const NAME_HEIGHT = 18;
const BLOCK_SHIFT = 20;

const WAITING = 1;
const SESSIONS = 2;

const text = (fieldId: number, value: string) => ({
  fieldId,
  value,
  valueEnd: null,
  optionIds: [],
});
const waitingOn = (name: string) => text(WAITING, name);
const sessions = (count: number) =>
  text(
    SESSIONS,
    Array(count).fill('main | idle | 2026-01-01T09:00:00Z | demo-laptop | | |').join('\n'),
  );
const proof = {
  checklists: [
    { id: 1, title: 'Evidence', position: 0, items: [{ id: 1, content: 'Step', done: false }] },
  ],
};
const blocks = (...ids: number[]) => ({
  links: ids.map((issueId) => ({ id: issueId, relation: 'blocks', issueId })),
});
const issue = (id: number, patch: object = {}) =>
  ({
    id,
    projectId: 1,
    title: `Issue ${id}`,
    columnId: 1,
    parentId: null,
    position: id,
    links: [],
    checklists: [],
    fieldValues: [],
    ...patch,
  }) as unknown as BoardIssue;

function layout(issues: BoardIssue[]) {
  const project = {
    project: { id: 1, name: 'Demo', subtasksEnabled: true, checklistsEnabled: true },
    columns: [{ id: 1, name: 'Todo', stateType: 'unstarted' }],
    customFields: [
      { id: WAITING, name: 'Waiting on', fieldType: 'text', options: [] },
      { id: SESSIONS, name: 'Sessions', fieldType: 'text', options: [] },
    ],
    issues,
  } as unknown as ProjectDetail;
  return buildIssueMap({
    project,
    allIssues: issues,
    sort: { field: 'manual', dir: 'asc' },
    viewer: { name: 'Ada Example' },
    agendas: new Map(
      issues
        .filter(({ fieldValues }) => fieldValues.length > 0)
        .map(({ id }) => [
          id,
          [{ time: '2026-01-02T09:00:00Z', text: 'Look at it', scheduleOf: null }],
        ]),
    ),
    expandedFronts: new Set(),
    hiddenFronts: new Set(),
    showClosedFronts: false,
    readOnly: true,
  });
}

function draw(issues: BoardIssue[]) {
  const { nodes, edges } = layout(issues);
  return { nodes, edges: toFlowEdges(nodes, edges) };
}

// Every kind of arrow, over three columns of issues, with blocks inside a column, forward and
// backward, next to it and across it.
function crowd(fronts: number): BoardIssue[] {
  return Array.from({ length: fronts }, (_, index) => {
    const first = index * 20 + 1;
    const at = (offset: number) => first + offset;
    return [
      issue(first, {
        ...proof,
        ...blocks(at(20), at(9), at(1)),
        fieldValues: [waitingOn(index % 2 ? 'Ada Example' : 'Bob Example'), sessions(4)],
      }),
      ...[1, 2, 3, 4, 5, 6, 7].map((offset) =>
        issue(at(offset), {
          parentId: first,
          ...(offset % 2 ? proof : {}),
          ...blocks(...[1, 2, 3, 4, 5, 6, 7].filter((other) => other !== offset).map(at)),
          fieldValues: offset % 3 ? [] : [sessions(3)],
        }),
      ),
      ...[8, 9, 10].map((offset) =>
        issue(at(offset), {
          parentId: at(3),
          ...blocks(at(offset - 1), at(offset + 1), first, at(1)),
          fieldValues: [waitingOn('Bob Example'), sessions(2)],
        }),
      ),
    ];
  }).flat();
}

// An estimate for a whole name at 12px and medium weight in the interface font. One character can
// be wider (`W` and `Ж` take 12px), but the longest name measures 110px, well under its estimate.
const cautiousWidth = (name: string) =>
  [...name].reduce((width, char) => width + (/[\p{sc=Han}\p{sc=Hangul}]/u.test(char) ? 13 : 9), 0);

function longestName(): number {
  const names = LOCALES.flatMap((locale) => {
    const read = (file: string) =>
      JSON.parse(
        readFileSync(
          new URL(`../../../../messages/${locale}/${file}.json`, import.meta.url),
          'utf8',
        ),
      );
    const { front: _, ...kinds } = read('workItems').map.kinds;
    return [...Object.values<string>(kinds), read('issueLinks').relations.blocks as string];
  });
  assert.equal(names.length, LOCALES.length * 7);
  return Math.max(...names.map(cautiousWidth));
}

const NAME_WIDTH = longestName();
const numbers = (path: string) => [...path.matchAll(/-?\d+(?:\.\d+)?/g)].map(Number);

function assertNamesAreClear({ nodes, edges }: ReturnType<typeof draw>) {
  const boxes = edges.map(({ id, data }) => ({
    id,
    left: data!.name.x - NAME_WIDTH / 2,
    right: data!.name.x + NAME_WIDTH / 2,
    top: data!.name.y - NAME_HEIGHT / 2,
    bottom: data!.name.y + NAME_HEIGHT / 2,
  }));
  const cards = nodes.map(({ id, x, y, height }) => ({
    id,
    left: x,
    right: x + CARD_WIDTH,
    top: y,
    bottom: y + height,
  }));
  boxes.forEach((box, index) => {
    for (const other of [...boxes.slice(index + 1), ...cards]) {
      const apart =
        box.right <= other.left ||
        other.right <= box.left ||
        box.bottom <= other.top ||
        other.bottom <= box.top;
      assert.ok(apart, `the name of ${box.id} lies on ${other.id}`);
    }
  });
}

describe('the arrows of the map', () => {
  it('gives each kind its color and its line', () => {
    const { edges } = draw(crowd(2));
    const styles = Object.fromEntries(
      edges.map(({ data, style }) => [
        data!.kind,
        [style?.stroke, style?.strokeWidth, style?.strokeDasharray],
      ]),
    );
    assert.deepEqual(styles, {
      contains: ['var(--map-front)', 2, undefined],
      blocks: ['var(--destructive-text)', 2, undefined],
      proof: ['var(--map-proof)', 2, '6 5'],
      waiting: ['var(--warning)', 2, '6 5'],
      waitingOnYou: ['var(--warning)', 2, '6 5'],
      session: ['var(--map-session)', 2, '6 5'],
      agenda: ['var(--map-agenda)', 2, '6 5'],
    });
  });

  it('ends each head on the edge of its card, and each line at the base of its head', () => {
    const { nodes, edges } = draw(crowd(2));
    const nodeById = new Map<string, MapNode>(nodes.map((node) => [node.id, node]));
    for (const { source, target, sourceHandle, targetHandle, data } of edges) {
      const from = nodeById.get(source)!;
      const to = nodeById.get(target)!;
      const line = numbers(data!.line);
      const [tipX, tipY, baseX, baseTop, baseBottom] = numbers(data!.head);
      const right = targetHandle === 'target-right';
      // A block leaves below the middle of a card and enters above it.
      const shift = data!.kind === 'blocks' ? BLOCK_SHIFT : 0;
      assert.equal(line[0], from.x + (sourceHandle === 'source-right' ? CARD_WIDTH : 0));
      assert.equal(line[1], from.y + from.height / 2 + shift);
      assert.equal(tipX, to.x + (right ? CARD_WIDTH : 0));
      assert.equal(tipY, to.y + to.height / 2 - shift);
      assert.ok(baseTop > to.y && baseBottom < to.y + to.height);
      assert.equal(baseX, tipX + (right ? HEAD_SIZE : -HEAD_SIZE));
      assert.equal(baseBottom - baseTop, HEAD_SIZE);
      assert.deepEqual(line.slice(-2), [baseX, tipY]);
      // The line runs through its name, and level into its head.
      assert.deepEqual(line.slice(6, 8), [data!.name.x, data!.name.y]);
      assert.equal(line.at(-3), tipY);
    }
  });

  it('bends no line at its name, also when the name has left its place', () => {
    for (const { id, data } of draw(crowd(2)).edges) {
      const [beforeX, beforeY, x, y, afterX, afterY] = numbers(data!.line).slice(4, 10);
      const [width, height] = [afterX - beforeX, afterY - beforeY];
      // How far the name is from the straight line between the control points beside it.
      const off =
        Math.abs((x - beforeX) * height - (y - beforeY) * width) / Math.hypot(width, height);
      assert.ok(off < 0.01, `${id} bends by ${off}px at its name`);
    }
  });

  it('leaves out an arrow whose card is missing, and draws the others as without it', () => {
    const { nodes, edges } = layout(crowd(1));
    const [first, ...rest] = edges;
    const noSource = { ...first, id: 'no-source', source: 'missing' };
    const noTarget = { ...first, id: 'no-target', target: 'missing' };
    assert.deepEqual(
      toFlowEdges(nodes, [noSource, first, noTarget, ...rest]),
      toFlowEdges(nodes, edges),
    );
  });

  it('holds the longest name of every language between two columns', () => {
    const { nodes } = draw([issue(1), issue(2, { parentId: 1 })]);
    assert.equal(nodes[1].x - nodes[0].x, CARD_WIDTH + COLUMN_GAP);
    assert.ok(NAME_WIDTH <= COLUMN_GAP, `${NAME_WIDTH} in ${COLUMN_GAP}`);
  });

  it('keeps each name in the middle of its line when nothing is in the way', () => {
    const { nodes, edges } = draw([issue(1), issue(2, { parentId: 1 })]);
    const centers = nodes.map((node) => node.y + node.height / 2);
    const { name } = edges[0].data!;
    assert.equal(name.x, CARD_WIDTH + COLUMN_GAP / 2);
    assert.ok(Math.abs(name.y - (centers[0] + centers[1]) / 2) < NAME_HEIGHT);
  });

  it('lays no name on a card or on another name', () => {
    assertNamesAreClear(draw(crowd(1)));
    const map = draw(crowd(12));
    assert.ok(map.edges.length > 700, `${map.edges.length}`);
    assertNamesAreClear(map);
  });
});
