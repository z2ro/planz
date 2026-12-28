import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { act, type ReactNode } from 'react';
import type { Root } from 'react-dom/client';
import {
  environmentManager,
  MutationCache,
  QueryClient,
  QueryClientProvider,
} from '@tanstack/react-query';
import { JSDOM } from 'jsdom';
import { NextIntlClientProvider } from 'next-intl';
import { AppRouterContext } from 'next/dist/shared/lib/app-router-context.shared-runtime';
import { RelativeTimeProvider } from '@/context/relativeTimeContext';
import { SyncProvider } from '@/context/syncContext';
import type { Assignee, ProjectDetail } from '@/lib/api/endpoints/projects';
import type { TalkCommand, TalkItem, TalkMessage, TalkSession } from '@/utils/sessionTalk';
import common from '../messages/en/common.json';
import issue from '../messages/en/issue.json';
import issueLinks from '../messages/en/issueLinks.json';
import workItems from '../messages/en/workItems.json';

// What the tests of the session panel share: a browser, the route and the api behind it.

export const { spyOn } = createRequire(import.meta.url)('bun:test') as {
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
  'KeyboardEvent',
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

export const text = issue.sessions.talk;
export const LINK = 'https://claude.ai/code/session_demo';
export const KEY = 'demo-key-1';
export const OTHER_KEY = 'demo-key-2';
export const SINCE = '2026-01-01T09:00:00Z';
export const TALK_PATH = '/protected-media/issues/1/session-talk';

export const message = (
  id: string,
  body: string,
  patch: Partial<TalkMessage> = {},
): TalkMessage => ({
  id,
  at: '2026-01-01T09:05:00Z',
  type: 'agent',
  text: body,
  cut: false,
  ...patch,
});
export const command = (id: string, patch: Partial<TalkCommand> = {}): TalkCommand => ({
  id,
  at: '2026-01-01T09:06:00Z',
  type: 'tool',
  name: 'Bash',
  input: 'git status',
  output: 'nothing to commit',
  failed: false,
  cut: false,
  ...patch,
});
export const talk = (items: TalkItem[], patch: Partial<TalkSession> = {}): TalkSession => ({
  key: KEY,
  kind: 'main',
  branch: '',
  since: SINCE,
  items,
  ...patch,
});
export const agent = (name: string, patch: Partial<Assignee> = {}) =>
  ({
    userId: `a-${name}`,
    name: `${name} agent`,
    username: name,
    image: null,
    kind: 'agent',
    respondsToMention: true,
    restrictedToUserId: null,
    canAssign: true,
    ...patch,
  }) as Assignee;

export const demoProject = (patch: object = {}) =>
  ({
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
    columns: [
      { id: 1, name: 'Todo', stateType: 'unstarted', color: '#888888' },
      { id: 2, name: 'Done', stateType: 'completed', color: '#888888' },
    ],
    issueTypes: [],
    labels: [],
    labelGroups: [],
    customFields: [{ id: 5, name: 'Sessões', fieldType: 'text', issueTypeId: null, options: [] }],
    assignees: [agent('build')],
    viewer: { role: 'member', teamRole: null, via: 'member' },
    permissions: { work_items: { read: true, edit: true } },
    issues: [],
    ...patch,
  }) as unknown as ProjectDetail;

export interface Browser {
  root: Root;
  client: QueryClient;
  // The answers of the route and of the comment the box sends; each can be replaced.
  route: (path: string) => Response | Promise<Response>;
  comment: () => Response | Promise<Response>;
  // The answer to a field value the page writes.
  write: () => Response | Promise<Response>;
  // Any other answer of the api, by path.
  api: Record<string, unknown>;
  // The addresses asked for.
  asked: string[];
  posted: unknown[];
  toasts: string[];
  reads: () => number;
  show: (page: ReactNode) => Promise<void>;
  close: () => Promise<void>;
}

export async function openBrowser({ sessionTalk = true } = {}): Promise<Browser> {
  const saved = new Map(
    replacedGlobals.map((name) => [name, Object.getOwnPropertyDescriptor(globalThis, name)]),
  );
  const dom = new JSDOM('<!doctype html><div id="root"></div>', {
    url: 'https://plan.test/',
    pretendToBeVisual: true,
  });
  const { window } = dom;
  window.Range.prototype.getClientRects = () => [] as never;
  window.Range.prototype.getBoundingClientRect = () => new window.DOMRect();
  window.Element.prototype.scrollIntoView = () => {};
  window.__ITSAPLAN_ENV__ = {
    apiUrl: 'https://api.test',
    privacyUrl: '',
    termsUrl: '',
    ...(sessionTalk && { sessionTalk }),
  };
  class Observer {
    observe() {}
    unobserve() {}
    disconnect() {}
  }

  const browser = {
    route: () => Response.json(null, { status: 404 }),
    comment: () => Response.json({ id: 9 }, { status: 201 }),
    write: () => Response.json({ ok: true }),
    api: {},
    asked: [],
    posted: [],
    toasts: [],
  } as unknown as Browser;
  const values: Record<string, unknown> = {
    fetch: async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = new URL(String(input), window.location.href);
      browser.asked.push(url.pathname);
      if (url.pathname.endsWith('/session-talk')) return browser.route(url.pathname);
      if (init?.method === 'POST' && url.pathname.endsWith('/comments')) {
        browser.posted.push({ path: url.pathname, ...JSON.parse(String(init.body)) });
        return browser.comment();
      }
      if (init?.method === 'PUT') {
        browser.posted.push({ path: url.pathname, ...JSON.parse(String(init.body)) });
        return browser.write();
      }
      return Response.json(browser.api[url.pathname] ?? null);
    },
    ResizeObserver: Observer,
    IntersectionObserver: Observer,
    IS_REACT_ACT_ENVIRONMENT: true,
  };
  for (const name of domGlobals) values[name] = window[name as keyof typeof window];
  for (const [name, value] of Object.entries(values))
    Object.defineProperty(globalThis, name, { configurable: true, writable: true, value });

  setCoarsePointer(false);
  // The query client took this for a server, with no timers, when it loaded without a window.
  environmentManager.setIsServer(() => false);
  const auth = await import('@/lib/auth-client');
  const viewer = {
    data: { user: { id: 'u-ada', name: 'Ada Example', username: 'ada' } },
  } as unknown as ReturnType<typeof auth.useSession>;
  const spy = spyOn(auth, 'useSession').mockImplementation(() => viewer);
  const { createRoot } = await import('react-dom/client');
  const root = createRoot(document.getElementById('root')!);
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
    mutationCache: new MutationCache({
      onError: (error) => void browser.toasts.push(error.message),
    }),
  });

  return Object.assign(browser, {
    root,
    client,
    reads: () => browser.asked.filter((path) => path === TALK_PATH).length,
    show: async (page: ReactNode) => {
      await act(async () =>
        root.render(
          <AppRouterContext.Provider value={{ push() {}, prefetch() {} } as never}>
            <QueryClientProvider client={client}>
              <NextIntlClientProvider
                locale="en"
                timeZone="UTC"
                messages={{ common, issue, issueLinks, workItems }}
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
      await wait();
    },
    close: async () => {
      await act(async () => root.unmount());
      // Radix gives the focus back, and the editors are destroyed, on a timer after unmount.
      await new Promise((resolve) => setTimeout(resolve, 10));
      client.clear();
      spy.mockRestore();
      window.close();
      for (const [name, descriptor] of saved) {
        if (descriptor) Object.defineProperty(globalThis, name, descriptor);
        else Reflect.deleteProperty(globalThis, name);
      }
    },
  });
}

export const wait = (ms = 20) => act(() => new Promise<void>((resolve) => setTimeout(resolve, ms)));

export const serve = (...sessions: TalkSession[]) => {
  const body = { version: 1, updatedAt: '2026-01-01T10:00:00Z', sessions };
  return () => Response.json(body);
};

export const dialog = () => document.querySelector<HTMLElement>('[role="dialog"]');
export const panelText = () => dialog()?.textContent ?? '';
export function control(name: string, within: ParentNode = document) {
  const found = [...within.querySelectorAll<HTMLElement>('button, a')].find(
    (each) => each.getAttribute('aria-label') === name || each.textContent?.includes(name),
  );
  assert.ok(found, `no control "${name}"`);
  return found;
}
export async function press(target: HTMLElement) {
  target.focus();
  await act(async () => target.click());
  await wait();
}
// Makes a finger or a mouse the main pointer.
export function setCoarsePointer(coarse: boolean) {
  window.matchMedia = (query) =>
    ({
      matches: coarse && query === '(pointer: coarse)',
      addEventListener() {},
      removeEventListener() {},
    }) as never;
}
// Presses a key in the box, and says whether the box itself would act on it.
export async function pressKey(box: HTMLElement, init: KeyboardEventInit) {
  let left = true;
  await act(async () => {
    left = box.dispatchEvent(
      new window.KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init }),
    );
  });
  return left;
}
export async function escape() {
  await act(
    async () =>
      void (document.activeElement ?? document.body).dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }),
      ),
  );
  await wait();
}
