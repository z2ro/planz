import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { act, type ComponentProps } from 'react';
import type { Root } from 'react-dom/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { JSDOM } from 'jsdom';
import { NextIntlClientProvider } from 'next-intl';
import { AppRouterContext } from 'next/dist/shared/lib/app-router-context.shared-runtime';
import { RelativeTimeProvider } from '@/context/relativeTimeContext';
import { SyncProvider } from '@/context/syncContext';
import type { ProjectDetail } from '@/lib/api/endpoints/projects';
import common from '../../../../../messages/en/common.json';
import issueMessages from '../../../../../messages/en/issue.json';
import issueLinks from '../../../../../messages/en/issueLinks.json';

const { spyOn } = createRequire(import.meta.url)('bun:test') as {
  spyOn: <T extends object, K extends keyof T>(
    target: T,
    key: K,
  ) => { mockImplementation: (run: T[K]) => { mockRestore: () => void } };
};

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

const LINE =
  'main | idle | 2026-01-01T09:00:00Z | demo-laptop | | | https://claude.ai/code/session_demo';
const OTHER_FIELDS = [
  { id: 2, name: 'Browser', fieldType: 'text' },
  { id: 3, name: 'Sessions', fieldType: 'number' },
  { id: 4, name: 'Sessions notes', fieldType: 'text' },
];
const OTHER_NAMES = OTHER_FIELDS.map((field) => field.name);

let dom: JSDOM;
let root: Root;
let client: QueryClient;
let saved: Map<string, PropertyDescriptor | undefined>;
let issue: object;
let spies: { mockRestore: () => void }[];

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
  dom.window.Element.prototype.scrollIntoView = () => {};
  dom.window.__ITSAPLAN_ENV__ = { apiUrl: 'https://api.test', privacyUrl: '', termsUrl: '' };
  class Observer {
    observe() {}
    unobserve() {}
    disconnect() {}
  }
  const values: Record<string, unknown> = {
    fetch: async (input: RequestInfo | URL) =>
      Response.json(new URL(String(input)).pathname === '/issues/1' ? issue : null),
    ResizeObserver: Observer,
    IntersectionObserver: Observer,
    IS_REACT_ACT_ENVIRONMENT: true,
  };
  for (const name of domGlobals) values[name] = dom.window[name as keyof typeof dom.window];
  for (const [name, value] of Object.entries(values))
    Object.defineProperty(globalThis, name, { configurable: true, writable: true, value });
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const auth = await import('@/lib/auth-client');
  const session = { data: null } as unknown as ReturnType<typeof auth.useSession>;
  // The bar's menus do not settle in jsdom, and it shows no field.
  const bar = await import('../actions/IssueActionsBar');
  spies = [
    spyOn(auth, 'useSession').mockImplementation(() => session),
    spyOn(bar, 'default').mockImplementation((() => null) as unknown as typeof bar.default),
  ];
  const { createRoot } = await import('react-dom/client');
  root = createRoot(document.getElementById('root')!);
});

afterEach(async () => {
  await act(async () => root.unmount());
  // The editors are destroyed on a timer after unmount.
  await new Promise((resolve) => setTimeout(resolve, 10));
  client.clear();
  for (const spy of spies) spy.mockRestore();
  dom.window.close();
  for (const [name, descriptor] of saved) {
    if (descriptor) Object.defineProperty(globalThis, name, descriptor);
    else Reflect.deleteProperty(globalThis, name);
  }
});

type Layout = ComponentProps<(typeof import('./IssueDetailContent'))['default']>['layout'];

async function show({
  name = 'Sessions',
  line = LINE,
  filled = true,
  showInBody = false,
  layout = 'panel' as Layout,
}) {
  const { default: IssueDetailContent } = await import('./IssueDetailContent');
  const customFields = [{ id: 1, name, fieldType: 'text' }, ...OTHER_FIELDS].map((field) => ({
    ...field,
    issueTypeId: null,
    options: [],
    showInBody,
  }));
  issue = {
    id: 1,
    projectId: 1,
    identifier: 'DEMO-1',
    sequenceNumber: 1,
    title: 'Demo issue',
    description: '',
    columnId: 1,
    typeId: null,
    parentId: null,
    labelIds: [],
    links: [],
    subtasks: [],
    ancestors: [],
    checklists: [],
    watchers: [],
    fields: filled
      ? [
          { fieldId: 1, value: line, optionIds: [] },
          { fieldId: 2, value: 'demo-browser', optionIds: [] },
          { fieldId: 3, value: 7, optionIds: [] },
          { fieldId: 4, value: 'demo-note', optionIds: [] },
        ]
      : [],
  };
  const project = {
    project: {
      id: 1,
      key: 'DEMO',
      ref: 'demo.DEMO',
      name: 'Demo',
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
    customFields,
    viewer: { role: 'owner', teamRole: null, via: 'member' },
    permissions: {},
    issues: [],
  } as unknown as ProjectDetail;
  await act(async () =>
    root.render(
      <AppRouterContext.Provider value={{ push() {}, prefetch() {} } as never}>
        <QueryClientProvider client={client}>
          <NextIntlClientProvider
            locale="en"
            timeZone="UTC"
            messages={{ common, issue: issueMessages, issueLinks }}
            onError={() => {}}
          >
            <SyncProvider>
              <RelativeTimeProvider>
                <IssueDetailContent project={project} issueId={1} layout={layout} />
              </RelativeTimeProvider>
            </SyncProvider>
          </NextIntlClientProvider>
        </QueryClientProvider>
      </AppRouterContext.Provider>,
    ),
  );
  await act(async () => new Promise((resolve) => setTimeout(resolve, 20)));
}

const text = () => document.body.textContent ?? '';
const linesShown = () => text().split(LINE).length - 1;
const textsOf = (selector: string) =>
  [...document.querySelectorAll(selector)].map((each) => each.textContent ?? '');
const namesIn = (labels: string[], name: string) =>
  labels.filter((label) => [name, ...OTHER_NAMES].includes(label));
const sessionsPanel = () => document.querySelector('a[href="https://claude.ai/code/session_demo"]');

async function addableFields() {
  const add = document.querySelector<HTMLButtonElement>('button[aria-label="Add field"]');
  assert.ok(add, 'no button that adds a field');
  await act(async () => add.click());
  return textsOf('[cmdk-item]');
}

describe('IssueDetailContent session field', () => {
  for (const layout of ['panel', 'page', 'split'] as const) {
    for (const name of ['Sessions', ' sessões ']) {
      it(`shows the panel in place of the filled field "${name}", in the ${layout} layout`, async () => {
        await show({ name, layout });
        assert.equal(linesShown(), 0);
        for (const other of ['demo-browser', '7', 'Sessions notes', 'demo-note'])
          assert.ok(text().includes(other), other);
        assert.ok(sessionsPanel());
      });
    }
  }

  it('shows neither the field nor a session for a wake-up alone', async () => {
    await show({ line: 'later | 2026-01-01T09:00:00Z | Read the build', showInBody: true });
    assert.ok(text().includes('demo-browser'));
    assert.doesNotMatch(text(), /later|Read the build/);
    assert.deepEqual(namesIn(textsOf('h3'), 'Sessions'), OTHER_NAMES);
    assert.equal(sessionsPanel(), null);
  });

  for (const name of ['Sessions', 'Sessões']) {
    it(`does not offer the empty field "${name}" in the menu that adds one`, async () => {
      await show({ name, filled: false });
      assert.deepEqual(namesIn(await addableFields(), name), OTHER_NAMES);
    });

    for (const filled of [true, false]) {
      it(`leaves the ${filled ? 'filled' : 'empty'} field "${name}" out of the body`, async () => {
        await show({ name, filled, showInBody: true });
        assert.deepEqual(namesIn(textsOf('h3'), name), OTHER_NAMES);
        assert.equal(linesShown(), 0);
        assert.equal(sessionsPanel() !== null, filled);
      });
    }
  }
});
