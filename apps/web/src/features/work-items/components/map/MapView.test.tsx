import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { JSDOM } from 'jsdom';
import { NextIntlClientProvider } from 'next-intl';
import type { BoardIssue } from '@/lib/api/endpoints/issues';
import type { ProjectDetail } from '@/lib/api/endpoints/projects';
import { RelativeTimeProvider } from '@/context/relativeTimeContext';
import { SyncProvider } from '@/context/syncContext';
import * as auth from '@/lib/auth-client';
import { qk } from '@/services/queryKeys';
import { formatDateTime, formatTime, setDisplayTimezone } from '@/utils/dates';
import { EMPTY_FILTER_SET } from '@/utils/filters';
import { defaultViewSettings } from '@/utils/viewSettings';
import common from '../../../../../messages/en/common.json';
import issueMessages from '../../../../../messages/en/issue.json';
import issueLinks from '../../../../../messages/en/issueLinks.json';
import workItems from '../../../../../messages/en/workItems.json';
import MapView from './MapView';

const { spyOn } = createRequire(import.meta.url)('bun:test') as {
  spyOn: <T extends object, K extends keyof T>(
    target: T,
    key: K,
  ) => { mockImplementation: (run: T[K]) => { mockRestore: () => void } };
};

const replacedGlobals = [
  'window',
  'document',
  'navigator',
  'localStorage',
  'fetch',
  'ResizeObserver',
  'IntersectionObserver',
  'cancelAnimationFrame',
  'IS_REACT_ACT_ENVIRONMENT',
];
let saved: Map<string, PropertyDescriptor | undefined>;
let root: Root;
let client: QueryClient;
let opened: number[];
let requests: URL[];
let schedules: () => Response;
let boardRev: string;

const issue = (id: number, patch: object = {}) =>
  ({
    id,
    projectId: 1,
    identifier: `DEMO-${id}`,
    title: `Issue ${id}`,
    columnId: 1,
    parentId: null,
    links: [],
    checklists: [],
    fieldValues: [],
    ...patch,
  }) as unknown as BoardIssue;

async function show(issues: BoardIssue[], readOnly = true, permissions = {}) {
  const project = {
    project: {
      id: 1,
      key: 'DEMO',
      ref: 'team.DEMO',
      name: 'Demo',
      subtasksEnabled: true,
      checklistsEnabled: true,
    },
    columns: [
      { id: 1, name: 'Todo', stateType: 'unstarted', color: '#888888' },
      { id: 2, name: 'Done', stateType: 'completed', color: '#888888' },
    ],
    customFields: [
      { id: 5, name: 'Sessões', fieldType: 'text', options: [] },
      { id: 6, name: 'Esperando', fieldType: 'text', options: [] },
      { id: 7, name: 'Pergunta', fieldType: 'text', options: [] },
    ],
    permissions: { work_items: { edit: true }, ...permissions },
    viewer: { role: 'member' },
    issues,
  } as unknown as ProjectDetail;
  await act(async () =>
    root.render(
      <NextIntlClientProvider
        locale="en"
        timeZone="UTC"
        messages={{ common, issue: issueMessages, issueLinks, workItems }}
      >
        <RelativeTimeProvider>
          <QueryClientProvider client={client}>
            <SyncProvider>
              <MapView
                project={project}
                allIssues={issues}
                filters={EMPTY_FILTER_SET}
                columnCounts={new Map()}
                customFields={[]}
                settings={defaultViewSettings('map')}
                onSettingsChange={() => {}}
                onOpenIssue={(id) => opened.push(id)}
                onAddIssue={() => {}}
                newIssueDefaults={{}}
                readOnly={readOnly}
              />
            </SyncProvider>
          </QueryClientProvider>
        </RelativeTimeProvider>
      </NextIntlClientProvider>,
    ),
  );
}

const button = (text: string) => {
  const found = [...document.querySelectorAll('button')].find((b) => b.textContent?.includes(text));
  assert.ok(found, `no button "${text}"`);
  return found;
};
const inSession = (line: string) => ({
  fieldValues: [{ fieldId: 5, value: line, valueEnd: null, optionIds: [] }],
});
// jsdom lays nothing out, and xyflow draws an arrow only between cards it has measured.
function measureCards() {
  const size = { offsetWidth: { value: 2000 }, offsetHeight: { value: 2000 } };
  Object.defineProperties(window.HTMLElement.prototype, size);
  Object.assign(window, {
    DOMMatrixReadOnly: class {
      m22 = 1;
    },
  });
  globalThis.ResizeObserver = class {
    constructor(private report: ResizeObserverCallback) {}
    observe(target: Element) {
      const entry = { target, contentRect: { width: 500, height: 500 } } as ResizeObserverEntry;
      queueMicrotask(() => this.report([entry], this));
    }
    unobserve() {}
    disconnect() {}
  };
}
const READS_SCHEDULES = { agent_schedules: { read: true } };
const schedule = (id: number, name: string, nextRunAt: string) => ({
  id,
  projectId: 1,
  name,
  type: 'cron',
  prompt: '',
  cron: '0 9 * * *',
  status: 'active',
  supported: true,
  nextRunAt,
});
const answerWith = (...items: object[]) => {
  schedules = () => Response.json({ items, total: items.length, page: 1, pageSize: 100 });
};
const scheduleReads = () =>
  requests.filter(({ pathname }) => pathname.endsWith('/agent-schedules'));
const agendaCard = () => document.querySelector<HTMLElement>('.react-flow__node-agenda');
const agendaRows = () =>
  [...(agendaCard()?.querySelectorAll('time') ?? [])].map((time) => [
    time.textContent,
    time.nextElementSibling?.textContent,
  ]);
const inTime = (ms: number) => new Date(Date.now() + ms).toISOString();
const DAY = 24 * 60 * 60_000;
const settle = (ms = 20) => act(async () => new Promise((done) => setTimeout(done, ms)));
const click = (text: string) => act(async () => button(text).click());

describe('MapView', () => {
  beforeEach(() => {
    saved = new Map(
      replacedGlobals.map((name) => [name, Object.getOwnPropertyDescriptor(globalThis, name)]),
    );
    const dom = new JSDOM('<div id="root"></div>', { url: 'http://web.test' });
    class Observer {
      observe() {}
      unobserve() {}
      disconnect() {}
    }
    const globals: Record<string, unknown> = {
      window: dom.window,
      document: dom.window.document,
      navigator: dom.window.navigator,
      localStorage: dom.window.localStorage,
      fetch: async (input: string) => {
        const url = new URL(input);
        requests.push(url);
        return url.pathname.endsWith('/agent-schedules')
          ? schedules()
          : Response.json({ revs: { 'board:1': boardRev } });
      },
      ResizeObserver: Observer,
      IntersectionObserver: Observer,
      cancelAnimationFrame: () => {},
      IS_REACT_ACT_ENVIRONMENT: true,
    };
    for (const [name, value] of Object.entries(globals)) {
      Object.defineProperty(globalThis, name, { value, configurable: true, writable: true });
    }
    opened = [];
    requests = [];
    schedules = () => Response.json({ items: [], total: 0, page: 1, pageSize: 100 });
    boardRev = '1';
    client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    root = createRoot(document.getElementById('root')!);
  });

  afterEach(async () => {
    await act(async () => root.unmount());
    client.clear();
    for (const [name, descriptor] of saved) {
      if (descriptor) Object.defineProperty(globalThis, name, descriptor);
      else delete (globalThis as Record<string, unknown>)[name];
    }
  });

  it('opens the issue of the clicked card, and shows its closed subtasks without opening it', async () => {
    await show([issue(1), issue(2, { parentId: 1 }), issue(3, { parentId: 1, columnId: 2 })]);
    await click('Issue 2');
    assert.deepEqual(opened, [2]);
    assert.ok(!document.body.textContent?.includes('Issue 3'));
    await click('Show closed (1)');
    assert.ok(button('Issue 3'));
    assert.deepEqual(opened, [2]);
  });

  it('opens a session with a link in a new tab, and not its issue', async () => {
    const link = 'https://claude.ai/code/session_demo';
    await show([
      issue(1, inSession(`main | idle | 2026-01-01T09:00:00Z | demo-laptop | | | ${link}`)),
    ]);
    const card = document.querySelector<HTMLAnchorElement>(`a[href="${link}"]`);
    assert.ok(card);
    assert.equal(card.target, '_blank');
    assert.ok(card.relList.contains('noopener'));
    assert.equal(card.closest('button'), null);
    assert.equal(card.querySelector('a, button'), null);
    for (const icon of card.querySelectorAll('svg'))
      assert.equal(icon.getAttribute('aria-hidden'), 'true');
    assert.match(card.textContent, /Main session \(opens in a new tab\).*Idle.*ago.*demo-laptop$/);
    await act(async () => card.click());
    assert.deepEqual(opened, []);
  });

  it('shows the wake-ups and the schedules of an issue, soonest first, on a card that opens nothing', async () => {
    const [first, second, third, fourth] = [1, 2, 3, 4].map((days) => inTime(days * DAY));
    answerWith(
      schedule(1, 'DEMO-1: read the metrics', second),
      schedule(2, 'Daily summary', inTime(DAY / 2)),
      schedule(3, 'DEMO-1: close it', fourth),
    );
    const lines = `later | ${third} | Read the build\nlater | ${first} |`;
    await show([issue(1, inSession(lines))], false, READS_SCHEDULES);
    await settle();
    assert.deepEqual(agendaRows(), [
      [formatDateTime(first), workItems.map.checksAgain],
      [formatDateTime(second), 'DEMO-1: read the metrics'],
      [formatDateTime(third), 'Read the build'],
    ]);
    const card = agendaCard()!;
    assert.ok(card.textContent.endsWith('+1 more'));
    assert.ok(card.querySelector('svg.lucide-clock-3'));
    assert.equal(card.querySelector('[title="Read the build"]')?.tagName, 'SPAN');
    assert.equal(card.querySelectorAll('button').length, 0);
    const links = [...card.querySelectorAll('a')];
    assert.deepEqual(
      links.map((link) => [link.title, new URL(link.href).pathname.endsWith('/agents/schedules')]),
      [['DEMO-1: read the metrics', true]],
    );
    await act(async () => card.querySelector('time')!.click());
    assert.deepEqual(opened, []);
    assert.ok(button('Issue 1'));

    const [read, ...more] = scheduleReads();
    assert.deepEqual(more, []);
    assert.ok(read.pathname.endsWith('/projects/team.DEMO/agent-schedules'));
    assert.deepEqual(Object.fromEntries(read.searchParams), {
      page: '1',
      pageSize: '100',
      type: 'cron',
      status: 'active',
    });
  });

  it('shows only the hour of a time that is today', async () => {
    const now = spyOn(Date, 'now').mockImplementation(() => Date.parse('2026-01-01T12:00:00Z'));
    const RealDate = Date;
    setDisplayTimezone('UTC');
    globalThis.Date = class extends RealDate {
      constructor(...args: unknown[]) {
        super(...((args.length ? args : ['2026-01-01T12:00:00Z']) as [string]));
      }
    } as DateConstructor;
    try {
      const lines = 'later | 2026-01-01T15:30:00Z | Today\nlater | 2026-01-02T15:30:00Z | Then';
      await show([issue(1, inSession(lines))], false);
      const [[today], [then]] = agendaRows();
      assert.equal(today, formatTime('2026-01-01T15:30:00Z'));
      assert.equal(then, formatDateTime('2026-01-02T15:30:00Z'));
      assert.match(then!, /Jan 2/);
      assert.doesNotMatch(today!, /Jan/);
    } finally {
      globalThis.Date = RealDate;
      setDisplayTimezone('');
      now.mockRestore();
    }
  });

  it('drops each line when its time passes, then the card, without a request', async () => {
    answerWith(schedule(1, 'DEMO-1: soon', inTime(900)));
    const lines = `later | ${inTime(400)} | First\nlater | ${inTime(-DAY)} | Over`;
    await show([issue(1, inSession(lines))], false, READS_SCHEDULES);
    await settle();
    const texts = () => agendaRows().map(([, text]) => text);
    assert.deepEqual(texts(), ['First', 'DEMO-1: soon']);
    await settle(500);
    assert.deepEqual(texts(), ['DEMO-1: soon']);
    await settle(500);
    assert.equal(agendaCard(), null);
    assert.equal(scheduleReads().length, 1);
  });

  it('reads the schedules again when the board of their project moves', async () => {
    await show([issue(1)], false, READS_SCHEDULES);
    await settle();
    assert.equal(agendaCard(), null);
    answerWith(schedule(1, 'DEMO-1: read the metrics', inTime(DAY)));
    boardRev = '2';
    await act(async () => client.invalidateQueries({ queryKey: qk.syncRevs }));
    await settle();
    assert.equal(scheduleReads().length, 2);
    assert.ok(agendaCard());
  });

  it('shows the wake-ups alone without the right to read schedules, or when their read fails', async () => {
    const wakes = [issue(1, inSession(`later | ${inTime(DAY)} | Read the build`))];
    const onlyWakeUp = () =>
      assert.deepEqual(
        agendaRows().map(([, text]) => text),
        ['Read the build'],
      );
    answerWith(schedule(1, 'DEMO-1: read the metrics', inTime(DAY / 2)));
    await show(wakes, false);
    await settle();
    onlyWakeUp();
    assert.equal(scheduleReads().length, 0);

    schedules = () => Response.json({ error: 'Broken' }, { status: 500 });
    await show(wakes, false, READS_SCHEDULES);
    await settle();
    assert.equal(scheduleReads().length, 1);
    onlyWakeUp();
    assert.doesNotMatch(document.body.textContent ?? '', /Broken|error/i);
  });

  it('shows no agenda on a public map, nor in its legend, and asks for no schedule', async () => {
    const wakes = [issue(1, inSession(`later | ${inTime(DAY)} | Read the build`))];
    const { agenda } = workItems.map.kinds;
    await show(wakes, true, READS_SCHEDULES);
    await settle();
    assert.equal(agendaCard(), null);
    assert.ok(!document.body.textContent?.includes(agenda));
    assert.equal(scheduleReads().length, 0);
    await show([issue(1)], false);
    assert.ok(document.body.textContent?.includes(agenda));
  });

  it('opens the issue of a session without a link', async () => {
    const place = 'demo-laptop | demo-shop | feat/demo-cart';
    await show([
      issue(
        1,
        inSession(`review | running | 2026-01-01T09:00:00Z | ${place} | http://claude.ai/x`),
      ),
    ]);
    assert.equal(document.querySelector('a[href*="claude.ai"]'), null);
    const { textContent } = button('Review session');
    assert.match(textContent, /Running.*ago.*demo-laptopdemo-shop · feat\/demo-cart$/);
    assert.doesNotMatch(textContent, /new tab/);
    await click('Review session');
    assert.deepEqual(opened, [1]);
  });

  it('shows the goal as text, whole on hover, and not on a public map', async () => {
    const goal = `<b>Ship</b> ${'the shop '.repeat(20)}`.trim();
    const issues = [issue(1, { goal }), issue(2, { parentId: 1, goal }), issue(3)];
    await show(issues, false);
    for (const title of ['Issue 1', 'Issue 2']) {
      const line = button(title).querySelector('[title]');
      assert.equal(line?.getAttribute('title'), goal);
      assert.equal(line?.textContent, `Goal: ${goal}`);
      assert.equal(line?.querySelector('b'), null);
    }
    assert.doesNotMatch(button('Issue 3').textContent, /Goal/);
    await show(issues);
    assert.doesNotMatch(document.body.textContent ?? '', /Goal|Ship/);
  });

  it('names the declared and the proven percentage when they differ', async () => {
    const checklists = [
      {
        id: 1,
        items: [
          { id: 1, content: 'A', done: true },
          { id: 2, content: 'B', done: false },
        ],
      },
    ];
    await show([
      issue(1, { statusPercent: 90, checklists }),
      issue(2, { statusPercent: 50, checklists }),
    ]);
    const percents = (title: string) =>
      [...button(title).querySelectorAll('span')]
        .map((span) => span.textContent)
        .filter((text) => /^\d+%/.test(text));
    assert.deepEqual(percents('Issue 1'), ['90% declared · 50% proven']);
    assert.deepEqual(percents('Issue 2'), ['50%']);
  });

  it('lists what the proof misses under a label, and says how many entries it leaves out', async () => {
    const proof = async (done: number, missing: number) => {
      const items = Array.from({ length: done + missing }, (_, index) => ({
        id: index,
        content: `Step ${index + 1}`,
        done: index < done,
      }));
      await show([issue(1, { checklists: [{ id: 1, items }] })]);
      const card = button('Proof');
      const marks = (name: string) => card.querySelectorAll(`svg.lucide-${name}`).length;
      return { text: card.textContent, marks: [marks('check'), marks('circle')] };
    };
    assert.deepEqual(await proof(1, 1), {
      text: 'Proof1 of 2Step 1MissingStep 2',
      marks: [1, 1],
    });
    assert.deepEqual(await proof(2, 0), { text: 'Proof2 of 2Step 1Step 2', marks: [2, 0] });
    assert.deepEqual(await proof(0, 1), { text: 'Proof0 of 1MissingStep 1', marks: [0, 1] });
    assert.deepEqual(await proof(4, 5), {
      text: 'Proof4 of 9Step 1Step 2Step 3+1 moreMissingStep 5Step 6Step 7+2 more',
      marks: [3, 3],
    });
  });

  it('shows an answered question as a quiet card with its question and only Reply', async () => {
    measureCards();
    const session = { data: { user: { name: 'Ada Example' } } };
    const signedIn = spyOn(auth, 'useSession').mockImplementation(
      () => session as unknown as ReturnType<typeof auth.useSession>,
    );
    const asked = (answered?: boolean) =>
      issue(1, {
        answered,
        fieldValues: [
          { fieldId: 6, value: 'Ada Example', valueEnd: null, optionIds: [] },
          { fieldId: 7, value: 'Deploy it?', valueEnd: null, optionIds: [] },
        ],
      });
    const { map } = workItems;
    const loud = () => document.querySelectorAll('.map-node-waiting-on-you').length;
    try {
      await show([asked(true)], false);
      const card = button(map.answeredWaiting);
      assert.equal(card.textContent, `${map.answeredWaiting}Deploy it?`);
      assert.equal(card.querySelectorAll('svg.lucide-bell-ring').length, 0);
      assert.equal(loud(), 0);
      assert.ok(button(map.answer.reply));
      assert.throws(() => button(map.answer.approve), /no button/);

      // The agent wrote again.
      await show([asked(false)], false);
      assert.ok(button(map.kinds.waitingOnYou).querySelector('svg.lucide-bell-ring'));
      assert.equal(loud(), 1);
      assert.ok(button(map.answer.approve) && button(map.answer.reply));

      // A hidden front rings the bell of the filter, and is still watched for a new comment.
      let watched = 0;
      const reads = spyOn(client, 'invalidateQueries').mockImplementation(async () => {
        watched += 1;
      });
      await act(async () => root.unmount());
      root = createRoot(document.getElementById('root')!);
      localStorage.setItem('map-fronts-hidden:1', '["1"]');
      await show([asked(false), issue(2)], false);
      assert.ok(button('1 of 2').querySelector('svg.lucide-bell-ring'));
      assert.equal(loud(), 0);
      assert.equal(watched, 1);
      reads.mockRestore();
      localStorage.clear();
      await act(async () => root.unmount());
      root = createRoot(document.getElementById('root')!);

      // The agent emptied the fields.
      await show([issue(1, { answered: true })], false);
      assert.doesNotMatch(document.body.textContent ?? '', /Deploy it|Answered/);
    } finally {
      signedIn.mockRestore();
    }
  });

  it('leaves out the fronts hidden before, and keeps the choice when all are', async () => {
    const issues = [issue(1), issue(2)];
    localStorage.setItem('map-fronts-hidden:1', '["2"]');
    await show(issues);
    assert.ok(button('Front1 of 2'));
    assert.ok(document.body.textContent?.includes('Issue 1'));
    assert.ok(!document.body.textContent?.includes('Issue 2'));

    localStorage.setItem('map-fronts-hidden:1', '["1","2"]');
    await act(async () => root.unmount());
    root = createRoot(document.getElementById('root')!);
    await show(issues);
    assert.ok(button('Front0 of 2'));
    assert.ok(!document.body.textContent?.includes('Issue 1'));
  });

  it('names each arrow with the text of the legend, for the eye only', async () => {
    measureCards();
    const session = { data: { user: { name: 'Ada Example' } } };
    const signedIn = spyOn(auth, 'useSession').mockImplementation(
      () => session as unknown as ReturnType<typeof auth.useSession>,
    );
    await show([
      issue(1, {
        checklists: [{ id: 1, items: [{ id: 1, content: 'Step', done: false }] }],
        fieldValues: [
          ...inSession('main | idle | 2026-01-01T09:00:00Z | demo-laptop | | |').fieldValues,
          { fieldId: 6, value: 'Bob Example', valueEnd: null, optionIds: [] },
        ],
      }),
      issue(2, {
        parentId: 1,
        links: [{ id: 1, relation: 'blocks', issueId: 1 }],
        fieldValues: [{ fieldId: 6, value: 'Ada Example', valueEnd: null, optionIds: [] }],
      }),
    ]);
    signedIn.mockRestore();
    const { kinds } = workItems.map;
    const names = [...document.querySelectorAll('.map-arrow-name')];
    assert.deepEqual(
      names.map((name) => name.textContent),
      [
        kinds.proof,
        kinds.waiting,
        kinds.session,
        kinds.item,
        kinds.waitingOnYou,
        issueLinks.relations.blocks,
      ],
    );
    for (const name of names) {
      assert.ok(name.closest('[aria-hidden="true"]'));
      assert.ok(name.closest('.react-flow__edgelabel-renderer'));
    }
    const arrows = [...document.querySelectorAll('.react-flow__edge')];
    assert.equal(arrows.length, names.length);
    for (const [index, arrow] of arrows.entries()) {
      assert.equal(arrow.getAttribute('role'), 'img');
      assert.match(arrow.getAttribute('aria-label') ?? '', /^Edge from issue:/);
      const [line, head] = arrow.querySelectorAll('path');
      assert.equal(head.getAttribute('fill'), names[index].getAttribute('fill'));
      assert.match(line.getAttribute('style') ?? '', /stroke-width: 2/);
    }
  });

  it('shows the empty state for no issues, and keeps the switch when every front is closed', async () => {
    await show([]);
    assert.ok(document.body.textContent?.includes(workItems.empty.title));
    await show([issue(1, { columnId: 2 })]);
    assert.ok(document.body.textContent?.includes(workItems.empty.title));
    await click('Show closed fronts (1)');
    assert.ok(button('Issue 1'));
  });
});
