import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { JSDOM } from 'jsdom';
import { NextIntlClientProvider } from 'next-intl';
import { RelativeTimeProvider } from '@/context/relativeTimeContext';
import type { IssueDetail } from '@/lib/api/endpoints/issues';
import type { ProjectDetail } from '@/lib/api/endpoints/projects';
import issue from '../../../../../messages/en/issue.json';
import { SESSION_LINKS, sessionWindowCases } from '../../../../../test/sessionWindowCases';
import IssueSessionsPanel from './IssueSessionsPanel';

const replacedGlobals = ['window', 'document', 'localStorage', 'IS_REACT_ACT_ENVIRONMENT'];
let saved: Map<string, PropertyDescriptor | undefined>;
let root: Root;

const LINK = 'https://claude.ai/code/session_demo';
const SESSIONS = [
  `main | idle | 2026-01-01T09:00:00Z | demo-laptop | | | ${LINK}`,
  'implement | running | 2026-01-01T10:00:00Z | demo-laptop | demo-shop | feat/demo-cart |',
].join('\n');

const project = {
  columns: [
    { id: 1, stateType: 'started' },
    { id: 2, stateType: 'completed' },
  ],
  customFields: [{ id: 5, name: 'Sessions', fieldType: 'text', options: [] }],
} as unknown as ProjectDetail;

const show = (value: string | null, columnId = 1) =>
  act(async () =>
    root.render(
      <NextIntlClientProvider locale="en" timeZone="UTC" messages={{ issue }}>
        <RelativeTimeProvider>
          <IssueSessionsPanel
            project={project}
            issue={
              {
                columnId,
                fields: [{ fieldId: 5, value, valueEnd: null, optionIds: [] }],
              } as unknown as IssueDetail
            }
          />
        </RelativeTimeProvider>
      </NextIntlClientProvider>,
    ),
  );

describe('IssueSessionsPanel', () => {
  beforeEach(() => {
    saved = new Map(
      replacedGlobals.map((name) => [name, Object.getOwnPropertyDescriptor(globalThis, name)]),
    );
    const { window } = new JSDOM('<div id="root"></div>', { url: 'http://web.test' });
    const globals: Record<string, unknown> = {
      window,
      document: window.document,
      localStorage: window.localStorage,
      IS_REACT_ACT_ENVIRONMENT: true,
    };
    for (const [name, value] of Object.entries(globals)) {
      Object.defineProperty(globalThis, name, { value, configurable: true, writable: true });
    }
    root = createRoot(document.getElementById('root')!);
  });

  afterEach(async () => {
    await act(async () => root.unmount());
    for (const [name, descriptor] of saved) {
      if (descriptor) Object.defineProperty(globalThis, name, descriptor);
      else delete (globalThis as Record<string, unknown>)[name];
    }
  });

  it('lists the sessions, and links the one with a conversation', async () => {
    await show(SESSIONS);
    assert.match(document.querySelector('button')?.textContent ?? '', /^Sessions2$/);
    const [main, implement] = document.querySelectorAll('li');
    const link = main.querySelector('a');
    assert.equal(link?.href, LINK);
    assert.match(
      link.textContent,
      /Main session \(opens in a new window\).*Idle.*ago.*demo-laptop$/,
    );
    assert.equal(implement.querySelector('a'), null);
    assert.match(
      implement.textContent,
      /^Implementation session.*Running.*ago.*demo-laptop · demo-shop · feat\/demo-cart$/,
    );
  });

  sessionWindowCases(() =>
    show(
      SESSION_LINKS.map(
        (link) => `main | idle | 2026-01-01T09:00:00Z | demo-laptop | | | ${link}`,
      ).join('\n'),
    ),
  );

  it('shows nothing without a session, or on a closed issue', async () => {
    await show(null);
    assert.equal(document.getElementById('root')?.innerHTML, '');
    await show('not a session');
    assert.equal(document.getElementById('root')?.innerHTML, '');
    await show(SESSIONS, 2);
    assert.equal(document.getElementById('root')?.innerHTML, '');
  });
});
