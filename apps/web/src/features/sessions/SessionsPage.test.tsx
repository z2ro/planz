import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { act } from 'react';
import { AppRouterContext } from 'next/dist/shared/lib/app-router-context.shared-runtime';
import {
  PathnameContext,
  PathParamsContext,
  SearchParamsContext,
} from 'next/dist/shared/lib/hooks-client-context.shared-runtime';
import { ShellCtx } from '@/context/shellContext';
import { formatDateTime, formatTime } from '@/utils/dates';
import type { EndedSession, SessionTalk, TalkSession } from '@/utils/sessionTalk';
import {
  control,
  demoProject,
  message,
  openBrowser,
  press,
  SINCE,
  talk,
  text,
  wait,
  type Browser,
} from '../../../test/sessionTalk';
import issueMessages from '../../../messages/en/issue.json';

const page = issueMessages.sessions.page;
const PATH = '/acme/-/sessions';
const REF = 'demo.DEMO';

const line = (kind: string, state: string, key: string) =>
  `${kind} | ${state} | ${SINCE} | demo-laptop | demo-shop | feat/demo | | ${key}`;
const value = (fieldId: number, text: string) => ({
  fieldId,
  value: text,
  valueEnd: null,
  optionIds: [],
});
const issue = (id: number, title: string, lines: string[], patch: object = {}) => ({
  id,
  projectId: 1,
  identifier: `DEMO-${id}`,
  sequenceNumber: id,
  title,
  columnId: 1,
  typeId: null,
  parentId: null,
  links: [],
  checklists: [],
  fieldValues: [value(5, lines.join('\n'))],
  ...patch,
});
const fields = [
  { id: 5, name: 'Sessions', fieldType: 'text', issueTypeId: null, options: [] },
  { id: 6, name: 'Waiting on', fieldType: 'text', issueTypeId: null, options: [] },
  { id: 8, name: 'MRs', fieldType: 'text', issueTypeId: null, options: [] },
];

const SHOP = issue(1, 'Shop front', [line('main', 'idle', 'shop-main')], {
  fieldValues: [
    value(5, line('main', 'idle', 'shop-main')),
    value(8, `Cart !12 | pipeline passed | ${SINCE} | https://git.example.com/12`),
  ],
});
const CART = issue(2, 'Cart page', [line('implement', 'running', 'cart-work')], { parentId: 1 });
const BLOG = issue(3, 'Blog front', [line('main', 'running', 'blog-main')]);
const waitingOnAda = (front: typeof BLOG) => ({
  ...front,
  fieldValues: [...front.fieldValues, value(6, 'ada')],
});

const REVIEW: EndedSession = {
  ...talk([message('r', 'review words')], {
    key: 'old-review',
    kind: 'review',
    branch: 'feat/old',
  }),
  until: '2026-01-01T10:00:00Z',
  card: 'DEMO-2',
  result: 'done',
  verdict: 'REJECTED',
};
const file = (sessions: TalkSession[], parts: Partial<SessionTalk> = {}): SessionTalk => ({
  version: 1,
  updatedAt: SINCE,
  sessions,
  ...parts,
});

let browser: Browser;
let files: Record<number, SessionTalk>;
let replaced: string[];
let openedIssues: unknown[][];

async function start(options?: { sessionTalk?: boolean }) {
  browser = await openBrowser(options);
  replaced = [];
  openedIssues = [];
  files = {
    1: file([talk([message('a', 'shop words')], { key: 'shop-main' })], {
      ended: [REVIEW],
      tokens: { input: 1200, cache: 4500000, output: 34 },
    }),
    2: file([talk([message('b', 'cart words')], { key: 'cart-work', kind: 'implement' })]),
    3: file([talk([message('c', 'blog words')], { key: 'blog-main' })]),
  };
  browser.route = (path) => {
    const found = files[Number(path.split('/')[3])];
    return Response.json(found ?? null, { status: found ? 200 : 404 });
  };
  browser.api['/sync/rev'] = { revs: {} };
  // Every element is on the screen, but for those of a list that is hidden.
  globalThis.IntersectionObserver = class {
    constructor(private report: (entries: { isIntersecting: boolean }[]) => void) {}
    observe() {
      this.report([{ isIntersecting: true }]);
    }
    unobserve() {}
    disconnect() {}
  } as never;
}
beforeEach(() => start());
afterEach(() => browser.close());

function board(issues: object[], patch: object = {}) {
  const project = demoProject({ issues, customFields: fields, boardRev: '1', ...patch });
  browser.api['/projects'] = [
    { id: 1, workspaceSlug: 'acme' },
    { id: 2, workspaceSlug: 'other' },
  ];
  browser.api['/projects/work-items'] = [project];
  browser.api[`/projects/${REF}/issues/board`] = { issues, boardRev: '1' };
}

const router = { replace: (url: string) => void replaced.push(url), prefetch() {} } as never;
const shell = { onOpenHomeIssue: (...args: unknown[]) => void openedIssues.push(args) } as never;

async function visit(query = '') {
  const { default: SessionsPage } = await import('./SessionsPage');
  await browser.show(
    <AppRouterContext.Provider value={router}>
      <PathnameContext.Provider value={PATH}>
        <PathParamsContext.Provider value={{ workspaceSlug: 'acme' }}>
          <SearchParamsContext.Provider value={new URLSearchParams(query)}>
            <ShellCtx.Provider value={shell}>
              <SessionsPage />
            </ShellCtx.Provider>
          </SearchParamsContext.Provider>
        </PathParamsContext.Provider>
      </PathnameContext.Provider>
    </AppRouterContext.Provider>,
  );
  await wait(50);
}

async function refetchBoard() {
  await act(async () => void (await browser.client.refetchQueries({ queryKey: ['boardIssues'] })));
  await wait();
}

async function type(value: string) {
  const { set } = Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, 'value')!;
  await act(async () => {
    set!.call(box(), value);
    box()!.dispatchEvent(new Event('input', { bubbles: true }));
  });
}

const part = (selector: string) => document.querySelector<HTMLElement>(selector)?.textContent ?? '';
const list = () => part('nav');
const MIDDLE = 'section[aria-label="Conversation"]';
const middle = () => part(MIDDLE);
const details = () => part('aside');
const current = () => part('nav [aria-current]');
const rows = () => [...document.querySelectorAll('nav li')].map((row) => row.textContent ?? '');
const box = () => document.querySelector('textarea');
const filesRead = () => [
  ...new Set(
    browser.asked.flatMap((path) =>
      path.endsWith('/session-talk') ? [Number(path.split('/')[3])] : [],
    ),
  ),
];

describe('the list', () => {
  it('has the main session, the open workers and the ended ones, with result and verdict', async () => {
    board([SHOP, CART, BLOG]);
    await visit();
    assert.equal(rows().length, 4);
    assert.match(rows()[0], /^IdleShop front.*ago.*Main session$/);
    assert.match(rows()[1], /^RunningCart page.*ago.*Implementation session$/);
    assert.match(rows()[2], /^Cart page.*ago.*Review session · Done · Rejected$/);
    assert.match(rows()[3], /^RunningBlog front/);
  });

  it('gives a done review that rejected the icon of a failure, and keeps the other icons', async () => {
    board([SHOP]);
    const ended: [EndedSession['result'], EndedSession['verdict']][] = [
      ['done', 'REJECTED'],
      ['done', 'APPROVED'],
      ['done', null],
      ['failed', null],
      ['timeout', 'REJECTED'],
      ['stopped', null],
    ];
    files[1].ended = ended.map(([result, verdict], index) => ({
      ...REVIEW,
      key: `review-${index}`,
      result,
      verdict,
    }));
    await visit();
    const icons = [...document.querySelectorAll('nav li')].slice(1).map((row) => {
      const names = [...row.querySelector('svg')!.classList];
      return ['lucide-', 'text-']
        .map((start) => names.find((name) => name.startsWith(start)))
        .join(' ');
    });
    const failure = 'lucide-circle-x text-destructive-text';
    const check = 'lucide-circle-check text-(--map-proof)';
    assert.deepEqual(icons, [
      failure,
      check,
      check,
      failure,
      'lucide-alarm-clock-off text-warning',
      'lucide-circle-stop text-muted-foreground',
    ]);
  });

  it('marks only the front that waits on the viewer', async () => {
    board([SHOP, waitingOnAda(BLOG)]);
    await visit();
    const heads = [...document.querySelectorAll('nav h2')].map((head) => head.textContent ?? '');
    assert.doesNotMatch(heads[0], /Waiting on you/);
    assert.match(heads[1], /Waiting on you/);
  });

  it('shows the open ones for a file without the new parts, and no tokens', async () => {
    board([SHOP, CART]);
    files[1] = file(files[1].sessions);
    await visit();
    assert.equal(rows().length, 2);
    assert.ok(!details().includes(page.tokens.title));
  });

  it('says that there is no session', async () => {
    board([issue(1, 'Shop front', [])]);
    await visit();
    assert.ok(document.body.textContent?.includes(page.empty.title));
    assert.equal(document.querySelector('nav'), null);
    assert.deepEqual(filesRead(), []);
  });

  it('says that there is no session when the viewer may read no project', async () => {
    board([]);
    browser.api['/projects/work-items'] = [];
    await visit();
    assert.ok(document.body.textContent?.includes(page.empty.title));
  });
});

describe('the open session', () => {
  it('is the main one of the first front that waits on the viewer, else of the first', async () => {
    board([SHOP, CART, BLOG]);
    await visit();
    assert.match(current(), /Shop front/);
    assert.ok(middle().includes('shop words'));
    await browser.close();

    await start();
    board([SHOP, CART, waitingOnAda(BLOG)]);
    await visit();
    assert.match(current(), /Blog front/);
    assert.ok(middle().includes('blog words'));
  });

  it('is the one in the address, open or ended', async () => {
    board([SHOP, CART, waitingOnAda(BLOG)]);
    await visit('front=1&session=cart-work');
    assert.match(current(), /Cart page/);
    assert.ok(middle().includes('cart words'));
    assert.equal(box(), null);

    await visit('front=1&session=old-review');
    assert.ok(middle().includes('review words'));
    assert.ok(middle().includes(text.ended));
    assert.equal(box(), null);
  });

  it('goes to the address on a click, which keeps the rest of it', async () => {
    board([SHOP, CART]);
    await visit('issue=9');
    await press(control('Cart page', document.querySelector('nav')!));
    assert.deepEqual(replaced, [`${PATH}?issue=9&front=1&session=cart-work`]);
  });

  it('is not another one when the address names one that is gone', async () => {
    board([SHOP, CART]);
    for (const query of ['front=1&session=gone', 'front=77&session=shop-main', 'front=x']) {
      await visit(query);
      assert.ok(middle().includes(page.gone), query);
      assert.equal(box(), null);
    }
  });

  it('stays when another front begins to wait on the viewer', async () => {
    board([SHOP, BLOG]);
    await visit();
    assert.match(current(), /Shop front/);
    board([SHOP, waitingOnAda(BLOG)]);
    await refetchBoard();
    assert.match(list(), /Waiting on you/);
    assert.match(current(), /Shop front/);
  });

  it('keeps the conversation of a worker while it goes from its own file to that of the front', async () => {
    board([SHOP, CART]);
    await visit('front=1&session=cart-work');
    assert.ok(middle().includes('cart words'));
    board([SHOP, { ...CART, columnId: 2 }]);
    delete files[2];
    const refetch = () =>
      act(async () => {
        await browser.client.refetchQueries({ queryKey: ['boardIssues'] });
        await browser.client.refetchQueries({ queryKey: ['sessionTalk'] });
      });
    await refetch();
    await wait();
    assert.ok(middle().includes('cart words'));
    assert.ok(middle().includes(text.ended));

    const last = { ...REVIEW, key: 'cart-work', kind: 'implement' as const, verdict: null };
    files[1] = { ...files[1], ended: [{ ...last, items: [message('z', 'last cart words')] }] };
    await refetch();
    await wait();
    assert.ok(middle().includes('last cart words'));
    assert.match(details(), /ResultDone/);
  });
});

describe('a front that leaves the list', () => {
  const CLOSED = { ...SHOP, columnId: 2 };
  const WITHOUT_SESSION = { ...SHOP, fieldValues: [] };
  const LEFT = [
    { how: 'closed', front: CLOSED },
    { how: 'without its last session', front: WITHOUT_SESSION },
  ];
  const ADDRESSES = [
    { where: 'in the address', query: 'front=1&session=shop-main' },
    { where: 'not in the address', query: '' },
  ];
  const showsEnded = () => {
    assert.ok(middle().includes('shop words'));
    assert.ok(middle().includes(text.ended));
    assert.ok(middle().includes(text.endedState));
    assert.ok(!box());
    assert.deepEqual(browser.posted, []);
  };

  for (const { how, front } of LEFT)
    for (const { where, query } of ADDRESSES) {
      it(`keeps the conversation as ended, without the form: ${how}, ${where}`, async () => {
        board([SHOP, BLOG]);
        await visit(query);
        await type('not sent yet');
        board([front, BLOG]);
        await refetchBoard();
        assert.doesNotMatch(list(), /Shop front/);
        showsEnded();
      });

      it(`keeps it when it was the last front: ${how}, ${where}`, async () => {
        board([SHOP]);
        await visit(query);
        await type('not sent yet');
        board([front]);
        await refetchBoard();
        showsEnded();
        assert.ok(document.body.textContent?.includes(page.empty.title));
        assert.equal(document.querySelector('nav'), null);
      });
    }

  it('has the form again when it comes back', async () => {
    board([SHOP, BLOG]);
    await visit();
    board([CLOSED, BLOG]);
    await refetchBoard();
    assert.ok(!box());
    board([SHOP, BLOG]);
    await refetchBoard();
    assert.match(current(), /Shop front/);
    assert.ok(box());
  });
});

describe('a folded front', () => {
  const FOLDED = 'sessions-folded-fronts';
  const isUnfolded = (title: string) =>
    control(title, document.querySelector('nav')!).getAttribute('aria-expanded') === 'true';

  it('is unfolded when the address names its session, until a toggle', async () => {
    localStorage.setItem(FOLDED, '["1","3"]');
    board([SHOP, BLOG]);
    await visit('front=1&session=shop-main');
    assert.match(current(), /Shop front/);
    assert.ok(!isUnfolded('Blog front'));

    await press(control('Shop front', document.querySelector('nav')!));
    assert.ok(!isUnfolded('Shop front'));
    assert.equal(localStorage.getItem(FOLDED), '["1","3"]');
    await press(control('Shop front', document.querySelector('nav')!));
    assert.ok(isUnfolded('Shop front'));
  });

  it('stays folded when the address names no session', async () => {
    localStorage.setItem(FOLDED, '["1"]');
    board([SHOP, BLOG]);
    await visit();
    assert.ok(!isUnfolded('Shop front'));
    assert.ok(isUnfolded('Blog front'));
  });
});

describe('writing', () => {
  it('has the form on a main session, for who may edit', async () => {
    board([SHOP, CART]);
    await visit();
    assert.ok(box());
    await browser.close();

    await start();
    board([SHOP, CART], { permissions: { work_items: { read: true, edit: false } } });
    await visit();
    assert.ok(middle().includes('shop words'));
    assert.equal(box(), null);
  });
});

describe('the details', () => {
  it('have the card, the place, the tokens and the merge requests of the front', async () => {
    board([SHOP, CART]);
    await visit('front=1&session=cart-work');
    for (const part of ['DEMO-2', 'DEMO-1', 'demo-laptop', 'demo-shop', 'feat/demo', '4,500,000'])
      assert.ok(details().includes(part), part);
    assert.match(details(), /Cart !12.*pipeline passed/);
    const link = control('Cart page', document.querySelector('aside')!);
    assert.equal(link.getAttribute('href'), '/acme/demo/issue/DEMO-2');
    await press(link);
    assert.deepEqual(openedIssues, [[REF, 2]]);
  });

  it('have the end, the result and the verdict of an ended review', async () => {
    board([SHOP, CART]);
    await visit('front=1&session=old-review');
    assert.match(details(), /Until.*ResultDoneVerdictRejected/);
    assert.ok(details().includes('feat/old'));
    assert.ok(!details().includes(page.machine));
  });
});

describe('the files', () => {
  it('are those of the unfolded fronts and of the open session', async () => {
    board([SHOP, CART, BLOG]);
    await visit('front=1&session=cart-work');
    assert.deepEqual(filesRead().sort(), [1, 2, 3]);

    await press(
      control('Blog front', document.querySelector('nav h2:last-of-type')!.closest('nav')!),
    );
    assert.equal(rows().length, 3);
    browser.asked.length = 0;
    await wait(3_200);
    // Each once, however many parts of the page show it.
    const reads = browser.asked.filter((path) => path.endsWith('/session-talk')).sort();
    assert.deepEqual(
      reads,
      [1, 2].map((id) => `/protected-media/issues/${id}/session-talk`),
    );
  });

  it('are not read for a front that is off the screen', async () => {
    globalThis.IntersectionObserver = class {
      observe() {}
      unobserve() {}
      disconnect() {}
    } as never;
    board([SHOP, CART, BLOG]);
    await visit();
    assert.deepEqual(filesRead(), [1]);
  });

  it('are not read without the folder, and the list and the details still work', async () => {
    await browser.close();
    await start({ sessionTalk: false });
    board([SHOP, CART, BLOG]);
    await visit('front=1&session=cart-work');
    assert.deepEqual(filesRead(), []);
    assert.equal(rows().length, 3);
    assert.ok(middle().includes(page.off));
    assert.ok(details().includes('demo-shop'));
    assert.equal(box(), null);
  });
});

describe('the limits of the subscription', () => {
  const MINUTE = 60_000;
  const HOUR = 60 * MINUTE;
  const from = (ms: number) => new Date(Date.now() + ms).toISOString();
  const session = (percent: number, left = 2 * HOUR) => ({ percent, resetsAt: from(left) });
  const meters = () => [...document.querySelectorAll<HTMLElement>('nav [role="meter"]')];
  const said = () => meters().map((meter) => meter.getAttribute('aria-valuetext') ?? '');
  const names = () => meters().map((meter) => meter.getAttribute('aria-label'));

  it('shows both windows, above the part of the list that scrolls', async () => {
    board([SHOP]);
    const now = Date.now();
    const week = { percent: 13, resetsAt: '2099-01-07T19:00:00Z' };
    files[1].limits = { at: from(0), session: session(42), week };
    await visit();
    assert.deepEqual(names(), [page.limits.session, page.limits.week]);
    assert.deepEqual(
      meters().map((meter) => meter.getAttribute('aria-valuenow')),
      ['42', '13'],
    );
    const resets = formatTime(new Date(now + 2 * HOUR).toISOString()).slice(0, 2);
    assert.match(
      said()[0],
      new RegExp(`^42% used, 60% of the time has passed. Resets at ${resets}`),
    );
    assert.match(said()[1], /^13% used, 0% of the time has passed. Resets on Wed.*(7:00 PM|19:00)/);
    assert.match(list(), /^SessionsCurrent sessionResets at .*42%This weekResets on Wed.*13%/);
    assert.doesNotMatch(list(), /Not updated/);
    const scrolls = document.querySelector('nav .overflow-y-auto')!;
    assert.ok(!scrolls.contains(meters()[0]));
    assert.ok(meters()[0].compareDocumentPosition(scrolls) & Node.DOCUMENT_POSITION_FOLLOWING);
  });

  it('shows the one window that is there', async () => {
    board([SHOP]);
    files[1].limits = { at: from(0), week: session(13) };
    await visit();
    assert.deepEqual(names(), [page.limits.week]);
  });

  it('marks how much of the time of each window has passed', async () => {
    board([SHOP]);
    files[1].limits = { at: from(0), session: session(10, HOUR), week: session(10, 42 * HOUR) };
    await visit();
    assert.deepEqual(
      meters().map((meter) => (meter.lastElementChild as HTMLElement).style.insetInlineStart),
      ['80%', '75%'],
    );
    assert.match(said()[0], /80% of the time/);
    assert.match(said()[1], /75% of the time/);
  });

  it('has the color of a warning from 80% and that of an error from 100%', async () => {
    board([SHOP]);
    for (const [percent, bar, number] of [
      [79, 'bg-foreground/70', undefined],
      [80, 'bg-warning', 'text-warning'],
      [99, 'bg-warning', 'text-warning'],
      [100, 'bg-destructive', 'text-destructive-text'],
    ] as const) {
      files[1].limits = { at: from(0), session: session(percent) };
      await visit();
      await act(() => browser.client.refetchQueries({ queryKey: ['sessionTalk'] }));
      await wait();
      const fill = meters()[0].querySelector<HTMLElement>('[style*="width"]')!;
      assert.equal(fill.style.width, `${percent}%`);
      const color = (element: Element, start: string) =>
        [...element.classList].find((name) => name.startsWith(start));
      assert.equal(color(fill, 'bg-'), bar);
      const shown = meters()[0].previousElementSibling!.lastElementChild!;
      assert.equal(shown.textContent, `${percent}%`);
      assert.equal(color(shown, 'text-'), number);
    }
  });

  it('are the newest of the files that are read, also once its front is folded', async () => {
    board([SHOP, BLOG]);
    files[1].limits = { at: from(-2 * MINUTE), session: session(20) };
    files[3].limits = { at: from(-MINUTE), session: session(30) };
    await visit();
    assert.match(said()[0], /^30% used/);
    assert.deepEqual(filesRead().sort(), [1, 3]);
    await press(control('Blog front', document.querySelector('nav')!));
    await act(() => browser.client.refetchQueries({ queryKey: ['sessionTalk'] }));
    await wait();
    assert.match(said()[0], /^30% used/);

    files[1].limits = { at: from(0), session: session(40) };
    await act(() => browser.client.refetchQueries({ queryKey: ['sessionTalk'] }));
    await wait();
    assert.match(said()[0], /^40% used/);
  });

  it('say that a window began anew once it passes, with the page open', async () => {
    board([SHOP]);
    files[1].limits = { at: from(0), session: session(97, 1_500), week: session(13) };
    await visit();
    assert.match(said()[0], /^97% used/);
    await wait(2_700);
    assert.deepEqual(names(), [page.limits.week]);
    assert.ok(list().includes(`${page.limits.session}${page.limits.restarted}`));
    assert.ok(!list().includes('97%'));
  });

  it('say since when they are old, after 15 minutes', async () => {
    board([SHOP]);
    files[1].limits = { at: from(-14 * MINUTE), session: session(20) };
    await visit();
    assert.doesNotMatch(list(), /Not updated since/);
    await browser.close();

    await start();
    board([SHOP]);
    const at = from(-16 * MINUTE);
    files[1].limits = { at, session: session(20) };
    await visit();
    assert.ok(list().includes(`Not updated since ${formatDateTime(at)}`));
    assert.match(said()[0], /^20% used/);
  });

  it('are not there for files without them', async () => {
    board([SHOP, BLOG]);
    await visit();
    assert.deepEqual(meters(), []);
    assert.equal(
      document.querySelector('nav h1')!.nextElementSibling,
      document.querySelector('nav .overflow-y-auto'),
    );
  });
});

describe('a narrow screen', () => {
  it('has the list alone until a session is picked, and a way back', async () => {
    window.innerWidth = 390;
    board([SHOP, CART]);
    files[1].limits = {
      at: new Date().toISOString(),
      session: { percent: 42, resetsAt: '2099-01-01T00:00:00Z' },
    };
    await visit();
    assert.equal(document.querySelector(MIDDLE), null);
    assert.equal(rows().length, 3);
    assert.ok(document.querySelector('nav [role="meter"]'));

    await visit('front=1&session=shop-main');
    assert.ok(middle().includes('shop words'));
    // The shell around the page is the main landmark.
    assert.equal(document.querySelector('main'), null);
    assert.match(document.querySelector('nav')!.parentElement!.className, /max-md:hidden/);
    await press(control('Sessions', document.querySelector(MIDDLE)!));
    assert.deepEqual(replaced, [PATH]);
  });

  it('folds the details', async () => {
    board([SHOP]);
    await visit();
    const toggle = control(page.details, document.querySelector('aside')!);
    assert.equal(toggle.getAttribute('aria-expanded'), 'false');
    await press(toggle);
    assert.equal(toggle.getAttribute('aria-expanded'), 'true');
  });
});
