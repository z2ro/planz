import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { JSDOM } from 'jsdom';
import { NextIntlClientProvider } from 'next-intl';
import type { BoardIssue } from '@/lib/api/endpoints/issues';
import type { ProjectDetail } from '@/lib/api/endpoints/projects';
import { RelativeTimeProvider } from '@/context/relativeTimeContext';
import { EMPTY_FILTER_SET } from '@/utils/filters';
import { defaultViewSettings } from '@/utils/viewSettings';
import common from '../../../../../messages/en/common.json';
import issueMessages from '../../../../../messages/en/issue.json';
import issueLinks from '../../../../../messages/en/issueLinks.json';
import workItems from '../../../../../messages/en/workItems.json';
import { SESSION_LINKS, sessionWindowCases } from '../../../../../test/sessionWindowCases';
import MapView from './MapView';

const replacedGlobals = [
  'window',
  'document',
  'navigator',
  'fetch',
  'ResizeObserver',
  'cancelAnimationFrame',
  'IS_REACT_ACT_ENVIRONMENT',
];
let saved: Map<string, PropertyDescriptor | undefined>;
let root: Root;
let opened: number[];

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

async function show(issues: BoardIssue[]) {
  const project = {
    project: { id: 1, name: 'Demo', subtasksEnabled: true, checklistsEnabled: true },
    columns: [
      { id: 1, name: 'Todo', stateType: 'unstarted', color: '#888888' },
      { id: 2, name: 'Done', stateType: 'completed', color: '#888888' },
    ],
    customFields: [{ id: 5, name: 'Sessões', fieldType: 'text', options: [] }],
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
            readOnly
          />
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
const click = (text: string) => act(async () => button(text).click());

describe('MapView', () => {
  beforeEach(() => {
    saved = new Map(
      replacedGlobals.map((name) => [name, Object.getOwnPropertyDescriptor(globalThis, name)]),
    );
    const dom = new JSDOM('<div id="root"></div>', { url: 'http://web.test' });
    const globals: Record<string, unknown> = {
      window: dom.window,
      document: dom.window.document,
      navigator: dom.window.navigator,
      fetch: async () => Response.json(null),
      ResizeObserver: class {
        observe() {}
        unobserve() {}
        disconnect() {}
      },
      cancelAnimationFrame: () => {},
      IS_REACT_ACT_ENVIRONMENT: true,
    };
    for (const [name, value] of Object.entries(globals)) {
      Object.defineProperty(globalThis, name, { value, configurable: true, writable: true });
    }
    opened = [];
    root = createRoot(document.getElementById('root')!);
  });

  afterEach(async () => {
    await act(async () => root.unmount());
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

  it('shows a session with a link as a link, and not as a button', async () => {
    const link = 'https://claude.ai/code/session_demo';
    await show([
      issue(1, inSession(`main | idle | 2026-01-01T09:00:00Z | demo-laptop | | | ${link}`)),
    ]);
    const card = document.querySelector<HTMLAnchorElement>(`a[href="${link}"]`);
    assert.ok(card);
    assert.equal(card.closest('button'), null);
    assert.equal(card.querySelector('a, button'), null);
    for (const icon of card.querySelectorAll('svg'))
      assert.equal(icon.getAttribute('aria-hidden'), 'true');
    assert.match(
      card.textContent,
      /Main session \(opens in a new window\).*Idle.*ago.*demo-laptop$/,
    );
  });

  describe('the link of a session', () => {
    afterEach(() => assert.deepEqual(opened, []));

    sessionWindowCases(() =>
      show(
        SESSION_LINKS.map((link, index) =>
          issue(
            index + 1,
            inSession(`main | idle | 2026-01-01T09:00:00Z | demo-laptop | | | ${link}`),
          ),
        ),
      ),
    );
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
    assert.doesNotMatch(textContent, /new window/);
    await click('Review session');
    assert.deepEqual(opened, [1]);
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
