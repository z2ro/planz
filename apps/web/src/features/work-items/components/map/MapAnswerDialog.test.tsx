import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { act, type ReactNode } from 'react';
import type { Root } from 'react-dom/client';
import { MutationCache, QueryClient, QueryClientProvider, useQuery } from '@tanstack/react-query';
import { JSDOM } from 'jsdom';
import { NextIntlClientProvider } from 'next-intl';
import { AppRouterContext } from 'next/dist/shared/lib/app-router-context.shared-runtime';
import { toast } from 'sonner';
import { RelativeTimeProvider } from '@/context/relativeTimeContext';
import { SyncProvider } from '@/context/syncContext';
import { useLiveRefresh } from '@/hooks/useLiveRefresh';
import type { FeedItem, FeedPage } from '@/lib/api/endpoints/activity';
import type { BoardIssue } from '@/lib/api/endpoints/issues';
import type { ProjectDetail } from '@/lib/api/endpoints/projects';
import { qk } from '@/services/queryKeys';
import { EMPTY_FILTER_SET } from '@/utils/filters';
import { defaultViewSettings } from '@/utils/viewSettings';
import common from '../../../../../messages/en/common.json';
import issueMessages from '../../../../../messages/en/issue.json';
import issueLinks from '../../../../../messages/en/issueLinks.json';
import workItems from '../../../../../messages/en/workItems.json';
import germanWorkItems from '../../../../../messages/de/workItems.json';
import { pressKey, setCoarsePointer } from '../../../../../test/sessionTalk';

const { spyOn } = createRequire(import.meta.url)('bun:test') as {
  spyOn: <T extends object, K extends keyof T>(
    target: T,
    key: K,
  ) => { mockImplementation: (run: T[K]) => { mockRestore: () => void } };
};

const text = workItems.map.answer;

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
  'getComputedStyle',
  'MutationObserver',
  'requestAnimationFrame',
  'cancelAnimationFrame',
];
const replacedGlobals = [...domGlobals, 'fetch', 'ResizeObserver', 'IS_REACT_ACT_ENVIRONMENT'];

const comment = (id: number, body: string, patch: Partial<FeedItem> = {}) =>
  ({
    id,
    issueId: 1,
    kind: 'comment',
    replyToId: null,
    actorUserId: 'a-build',
    actorName: 'Build agent',
    actorSource: null,
    body,
    createdAt: `2026-01-01T00:${String(id).padStart(2, '0')}:00.000Z`,
    editedAt: null,
    reactions: [],
    repositoryComment: null,
    ...patch,
  }) as FeedItem;
const QUESTION = comment(10, 'Deploy the **demo** build, @ada?\n\nApproved = deploy to staging');
const CARD = {
  id: 1,
  projectId: 1,
  identifier: 'DEMO-1',
  title: 'Release the demo',
  columnId: 1,
  parentId: null,
  links: [],
  checklists: [],
  fieldValues: [{ fieldId: 5, value: 'ada', valueEnd: null, optionIds: [] }],
} as unknown as BoardIssue;
// A card whose question stands only in its field.
const FIELD_CARD = {
  ...CARD,
  fieldValues: [
    ...CARD.fieldValues,
    { fieldId: 6, value: 'Which plan do we take?', valueEnd: null, optionIds: [] },
  ],
} as BoardIssue;
const fieldCard = (value: string, waitingOn = 'ada', patch: Partial<BoardIssue> = {}) =>
  ({
    ...FIELD_CARD,
    fieldValues: [
      { ...FIELD_CARD.fieldValues[0], value: waitingOn },
      { ...FIELD_CARD.fieldValues[1], value },
    ],
    ...patch,
  }) as BoardIssue;
// A change of the question field, in the minute of the comment with the same id.
const fieldSet = (id: number, value: string | null, subject = { value: 'Question', id: 6 }) =>
  comment(id, '', {
    kind: 'activity',
    body: null,
    action: 'field',
    payload: { subject, ...(value !== null && { to: { value } }) },
  });
const AGENT = {
  userId: 'a-build',
  name: 'Build agent',
  username: 'build',
  kind: 'agent',
  image: null,
  respondsToMention: true,
  canAssign: true,
};
const OTHER_CARD = { ...CARD, id: 2, identifier: 'DEMO-2', fieldValues: [] };

let dom: JSDOM;
// Loaded once there is a window.
let MapView: typeof import('./MapView').default;
let root: Root;
let client: QueryClient;
let saved: Map<string, PropertyDescriptor | undefined>;
let restore: (() => void)[];
let toasts: string[];
let opened: number[];
// The feed as pages of top-level comments, each with its replies.
let pages: FeedItem[][];
// The change log, which has its own filter.
let history: FeedItem[];
let posted: { url: string; body: unknown }[];
let postResponse: () => Promise<Response>;
// The cards of the map, and what the server holds for the first when it is not the same.
let onBoard: BoardIssue[];
let stored: BoardIssue | null;
// The marker of the issue, which every comment moves.
let issueRev: number;
let revReads: string[];

const wait = (ms = 20) => act(() => new Promise<void>((resolve) => setTimeout(resolve, ms)));

function feedPage(url: URL): FeedPage {
  const cursor = url.searchParams.get('cursor');
  if (url.searchParams.get('filter') === 'history') {
    const { ts } = JSON.parse(cursor!) as { ts: string };
    const items = history
      .filter((entry) => entry.createdAt < ts)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .slice(0, Number(url.searchParams.get('limit')));
    return { items, nextCursor: null };
  }
  assert.equal(url.searchParams.get('filter'), 'comments');
  const index = cursor ? (JSON.parse(cursor) as { id: number }).id : 0;
  return {
    items: pages[index] ?? [],
    nextCursor: index + 1 < pages.length ? { ts: 'next', id: index + 1 } : null,
  };
}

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
  // jsdom has none, and xyflow reads the zoom from it when a card changes its kind.
  Object.assign(dom.window, {
    DOMMatrixReadOnly: class {
      m22 = 1;
    },
  });
  dom.window.__ITSAPLAN_ENV__ = { apiUrl: 'https://api.test', privacyUrl: '', termsUrl: '' };
  const values: Record<string, unknown> = {
    fetch: async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = new URL(String(input));
      if (url.pathname.endsWith('/feed')) return Response.json(feedPage(url));
      if (init?.method === 'POST' && url.pathname.endsWith('/comments')) {
        posted.push({ url: url.pathname, body: JSON.parse(String(init.body)) });
        issueRev++;
        return postResponse();
      }
      if (url.pathname === '/issues/1') {
        const { fieldValues: fields, ...issue } = stored ?? onBoard[0];
        return Response.json({ ...issue, fieldValues: [], fields });
      }
      if (url.pathname === '/sync/rev') {
        revReads.push(url.searchParams.get('scopes')!);
        return Response.json({ revs: { 'issue:1': String(issueRev) } });
      }
      return Response.json(null);
    },
    ResizeObserver: class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
    IS_REACT_ACT_ENVIRONMENT: true,
  };
  for (const name of domGlobals) values[name] = dom.window[name as keyof typeof dom.window];
  for (const [name, value] of Object.entries(values))
    Object.defineProperty(globalThis, name, { configurable: true, writable: true, value });

  setCoarsePointer(false);
  toasts = [];
  opened = [];
  posted = [];
  stored = null;
  issueRev = 1;
  revReads = [];
  pages = [[QUESTION]];
  history = [];
  postResponse = async () => Response.json(comment(99, 'sent'), { status: 201 });
  client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
    mutationCache: new MutationCache({ onError: (error) => void toasts.push(error.message) }),
  });
  const auth = await import('@/lib/auth-client');
  const session = {
    data: { user: { id: 'u-ada', name: 'Ada Example', username: 'ada' } },
  } as unknown as ReturnType<typeof auth.useSession>;
  const sessionSpy = spyOn(auth, 'useSession').mockImplementation(() => session);
  const toastSpy = spyOn(toast, 'success').mockImplementation(((message: string) =>
    toasts.push(message)) as typeof toast.success);
  restore = [() => sessionSpy.mockRestore(), () => toastSpy.mockRestore()];
  ({ default: MapView } = await import('./MapView'));
  const { createRoot } = await import('react-dom/client');
  root = createRoot(document.getElementById('root')!);
});

afterEach(async () => {
  await act(async () => root.unmount());
  await wait(5);
  client.clear();
  for (const undo of restore) undo();
  dom.window.close();
  for (const [name, descriptor] of saved) {
    if (descriptor) Object.defineProperty(globalThis, name, descriptor);
    else Reflect.deleteProperty(globalThis, name);
  }
});

function mapOf({
  readOnly = false,
  canEdit = true,
  issues = [CARD],
  visible = undefined as BoardIssue[] | undefined,
  agents = [AGENT],
} = {}) {
  onBoard = issues;
  const project = {
    project: {
      id: 1,
      ref: 'demo.DEMO',
      name: 'Demo',
      subtasksEnabled: true,
      checklistsEnabled: true,
    },
    columns: [{ id: 1, name: 'Todo', stateType: 'unstarted', color: '#888888' }],
    customFields: [
      { id: 5, name: 'Waiting on', fieldType: 'text', options: [] },
      { id: 6, name: 'Question', fieldType: 'text', options: [] },
    ],
    assignees: [{ userId: 'u-ada', name: 'Ada Example', kind: 'member', image: null }, ...agents],
    viewer: { role: 'member' },
    permissions: { work_items: { edit: canEdit } },
    issues: visible ?? issues,
  } as unknown as ProjectDetail;
  return (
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
  );
}

async function render(page: ReactNode, messages = workItems) {
  await act(async () =>
    root.render(
      <AppRouterContext.Provider value={{ push() {}, prefetch() {} } as never}>
        <QueryClientProvider client={client}>
          <NextIntlClientProvider
            locale="en"
            timeZone="UTC"
            messages={{ common, issue: issueMessages, issueLinks, workItems: messages }}
          >
            <SyncProvider>
              <RelativeTimeProvider>{page}</RelativeTimeProvider>
            </SyncProvider>
          </NextIntlClientProvider>
        </QueryClientProvider>
      </AppRouterContext.Provider>,
    ),
  );
}

const show = ({
  messages = workItems,
  beside = null as ReactNode,
  ...map
}: { messages?: typeof workItems; beside?: ReactNode } & Parameters<typeof mapOf>[0] = {}) =>
  render(
    <>
      {beside}
      {mapOf(map)}
    </>,
    messages,
  );

const dialog = () => document.querySelector<HTMLElement>('[role="dialog"]');
const box = () => dialog()?.querySelector('textarea') ?? null;
const findButton = (scope: ParentNode | null, label: string) =>
  [...(scope?.querySelectorAll('button') ?? [])].find((b) => b.textContent?.trim() === label);

function button(label: string): HTMLButtonElement {
  const found = findButton(dialog(), label);
  assert.ok(found, `no button "${label}" in the dialog`);
  return found;
}

async function click(element: HTMLElement) {
  await act(async () => element.click());
  await wait();
}

async function open(label: string, messages = workItems, map: Parameters<typeof mapOf>[0] = {}) {
  await show({ messages, ...map });
  const card = findButton(document.getElementById('root'), label);
  assert.ok(card, `no button "${label}" on the card`);
  await click(card);
  assert.ok(dialog());
}

async function type(value: string) {
  const area = box()!;
  const { set } = Object.getOwnPropertyDescriptor(
    dom.window.HTMLTextAreaElement.prototype,
    'value',
  )!;
  await act(async () => {
    set!.call(area, value);
    area.dispatchEvent(new dom.window.Event('input', { bubbles: true }));
  });
}

const boardIsEmpty = () =>
  document.getElementById('root')!.textContent!.includes(workItems.empty.title);

const shows = (value: string) => dialog()?.textContent?.includes(value) ?? false;

describe('answering from the map', () => {
  it('offers no buttons on a read-only board or to a viewer who may not comment', async () => {
    for (const props of [{ readOnly: true }, { canEdit: false }]) {
      await show(props);
      assert.ok(document.body.textContent?.includes(workItems.map.kinds.waitingOnYou));
      assert.equal(findButton(document, text.approve), undefined);
      assert.equal(findButton(document, text.reply), undefined);
    }
  });

  it('opens the dialog from a button without opening the issue, which the card still does', async () => {
    await open(text.approve);
    assert.deepEqual(opened, []);
    assert.ok(shows('DEMO-1') && shows('Release the demo'));
    assert.equal(dialog()!.querySelector('strong')?.textContent, 'demo');
    await act(async () => findButton(document, workItems.map.kinds.waitingOnYou)!.click());
    assert.deepEqual(opened, [1]);
  });

  for (const [board, others] of [
    ['keeps other cards', [OTHER_CARD]],
    ['is left empty', []],
  ] as const)
    it(`stays closed when the card leaves and comes back, on a board that ${board}`, async () => {
      await open(text.reply);
      await show({ issues: [...others] });
      await wait();
      assert.ok(!dialog(), 'the dialog outlived its card');
      await show({ issues: [CARD, ...others] });
      await wait();
      assert.ok(!dialog(), 'the dialog opened by itself');
      await click(findButton(document.getElementById('root'), text.reply)!);
      assert.ok(dialog());
    });

  for (const [hidden, visible] of [
    ['every card', []],
    ['only its card', [OTHER_CARD]],
  ] as const)
    it(`keeps the dialog and the typed text while a filter hides ${hidden}`, async () => {
      const issues = [CARD, OTHER_CARD];
      await open(text.reply);
      await type('Wait for Monday');
      await show({ issues, visible: [...visible] });
      await wait();
      assert.equal(box()?.value, 'Wait for Monday');
      assert.equal(boardIsEmpty(), visible.length === 0);
      await show({ issues });
      await wait();
      assert.equal(box()?.value, 'Wait for Monday');
      assert.ok(!boardIsEmpty());
    });

  it('stays closed when the card returns after a close on an empty board', async () => {
    await open(text.reply);
    await show({ visible: [] });
    await wait();
    await click(dialog()!.querySelector<HTMLElement>('button[aria-label="Close"]')!);
    assert.ok(!dialog());
    assert.ok(boardIsEmpty());
    await show();
    await wait();
    assert.ok(!dialog(), 'the dialog opened by itself');
  });

  it('keeps the dialog and the typed text when a refresh keeps the card', async () => {
    await open(text.reply);
    await type('Wait for Monday');
    await show({ issues: [{ ...CARD }, OTHER_CARD] });
    await wait();
    assert.equal(box()?.value, 'Wait for Monday');
  });

  it('keeps the focus on the dialog itself for Approve', async () => {
    await open(text.approve);
    assert.ok(findButton(dialog(), text.approve));
    assert.equal(document.activeElement, dialog());
  });

  it('puts the caret in the box for Reply', async () => {
    await open(text.reply);
    assert.equal(document.activeElement, box());
  });

  it('approves with a reply to the question, then closes', async () => {
    await open(text.approve);
    await click(button(text.approve));
    assert.deepEqual(posted, [
      { url: '/issues/1/comments', body: { body: 'Approved', replyToId: 10 } },
    ]);
    assert.equal(dialog(), null);
    assert.deepEqual(toasts, [text.sent]);
  });

  it('says what approving means, and sends the word of the line in any interface language', async () => {
    const german = germanWorkItems.map.answer;
    for (const [word, messages, labels] of [
      ['Aprovado', workItems, text],
      ['Approved', germanWorkItems, german],
      ['Aprovado', germanWorkItems, german],
    ] as const) {
      pages = [[comment(10, `Deploy, @ada?\n**${word.toLowerCase()} = deploy to staging**`)]];
      await open(labels.approve, messages);
      assert.ok(shows(`${labels.approvingMeans} deploy to staging`));
      await click(button(labels.approve));
      assert.deepEqual(posted.at(-1)?.body, { body: word, replyToId: 10 });
    }
  });

  it('takes only a reply when no comment has a known ending', async () => {
    pages = [[comment(10, 'Done, @ada')]];
    await open(text.approve);
    assert.equal(findButton(dialog(), text.approve), undefined);
    assert.ok(!shows(text.approvingMeans));
    await type('Thanks');
    await click(button(text.reply));
    assert.deepEqual(posted[0].body, { body: 'Thanks', replyToId: 10 });
  });

  it('sends the viewer to the conversation for a question that asks for it', async () => {
    pages = [[comment(10, 'Which plan, @ada?\n`Answer in the conversation`')]];
    await open(text.reply);
    assert.ok(shows('Which plan') && shows(text.inConversation));
    assert.equal(findButton(dialog(), text.approve), undefined);
    assert.equal(findButton(dialog(), text.reply), undefined);
    assert.equal(box(), null);
    await click(button(text.openIssue));
    assert.deepEqual(opened, [1]);
  });

  it('shows the answer to a question for the conversation without offering another', async () => {
    pages = [
      [
        comment(10, 'Which plan, @ada?\nAnswer in the conversation'),
        comment(12, 'The small one', { actorUserId: 'u-ada', replyToId: 10 }),
      ],
    ];
    await open(text.reply);
    assert.ok(shows(text.inConversation) && shows('The small one'));
    assert.ok(!shows(text.answered));
  });

  it('sends the typed text, and takes no approval beside it nor an empty reply', async () => {
    await open(text.reply);
    assert.equal(button(text.reply).disabled, true);
    await type('   ');
    assert.equal(button(text.reply).disabled, true);
    assert.equal(button(text.approve).disabled, false);
    await type(' Wait for Monday ');
    assert.equal(button(text.approve).disabled, true);
    await click(button(text.approve));
    assert.equal(posted.length, 0);
    await click(button(text.reply));
    assert.deepEqual(posted[0].body, { body: 'Wait for Monday', replyToId: 10 });
  });

  it('replies to the question that asks for an answer on the card, not to a newer summary', async () => {
    pages = [
      [
        comment(12, 'Resumo de 30/12 @ada\n\nDois planos prontos.'),
        comment(10, '@ada qual plano?\n\nResponda neste card: "1" ou "2".'),
      ],
    ];
    await open(text.reply);
    assert.ok(shows('qual plano?') && !shows('Dois planos'));
    assert.equal(findButton(dialog(), text.approve), undefined);
    await type('1');
    await click(button(text.reply));
    assert.deepEqual(posted[0].body, { body: '1', replyToId: 10 });
  });

  it('reads every page for the question, and prefers a top-level one to a newer reply', async () => {
    pages = [[comment(30, 'Done, @ada')], [comment(5, '@ada older?\nApproved = go')]];
    await open(text.approve);
    assert.ok(shows('older?') && !shows('Done'));
    await click(button(text.approve));
    assert.deepEqual(posted[0].body, { body: 'Approved', replyToId: 5 });
    pages = [
      [comment(20, '@ada first')],
      [comment(1, 'Started'), comment(31, '@ada newest', { replyToId: 1 })],
    ];
    await open(text.reply);
    assert.ok(shows('first') && !shows('newest'));
  });

  it('shows an edited question without Approve', async () => {
    pages = [[{ ...QUESTION, editedAt: '2026-01-02T00:00:00.000Z' }]];
    await open(text.approve);
    assert.ok(shows('Deploy the') && shows(text.edited) && !shows(text.approvingMeans));
    assert.equal(findButton(dialog(), text.approve), undefined);
    await type('Ask again');
    assert.equal(button(text.reply).disabled, false);
  });

  it('sends nothing when a newer question arrived, and shows it', async () => {
    await open(text.approve);
    pages = [[comment(11, 'Delete the demo, @ada?\nApproved = delete it'), QUESTION]];
    await click(button(text.approve));
    assert.equal(posted.length, 0);
    assert.ok(shows(text.changed) && shows('Delete the demo') && !shows('Deploy the'));
    assert.ok(shows(`${text.approvingMeans} delete it`));
    await click(button(text.approve));
    assert.deepEqual(posted[0].body, { body: 'Approved', replyToId: 11 });
  });

  it('sends nothing when the question was edited or deleted meanwhile, and keeps the text', async () => {
    await open(text.reply);
    await type('Yes');
    pages = [
      [
        {
          ...QUESTION,
          body: 'Drop it, @ada?\nApproved = drop',
          editedAt: '2026-01-02T00:00:00.000Z',
        },
      ],
    ];
    await click(button(text.reply));
    assert.ok(shows(text.changed) && shows('Drop it') && shows(text.edited));
    assert.equal(findButton(dialog(), text.approve), undefined);
    pages = [[]];
    await click(button(text.reply));
    assert.ok(shows(text.gone) && shows(text.noQuestion));
    assert.equal(box()!.value, 'Yes');
    assert.equal(posted.length, 0);
  });

  it('says there is no question and offers the issue', async () => {
    pages = [[comment(1, '@ada look', { actorUserId: 'u-bob' })]];
    await open(text.approve);
    assert.ok(shows(text.noQuestion));
    assert.equal(findButton(dialog(), text.approve), undefined);
    assert.equal(box(), null);
    await click(button(text.openIssue));
    assert.deepEqual(opened, [1]);
    assert.equal(dialog(), null);
  });

  it('shows the answer already given and takes another', async () => {
    pages = [[QUESTION, comment(12, 'Go ahead', { actorUserId: 'u-ada', replyToId: 10 })]];
    await open(text.approve);
    assert.ok(shows(text.answered) && shows('Go ahead'));
    await click(button(text.approve));
    assert.equal(posted.length, 1);
  });

  it('sends once for two clicks, and stays open while sending', async () => {
    let respond = (_response: Response) => {};
    postResponse = () => new Promise((resolve) => (respond = resolve));
    await open(text.approve);
    await act(async () => {
      const approve = button(text.approve);
      approve.click();
      approve.click();
    });
    await wait();
    assert.equal(button(text.approve).disabled, true);
    assert.equal(button(text.reply).disabled, true);
    await click(dialog()!.querySelector<HTMLElement>('button[aria-label="Close"]')!);
    assert.ok(dialog());
    await act(async () => respond(Response.json(comment(99, 'sent'), { status: 201 })));
    await wait();
    assert.equal(posted.length, 1);
    assert.equal(dialog(), null);
  });

  it('sends the reply with Enter, trimmed, and never the approval', async () => {
    await open(text.reply);
    await pressKey(box()!, { key: 'Enter' });
    await type('   ');
    await pressKey(box()!, { key: 'Enter' });
    await wait();
    assert.equal(posted.length, 0);
    await type(' Wait for Monday ');
    assert.equal(await pressKey(box()!, { key: 'Enter' }), false);
    await wait();
    assert.deepEqual(posted[0].body, { body: 'Wait for Monday', replyToId: 10 });
    assert.equal(dialog(), null);
  });

  it('leaves Shift+Enter and the Enter of an input method to the box', async () => {
    await open(text.reply);
    await type('Wait');
    assert.equal(await pressKey(box()!, { key: 'Enter', shiftKey: true }), true);
    assert.equal(await pressKey(box()!, { key: 'Enter', isComposing: true }), true);
    assert.equal(await pressKey(box()!, { key: 'Enter', keyCode: 229 }), true);
    await wait();
    assert.equal(posted.length, 0);
    assert.ok(dialog());
  });

  it('leaves Enter to the box on a phone, where the button sends', async () => {
    setCoarsePointer(true);
    await open(text.reply);
    await type('Wait');
    assert.equal(await pressKey(box()!, { key: 'Enter' }), true);
    await wait();
    assert.equal(posted.length, 0);
    await click(button(text.reply));
    assert.equal(posted.length, 1);
  });

  it('sends once for two quick Enters', async () => {
    let respond = (_response: Response) => {};
    postResponse = () => new Promise((resolve) => (respond = resolve));
    await open(text.reply);
    await type('Yes');
    await pressKey(box()!, { key: 'Enter' });
    await pressKey(box()!, { key: 'Enter' });
    await wait();
    await pressKey(box()!, { key: 'Enter' });
    await act(async () => respond(Response.json(comment(99, 'sent'), { status: 201 })));
    await wait();
    assert.equal(posted.length, 1);
  });

  it('does not send the text of a held Enter to a question that changed', async () => {
    await open(text.reply);
    await type('Yes');
    pages = [[comment(11, 'Delete the demo, @ada?\nApproved = delete it'), QUESTION]];
    await pressKey(box()!, { key: 'Enter' });
    await wait();
    assert.ok(shows(text.changed));
    await pressKey(box()!, { key: 'Enter', repeat: true });
    await wait();
    assert.equal(posted.length, 0);
  });

  for (const [how, answerAgain] of [
    [
      'the text changes',
      async () => {
        await type('No');
        await pressKey(box()!, { key: 'Enter' });
      },
    ],
    ['the button is pressed', () => click(button(text.reply))],
  ] as const)
    it(`takes no Enter for a question that changed until ${how}`, async () => {
      await open(text.reply);
      await type('Yes');
      pages = [[comment(11, 'Delete the demo, @ada?\nApproved = delete it'), QUESTION]];
      await pressKey(box()!, { key: 'Enter' });
      await wait();
      assert.ok(shows(text.changed));
      await pressKey(box()!, { key: 'Enter' });
      await wait();
      assert.equal(posted.length, 0);
      assert.ok(dialog());
      await answerAgain();
      await wait();
      assert.equal(posted.length, 1);
      assert.equal(dialog(), null);
    });

  it('sends nothing with Enter once the question takes no reply', async () => {
    await open(text.reply);
    await type('Yes');
    pages = [[comment(11, 'Which plan, @ada?\nAnswer in the conversation')]];
    await click(button(text.reply));
    assert.ok(shows(text.inConversation));
    assert.equal(box()?.value, 'Yes');
    await pressKey(box()!, { key: 'Enter' });
    await wait();
    assert.equal(posted.length, 0);
  });

  it('reads the board again right after a send, and after a later comment of the agent', async () => {
    let boardReads = 0;
    const Board = () => {
      useQuery({ queryKey: qk.boardIssues('demo.DEMO'), queryFn: () => ++boardReads });
      return null;
    };
    await show({ beside: <Board /> });
    await wait();
    assert.deepEqual([boardReads, revReads], [1, ['issue:1']]);
    await click(findButton(document.getElementById('root'), text.reply)!);
    await type('Yes');
    await pressKey(box()!, { key: 'Enter' });
    await wait(50);
    assert.equal(boardReads, 2);

    await show({ beside: <Board />, issues: [{ ...CARD, answered: true }] });
    assert.ok(findButton(document, workItems.map.answeredWaiting));
    issueRev++;
    await act(() => client.invalidateQueries({ queryKey: qk.syncRevs }));
    await wait(50);
    assert.equal(boardReads, 3);
  });

  // The board query of the Shell, which stays while the views below it change.
  describe('after a comment made while the map was not shown', () => {
    let boardReads: number;
    let answered: boolean;
    let view: 'map' | 'public map' | 'issue' | 'kanban';
    const ids = [1, 2];

    function Shell() {
      const { data } = useQuery({
        queryKey: qk.boardIssues('demo.DEMO'),
        queryFn: async () => {
          boardReads++;
          return ids.map((id) => ({ ...CARD, id, answered }));
        },
        refetchOnMount: false,
      });
      useLiveRefresh({ scope: view === 'issue' ? 'issue:1' : null, targets: [] });
      if (!data || view === 'issue' || view === 'kanban') return null;
      return mapOf({ issues: data, readOnly: view === 'public map' });
    }
    async function go(to: typeof view) {
      view = to;
      await render(<Shell />);
      await wait(50);
    }
    const quiet = () => findButton(document, workItems.map.answeredWaiting);
    const loud = () => findButton(document, workItems.map.kinds.waitingOnYou);
    const answerElsewhere = () => {
      answered = true;
      issueRev++;
    };

    beforeEach(() => {
      boardReads = 0;
      answered = false;
    });

    it('reads the board once when the map opens after another view', async () => {
      await go('kanban');
      assert.equal(boardReads, 1);
      answerElsewhere();
      await go('map');
      assert.ok(quiet() && !loud());
      assert.equal(boardReads, 2);
      // The next poll finds nothing new.
      await act(() => client.invalidateQueries({ queryKey: qk.syncRevs }));
      await wait(50);
      assert.equal(boardReads, 2);
    });

    it('reads the board once when the person returns from the issue', async () => {
      await go('map');
      assert.ok(loud() && !quiet());
      await go('issue');
      const before = boardReads;
      answerElsewhere();
      await act(() => client.invalidateQueries({ queryKey: qk.syncRevs }));
      await wait(50);
      assert.equal(boardReads, before);
      await go('map');
      assert.ok(quiet() && !loud());
      assert.equal(boardReads, before + 1);
    });

    it('reads nothing on a read-only map', async () => {
      await go('kanban');
      await go('public map');
      assert.ok(loud());
      assert.equal(boardReads, 1);
      assert.deepEqual(revReads, []);
    });
  });

  describe('a question that stands only in the field', () => {
    const openField = (label = text.reply, map: Parameters<typeof mapOf>[0] = {}) =>
      open(label, workItems, { issues: [FIELD_CARD], ...map });

    beforeEach(() => {
      pages = [[comment(1, '@build start', { actorUserId: 'u-ada' })]];
    });

    it('shows its text and takes a reply, without Approve', async () => {
      await openField(text.approve);
      assert.ok(shows('Which plan do we take?') && !shows(text.noQuestion));
      assert.equal(findButton(dialog(), text.approve), undefined);
      assert.equal(button(text.reply).disabled, true);
      await type(' The small one ');
      await click(button(text.reply));
      assert.deepEqual(posted, [
        { url: '/issues/1/comments', body: { body: '@build\n\nThe small one' } },
      ]);
      assert.equal(dialog(), null);
      assert.deepEqual(toasts, [text.sent]);
    });

    it('sends with Enter, and takes another reply once answered', async () => {
      await openField(text.reply, { issues: [{ ...FIELD_CARD, answered: true }] });
      assert.equal(document.activeElement, box());
      await type('The small one');
      await pressKey(box()!, { key: 'Enter' });
      await wait();
      assert.deepEqual(posted[0].body, { body: '@build\n\nThe small one' });
      assert.equal(dialog(), null);
    });

    it('sends nothing when an agent asked in a comment meanwhile, and shows it', async () => {
      await openField();
      await type('The small one');
      pages = [[QUESTION]];
      await pressKey(box()!, { key: 'Enter' });
      await wait();
      assert.equal(posted.length, 0);
      assert.ok(shows(text.changed) && shows('Deploy the') && !shows('Which plan'));
      assert.equal(box()!.value, 'The small one');
      await click(button(text.reply));
      assert.deepEqual(posted[0].body, { body: 'The small one', replyToId: 10 });
    });

    it('shows a text the board changed, and sends no answer typed before it was seen', async () => {
      await openField();
      await type('The small one');
      for (const next of ['Delete production?', 'Delete the backups?']) {
        await show({ issues: [fieldCard(next)] });
        assert.ok(shows(text.changed) && shows(next) && !shows('Which plan'));
        assert.equal(box()!.value, 'The small one');
        assert.notEqual(document.activeElement, box());
        await pressKey(box()!, { key: 'Enter' });
        await wait();
        assert.equal(posted.length, 0);
        // An edit for this text does not count for the next one.
        await type('The small one.');
        await type('The small one');
      }
      await type('No');
      await pressKey(box()!, { key: 'Enter' });
      await wait();
      assert.deepEqual(posted[0].body, { body: '@build\n\nNo' });
    });

    it('sends nothing when the text changed only on the server, and shows it', async () => {
      await openField();
      await type('The small one');
      stored = fieldCard('Delete production?');
      for (let press = 0; press < 2; press++) {
        await pressKey(box()!, { key: 'Enter' });
        await wait();
        assert.equal(posted.length, 0);
        assert.ok(shows(text.changed) && shows('Delete production?') && !shows('Which plan'));
        assert.equal(box()!.value, 'The small one');
      }
      // The board follows, with nothing new to read.
      await show({ issues: [stored] });
      await click(button(text.reply));
      assert.deepEqual(posted[0].body, { body: '@build\n\nThe small one' });
    });

    it('follows the board again after a refused send, also back to the first text', async () => {
      await openField();
      await type('The small one');
      stored = fieldCard('Delete production?');
      await click(button(text.reply));
      assert.ok(shows('Delete production?'));
      await show({ issues: [stored] });
      stored = null;
      await show({ issues: [fieldCard('Which plan do we take?')] });
      assert.ok(shows('Which plan do we take?') && !shows('Delete production?'));
      await click(button(text.reply));
      assert.deepEqual(posted[0].body, { body: '@build\n\nThe small one' });
    });

    it('sends nothing when the field waits on another only on the server', async () => {
      await openField();
      await type('The small one');
      stored = fieldCard('Which plan do we take?', 'Bob Example');
      await click(button(text.reply));
      assert.equal(posted.length, 0);
      assert.ok(shows(text.gone) && shows(text.noQuestion) && !shows('Which plan'));
      assert.equal(box()!.value, 'The small one');
    });

    describe('after the viewer answered the question of a comment', () => {
      const SAME = 'Deploy the demo build?';
      const ANSWER = comment(12, 'How long does it take?', {
        actorUserId: 'u-ada',
        replyToId: 10,
      });
      const TWO_AGENTS = [AGENT, { ...AGENT, userId: 'a-test', username: 'test' }];

      beforeEach(() => {
        pages = [[QUESTION, ANSWER, comment(13, 'Five minutes', { replyToId: 10 })]];
        history = [fieldSet(9, SAME)];
      });

      async function approvesTheComment() {
        assert.ok(shows('Deploy the demo build, @ada') && shows(text.answered));
        assert.ok(shows('How long does it take?') && shows(text.approvingMeans));
        await click(button(text.approve));
        assert.deepEqual(posted, [
          { url: '/issues/1/comments', body: { body: 'Approved', replyToId: 10 } },
        ]);
      }

      for (const answered of [false, true])
        it(`keeps Approve for the same text on a ${answered ? 'quiet' : 'loud'} card`, async () => {
          await openField(text.reply, { issues: [fieldCard(SAME, 'ada', { answered })] });
          await approvesTheComment();
        });

      it('keeps Approve when the field was emptied and set to the same text', async () => {
        history.push(fieldSet(14, null), fieldSet(15, SAME));
        await openField(text.approve, { issues: [fieldCard(SAME)] });
        await approvesTheComment();
      });

      for (const [why, entries] of [
        ['has no entry of the field', []],
        ['has only later entries', [fieldSet(14, 'Which plan do we take?')]],
        ['names the field otherwise', [fieldSet(9, SAME, { value: 'Doubt', id: 6 })]],
        ['has only another field', [fieldSet(9, SAME, { value: 'Question', id: 7 })]],
        [
          'does not reach back to it',
          [
            fieldSet(8, SAME),
            ...Array.from({ length: 100 }, () => fieldSet(9, 'x', { value: 'Notes', id: 8 })),
          ],
        ],
      ] as const)
        it(`keeps Approve when the change log ${why}`, async () => {
          history = [...entries];
          await openField(text.approve);
          await approvesTheComment();
        });

      it('compares with the text at the first answer, not at the last', async () => {
        pages[0].push(comment(16, 'Go on', { actorUserId: 'u-ada', replyToId: 10 }));
        history.push(fieldSet(14, 'Which plan do we take?'));
        await openField();
        assert.ok(shows('Which plan do we take?') && !shows('Deploy the'));
      });

      it('takes a text set in a field that was empty at the first answer', async () => {
        history.push(fieldSet(11, null));
        await openField(text.reply, { issues: [fieldCard(SAME)] });
        assert.ok(shows(SAME) && !shows(text.answered));
        assert.ok(!findButton(dialog(), text.approve));
      });

      for (const [agents, shown] of [
        [[AGENT], 'Which plan do we take?'],
        [TWO_AGENTS, 'Deploy the'],
      ] as const)
        it(`sends no approval once the server has a new text, with ${agents.length} agent(s)`, async () => {
          await openField(text.approve, { issues: [fieldCard(SAME)], agents: [...agents] });
          stored = FIELD_CARD;
          await click(button(text.approve));
          assert.equal(posted.length, 0);
          assert.ok(shows(text.changed) && shows(shown));
          assert.ok(!findButton(dialog(), text.approve));
        });

      for (const answered of [false, true])
        it(`takes a new text, without Approve, on a ${answered ? 'quiet' : 'loud'} card`, async () => {
          await openField(text.reply, { issues: [{ ...FIELD_CARD, answered }] });
          assert.ok(shows('Which plan do we take?') && !shows('Deploy the'));
          assert.ok(!findButton(dialog(), text.approve));
          assert.ok(!shows(text.approvingMeans));
          await type('The small one');
          await click(button(text.reply));
          assert.deepEqual(posted, [
            { url: '/issues/1/comments', body: { body: '@build\n\nThe small one' } },
          ]);
        });

      it('puts a comment that is not answered first', async () => {
        await openField();
        assert.ok(shows('Which plan do we take?'));
        await type('The small one');
        pages = [[comment(20, 'Delete the demo, @ada?\nApproved = delete it'), QUESTION, ANSWER]];
        await click(button(text.reply));
        assert.equal(posted.length, 0);
        assert.ok(shows(text.changed) && shows('Delete the demo') && !shows('Which plan'));
        await type('');
        await click(button(text.approve));
        assert.deepEqual(posted[0].body, { body: 'Approved', replyToId: 20 });
      });

      it('keeps Approve with two agents and an empty field', async () => {
        await openField(text.approve, { issues: [CARD], agents: TWO_AGENTS });
        await approvesTheComment();
      });

      it('offers no Approve with two agents and a new text', async () => {
        await openField(text.approve, { agents: TWO_AGENTS });
        assert.ok(shows('Deploy the') && shows(text.answered));
        assert.ok(!findButton(dialog(), text.approve));
        assert.ok(!shows(text.approvingMeans));
      });
    });

    it('keeps the text when sending fails', async () => {
      postResponse = async () => Response.json({ error: 'Server is down' }, { status: 500 });
      await openField();
      await type('The small one');
      await click(button(text.reply));
      assert.deepEqual(toasts, ['Server is down']);
      assert.equal(box()!.value, 'The small one');
    });

    it('leaves the question of a comment in its place', async () => {
      pages = [[QUESTION]];
      await openField();
      assert.ok(shows('Deploy the') && !shows('Which plan'));
      assert.ok(findButton(dialog(), text.approve));
    });

    it('stays when only a summary mentions the viewer', async () => {
      pages = [[comment(10, '@ada **Resumo de 30/12**\n\nDois planos prontos.')]];
      await openField();
      assert.ok(shows('Which plan do we take?') && !shows('Dois planos'));
      await type('The small one');
      await click(button(text.reply));
      assert.deepEqual(posted[0].body, { body: '@build\n\nThe small one' });
    });

    it('takes no reply without the one agent to mention, or once it waits on another', async () => {
      const second = { ...AGENT, userId: 'a-test', username: 'test' };
      for (const agents of [[], [AGENT, second]]) {
        await openField(text.reply, { agents });
        assert.ok(shows(text.noQuestion) && !shows('Which plan'));
        assert.equal(box(), null);
        await click(dialog()!.querySelector<HTMLElement>('button[aria-label="Close"]')!);
      }
      await openField();
      const [, question] = FIELD_CARD.fieldValues;
      const onBob = { ...FIELD_CARD.fieldValues[0], value: 'Bob Example' };
      await show({ issues: [{ ...FIELD_CARD, fieldValues: [onBob, question] }] });
      assert.ok(shows(text.noQuestion));
      assert.equal(box(), null);
    });
  });

  it('keeps the text when sending fails', async () => {
    postResponse = async () => Response.json({ error: 'Server is down' }, { status: 500 });
    await open(text.reply);
    await type('Yes, go');
    await click(button(text.reply));
    assert.deepEqual(toasts, ['Server is down']);
    assert.equal(box()!.value, 'Yes, go');
    assert.equal(button(text.reply).disabled, false);
  });
});
