import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { JSDOM } from 'jsdom';
import { NextIntlClientProvider } from 'next-intl';
import type { BoardIssue } from '@/lib/api/endpoints/issues';
import type { ProjectDetail } from '@/lib/api/endpoints/projects';
import { EMPTY_FILTER_SET } from '@/utils/filters';
import { defaultViewSettings } from '@/utils/viewSettings';
import common from '../../../../../messages/en/common.json';
import issueLinks from '../../../../../messages/en/issueLinks.json';
import workItems from '../../../../../messages/en/workItems.json';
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
    customFields: [],
    issues,
  } as unknown as ProjectDetail;
  await act(async () =>
    root.render(
      <NextIntlClientProvider
        locale="en"
        timeZone="UTC"
        messages={{ common, issueLinks, workItems }}
      >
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
      </NextIntlClientProvider>,
    ),
  );
}

const button = (text: string) => {
  const found = [...document.querySelectorAll('button')].find((b) => b.textContent?.includes(text));
  assert.ok(found, `no button "${text}"`);
  return found;
};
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

  it('shows the empty state for no issues, and keeps the switch when every front is closed', async () => {
    await show([]);
    assert.ok(document.body.textContent?.includes(workItems.empty.title));
    await show([issue(1, { columnId: 2 })]);
    assert.ok(document.body.textContent?.includes(workItems.empty.title));
    await click('Show closed fronts (1)');
    assert.ok(button('Issue 1'));
  });
});
