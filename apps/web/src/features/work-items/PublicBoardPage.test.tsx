import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { act, type ReactNode } from 'react';
import type { Root } from 'react-dom/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { JSDOM } from 'jsdom';
import { NextIntlClientProvider } from 'next-intl';
import { AppRouterContext } from 'next/dist/shared/lib/app-router-context.shared-runtime';
import { RelativeTimeProvider } from '@/context/relativeTimeContext';
import { SyncProvider } from '@/context/syncContext';
import common from '../../../messages/en/common.json';
import issueMessages from '../../../messages/en/issue.json';
import issueLinks from '../../../messages/en/issueLinks.json';
import workItems from '../../../messages/en/workItems.json';

const domGlobals = [
  'window',
  'document',
  'navigator',
  'localStorage',
  'HTMLElement',
  'HTMLInputElement',
  'HTMLAnchorElement',
  'HTMLFormElement',
  'DocumentFragment',
  'Node',
  'Element',
  'SVGElement',
  'NodeFilter',
  'Event',
  'CustomEvent',
  'PointerEvent',
  'getComputedStyle',
  'MutationObserver',
  'requestAnimationFrame',
  'cancelAnimationFrame',
];
const replacedGlobals = [
  ...domGlobals,
  'fetch',
  'ResizeObserver',
  'IntersectionObserver',
  'IS_REACT_ACT_ENVIRONMENT',
];

const LINK = 'https://claude.ai/code/session_demo';
const LINE = `main | idle | 2026-01-01T09:00:00Z | demo-laptop | | | ${LINK} | demo-key-1`;
const MR_LINE = 'demo-shop!7 | Demo review | 2026-01-01T09:00:00Z | https://git.example.test/7';

const FIELDS = [
  { id: 1, name: 'Sessions', fieldType: 'text' },
  { id: 2, name: 'Browser', fieldType: 'text' },
  { id: 3, name: 'Sessões', fieldType: 'number' },
  { id: 4, name: 'Sessions notes', fieldType: 'text' },
  { id: 5, name: 'Paused', fieldType: 'boolean' },
  { id: 6, name: 'MRs', fieldType: 'text' },
  { id: 7, name: 'Open session', fieldType: 'boolean' },
];
const VALUES = [
  { fieldId: 1, value: LINE, valueEnd: null, optionIds: [] },
  { fieldId: 2, value: 'demo-browser', valueEnd: null, optionIds: [] },
  { fieldId: 3, value: 7, valueEnd: null, optionIds: [] },
  { fieldId: 4, value: 'demo-note', valueEnd: null, optionIds: [] },
  { fieldId: 5, value: true, valueEnd: null, optionIds: [] },
  { fieldId: 6, value: MR_LINE, valueEnd: null, optionIds: [] },
  { fieldId: 7, value: true, valueEnd: null, optionIds: [] },
];
const FEED = [
  { action: 'field', payload: { subject: { value: 'Sessions', id: 1 }, to: { value: LINE } } },
  {
    action: 'field',
    payload: { subject: { value: 'Browser', id: 2 }, to: { value: 'old-browser' } },
  },
  { action: 'field', payload: { subject: { value: 'Paused', id: 5 }, to: { value: 'true' } } },
  { action: 'field', payload: { subject: { value: 'MRs', id: 6 }, to: { value: MR_LINE } } },
  {
    action: 'field',
    payload: { subject: { value: 'Open session', id: 7 }, to: { value: 'true' } },
  },
  { action: 'title', payload: { to: { value: 'Demo issue' } } },
].map((entry, index) => ({
  ...entry,
  id: index,
  issueId: 1,
  kind: 'activity',
  replyToId: null,
  actorUserId: `u-${index}`,
  actorName: 'Ada Example',
  actorSource: null,
  body: null,
  createdAt: '2026-01-01T09:00:00Z',
  editedAt: null,
  reactions: [],
  repositoryComment: null,
}));

let viewBundle: object;
let issueBundle: object;
let dom: JSDOM;
let root: Root;
let client: QueryClient;
let asked: string[];
let saved: Map<string, PropertyDescriptor | undefined>;

beforeEach(async () => {
  saved = new Map(
    replacedGlobals.map((name) => [name, Object.getOwnPropertyDescriptor(globalThis, name)]),
  );
  dom = new JSDOM('<!doctype html><div id="root"></div>', {
    url: 'https://example.test/',
    pretendToBeVisual: true,
  });
  dom.window.Range.prototype.getClientRects = () => [] as never;
  dom.window.Range.prototype.getBoundingClientRect = () => new dom.window.DOMRect();
  // The table renders only the rows its size has room for.
  for (const side of ['offsetWidth', 'offsetHeight'])
    Object.defineProperty(dom.window.HTMLElement.prototype, side, { get: () => 800 });
  dom.window.matchMedia = () =>
    ({ matches: false, addEventListener() {}, removeEventListener() {} }) as never;
  dom.window.Element.prototype.scrollIntoView = () => {};
  dom.window.__ITSAPLAN_ENV__ = {
    apiUrl: 'https://api.test',
    privacyUrl: '',
    termsUrl: '',
    sessionTalk: true,
  };
  asked = [];
  class Observer {
    observe() {}
    unobserve() {}
    disconnect() {}
  }
  const values: Record<string, unknown> = {
    fetch: async (input: RequestInfo | URL) => {
      const { pathname } = new URL(String(input), dom.window.location.href);
      asked.push(pathname);
      return Response.json(
        pathname === '/share/view/demo'
          ? viewBundle
          : pathname.startsWith('/share/')
            ? issueBundle
            : null,
      );
    },
    ResizeObserver: Observer,
    IntersectionObserver: Observer,
    IS_REACT_ACT_ENVIRONMENT: true,
  };
  for (const name of domGlobals) values[name] = dom.window[name as keyof typeof dom.window];
  for (const [name, value] of Object.entries(values))
    Object.defineProperty(globalThis, name, { configurable: true, writable: true, value });
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const { createRoot } = await import('react-dom/client');
  root = createRoot(document.getElementById('root')!);
});

afterEach(async () => {
  await act(async () => root.unmount());
  // The editors are destroyed on a timer after unmount.
  await new Promise((resolve) => setTimeout(resolve, 10));
  client.clear();
  dom.window.close();
  for (const [name, descriptor] of saved) {
    if (descriptor) Object.defineProperty(globalThis, name, descriptor);
    else Reflect.deleteProperty(globalThis, name);
  }
});

// The bundles of a share with full details. The api sends the fields of the scripts in both.
function serve({ layout = 'map', showInBody = false } = {}) {
  const issue = {
    id: 1,
    projectId: 1,
    identifier: 'DEMO-1',
    sequenceNumber: 1,
    title: 'Demo issue',
    description: '',
    columnId: 1,
    typeId: null,
    parentId: null,
    priority: null,
    labelIds: [],
    links: [],
    subtasks: [],
    ancestors: [],
    checklists: [],
    createdAt: '2026-01-01T09:00:00Z',
    updatedAt: '2026-01-01T09:00:00Z',
    shareExtended: true,
  };
  const project = {
    project: {
      id: 1,
      key: 'DEMO',
      ref: 'demo.DEMO',
      name: 'Demo',
      subtasksEnabled: true,
      checklistsEnabled: true,
      initiativesEnabled: false,
      cyclesEnabled: false,
      pointsEstimateEnabled: false,
      timeEstimateEnabled: false,
      timeLoggingEnabled: false,
    },
    columns: [{ id: 1, name: 'Todo', stateType: 'unstarted', color: '#888888' }],
    issueTypes: [],
    labels: [],
    labelGroups: [],
    assignees: [],
    customFields: FIELDS.map((field) => ({ ...field, issueTypeId: null, options: [], showInBody })),
  };
  viewBundle = {
    project,
    view: {
      name: 'Demo view',
      icon: null,
      display: { layout, properties: ['cf:1', 'cf:2', 'cf:3', 'cf:4', 'cf:5', 'cf:6', 'cf:7'] },
      extended: true,
    },
    issues: [{ ...issue, fieldValues: VALUES }],
  };
  issueBundle = { project, issue: { ...issue, fields: VALUES }, feed: FEED };
}

async function show(page: ReactNode) {
  await act(async () =>
    root.render(
      <AppRouterContext.Provider value={{ push() {}, prefetch() {} } as never}>
        <QueryClientProvider client={client}>
          <NextIntlClientProvider
            locale="en"
            timeZone="UTC"
            messages={{ common, issue: issueMessages, issueLinks, workItems }}
            onError={() => {}}
          >
            <SyncProvider>
              <RelativeTimeProvider>{page}</RelativeTimeProvider>
            </SyncProvider>
          </NextIntlClientProvider>
        </QueryClientProvider>
      </AppRouterContext.Provider>,
    ),
  );
  // The map is a chunk of its own, loaded on the first render that shows it.
  for (let i = 0; i < 100 && !text().includes('Demo issue'); i++) await settle();
  await settle();
}

const settle = () => act(async () => new Promise((resolve) => setTimeout(resolve, 10)));
const text = () => document.body.textContent ?? '';

async function showBoard() {
  const { default: PublicBoardPage } = await import('./PublicBoardPage');
  await show(<PublicBoardPage token="demo" />);
}

function assertNoSession() {
  assert.ok(text().includes('Demo issue'));
  assert.equal(document.querySelector(`a[href="${LINK}"]`), null);
  assert.doesNotMatch(document.body.innerHTML, /demo-laptop|demo-key-1|Main session/);
  assert.doesNotMatch(document.body.innerHTML, /Pause|Resume|MRs|demo-shop!7|Demo review/);
  assert.doesNotMatch(document.body.innerHTML, /Open session|Opening|Open conversation/);
  assert.ok(!asked.some((path) => path.includes('session-talk')));
}

// The issue page keeps the other fields and the other changes.
function assertIssueWithoutSession() {
  assertNoSession();
  assert.doesNotMatch(text(), /Sessions(?! notes)/);
  for (const kept of ['demo-browser', 'Sessões', '7', 'Sessions notes', 'demo-note'])
    assert.ok(text().includes(kept), kept);
  assert.ok(text().includes('old-browser'));
  assert.ok(text().includes('renamed'));
}

describe('public pages', () => {
  it('show no session on a map, in its legend or in the issue it opens', async () => {
    serve();
    await showBoard();
    assertNoSession();
    assert.ok(text().includes(workItems.map.kinds.front));
    assert.ok(!text().includes(workItems.map.kinds.session));

    const card = [...document.querySelectorAll('button')].find((button) =>
      button.textContent?.includes('Demo issue'),
    );
    assert.ok(card);
    await act(async () => card.click());
    await settle();
    assert.ok(document.querySelector('[role="dialog"]'));
    assertIssueWithoutSession();
  });

  it('show no session column in a table, and keep the other columns', async () => {
    serve({ layout: 'table' });
    await showBoard();
    assertNoSession();
    assert.doesNotMatch(text(), /Sessions(?! notes)/);
    for (const kept of ['demo-browser', 'demo-note']) assert.ok(text().includes(kept), kept);
  });

  for (const showInBody of [false, true]) {
    it(`show no session in a shared issue with its fields in the ${showInBody ? 'body' : 'properties'}`, async () => {
      serve({ showInBody });
      const { default: PublicIssuePage } = await import('@/features/issue/PublicIssuePage');
      await show(<PublicIssuePage token="demo" />);
      assertIssueWithoutSession();
    });
  }
});
