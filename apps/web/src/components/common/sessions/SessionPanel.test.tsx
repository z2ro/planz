import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { act } from 'react';
import type { ProjectDetail } from '@/lib/api/endpoints/projects';
import type { IssueSession } from '@/utils/issueSessions';
import type { TalkMessage, TalkSession } from '@/utils/sessionTalk';
import {
  agent,
  command,
  control,
  demoProject,
  dialog,
  escape,
  KEY,
  LINK,
  message,
  openBrowser,
  OTHER_KEY,
  panelText,
  press,
  serve,
  SINCE,
  talk,
  text,
  wait,
  type Browser,
} from '../../../../test/sessionTalk';

const LATER = '2026-01-01T11:00:00Z';

const session = (patch: Partial<IssueSession> = {}): IssueSession => ({
  kind: 'main',
  state: 'running',
  since: SINCE,
  machine: 'demo-laptop',
  repository: '',
  branch: '',
  link: null,
  key: KEY,
  ...patch,
});

let browser: Browser;
let closed: number;

beforeEach(async () => {
  browser = await openBrowser();
  closed = 0;
});
afterEach(() => browser.close());

async function show({
  opened = session(),
  sessions = [opened],
  project = demoProject(),
}: { opened?: IssueSession; sessions?: IssueSession[]; project?: ProjectDetail } = {}) {
  const { default: SessionPanel } = await import('./SessionPanel');
  await browser.show(
    <SessionPanel
      project={project}
      issueId={1}
      sessions={sessions}
      opened={opened}
      onClose={() => void closed++}
    />,
  );
}

const reload = async () => {
  await act(async () => void (await browser.client.refetchQueries({ queryKey: ['sessionTalk'] })));
  await wait();
};
const region = () => document.querySelector<HTMLElement>('[role="region"]')!;
const box = () => document.querySelector('textarea');
const down = () => Response.json(null, { status: 502 });

async function type(value: string) {
  const area = box()!;
  const { set } = Object.getOwnPropertyDescriptor(
    Object.getPrototypeOf(area) as HTMLTextAreaElement,
    'value',
  )!;
  await act(async () => {
    set!.call(area, value);
    area.dispatchEvent(new Event('input', { bubbles: true }));
  });
}

describe('the title', () => {
  it('has the kind, the state and the machine, and a link only when the session has one', async () => {
    await show();
    const title = document.getElementById(dialog()!.getAttribute('aria-labelledby')!);
    assert.match(title?.textContent ?? '', /^Main session.*Running.*ago.*demo-laptop$/);
    assert.equal(dialog()!.querySelector('a'), null);
    assert.doesNotMatch(panelText(), /new tab/);

    await show({ opened: session({ link: LINK }) });
    const link = control(text.openSite) as HTMLAnchorElement;
    assert.equal(link.getAttribute('href'), LINK);
    assert.equal(link.target, '_blank');
    assert.equal(link.rel, 'noopener noreferrer');
    assert.match(link.textContent ?? '', /\(opens in a new tab\)/);
    await press(control('Close'));
    assert.equal(closed, 1);
  });
});

describe('the states', () => {
  it('tells loading, missing, empty and failed apart', async () => {
    let answer = (_: Response) => {};
    browser.route = () => new Promise((resolve) => (answer = resolve));
    await show();
    assert.ok(dialog()!.querySelector('[aria-busy]'));
    await act(async () => answer(new Response(null, { status: 404 })));
    await wait();
    assert.ok(panelText().includes(text.missing));

    browser.route = down;
    await reload();
    assert.ok(panelText().includes(text.loadFailed));
    browser.route = serve(talk([message('a', 'other')], { key: OTHER_KEY }));
    await reload();
    assert.ok(panelText().includes(text.missing));
    browser.route = serve(talk([]));
    await reload();
    assert.ok(panelText().includes(text.empty));
    assert.ok(!panelText().includes(text.stale));
  });

  it('keeps what was read when an update fails or no longer has the session', async () => {
    browser.route = serve(talk([message('a', 'first words')]));
    await show();
    for (const route of [
      down,
      () => new Response(null, { status: 404 }),
      () => Promise.reject(new Error('offline')),
      serve(),
    ]) {
      browser.route = route;
      await reload();
      assert.ok(panelText().includes('first words'));
      assert.ok(panelText().includes(text.stale));
    }
    browser.route = serve(talk([message('a', 'first words'), message('b', 'next words')]));
    await reload();
    assert.ok(panelText().includes('next words'));
    assert.ok(!panelText().includes(text.stale));
  });

  it('says that the session ended, and keeps its conversation', async () => {
    browser.route = serve(talk([message('a', 'first words')]));
    const opened = session();
    await show({ opened });
    assert.ok(!panelText().includes(text.ended));
    await show({ opened, sessions: [] });
    assert.ok(panelText().includes(text.ended));
    assert.ok(panelText().includes('first words'));
    assert.match(panelText(), /^Main session.*Ended.*demo-laptop/);
    assert.doesNotMatch(panelText(), /Running/);
  });
});

describe('the conversation', () => {
  it('shows the items in order, with their times', async () => {
    browser.route = serve(
      talk([
        message('a', 'please **check**', { type: 'user', at: '2026-01-01T09:01:00Z' }),
        command('b', { at: '2026-01-01T09:02:00Z', input: 'git status\ngit log' }),
        message('c', 'all clean', { at: '2026-01-01T09:03:00Z' }),
      ]),
    );
    await show();
    const rows = [...document.querySelectorAll('ol > li')];
    assert.deepEqual(
      rows.map((row) => row.querySelector('time')?.dateTime),
      ['2026-01-01T09:01:00Z', '2026-01-01T09:02:00Z', '2026-01-01T09:03:00Z'],
    );
    assert.match(rows[0].textContent ?? '', /^User.*please check\s*$/);
    assert.match(rows[0].querySelector('time')?.textContent ?? '', /1/);
    assert.equal(rows[0].querySelector('strong')?.textContent, 'check');
    assert.match(rows[1].textContent ?? '', /^Bash: git status(?!.*git log)/);
    assert.match(rows[2].textContent ?? '', /^Agent.*all clean\s*$/);
  });

  it('opens a command, and keeps it open over an update', async () => {
    browser.route = serve(talk([command('a', { output: '' }), command('b', { input: 'ls' })]));
    await show();
    assert.equal(dialog()!.querySelector('pre'), null);
    const line = control('Bash: git status');
    assert.equal(line.getAttribute('aria-expanded'), 'false');
    await press(line);
    assert.equal(line.getAttribute('aria-expanded'), 'true');
    assert.ok(panelText().includes(text.noOutput));

    browser.route = serve(
      talk([
        command('a', { output: 'on branch demo' }),
        command('b', { input: 'ls' }),
        command('c'),
      ]),
    );
    await reload();
    assert.deepEqual(
      [...dialog()!.querySelectorAll('pre')].map((pre) => pre.textContent),
      ['git status', 'on branch demo'],
    );
    await press(line);
    assert.equal(dialog()!.querySelector('pre'), null);
  });

  it('marks a failed command with a word, and says what was cut', async () => {
    browser.route = serve(
      talk([
        command('a', { failed: true, cut: true }),
        command('b'),
        message('c', 'long', { cut: true }),
      ]),
    );
    await show();
    const [failed, fine, long] = document.querySelectorAll('ol > li');
    assert.ok(failed.textContent?.includes(text.failed));
    assert.ok(!fine.textContent?.includes(text.failed));
    assert.ok(long.textContent?.includes(text.cut));
    await press(control('Bash', failed));
    await press(control('Bash', fine));
    assert.ok(failed.textContent?.includes(text.cut));
    assert.ok(!fine.textContent?.includes(text.cut));
  });

  it('says that a message was cut, for both who write, and only then', async () => {
    const { cut: _, ...old } = message('e', 'old');
    browser.route = serve(
      talk([
        message('a', 'long', { type: 'user', cut: true }),
        message('b', 'long', { cut: true }),
        message('c', 'short', { type: 'user' }),
        message('d', 'short'),
        old as TalkMessage,
      ]),
    );
    await show();
    assert.deepEqual(
      [...document.querySelectorAll('ol > li')].map((row) => row.textContent?.includes(text.cut)),
      [true, true, false, false, false],
    );
  });

  it('runs and loads nothing of a hostile text', async () => {
    const chart = '{"type":"bar","x":"w","series":[{"key":"n"}],"data":[{"w":"W1","n":3}]}';
    const hostile = [
      '<script>globalThis.hacked = 1</script>',
      '<img src="https://evil.test/a.png" onerror="globalThis.hacked = 1">',
      '[press](javascript:globalThis.hacked=1)',
      '![remote](https://evil.test/b.png)',
      '<style>@import "https://evil.test/c.css";</style>',
      `\`\`\`chart\n${chart}\n\`\`\``,
      '```issue-import\n{"importId":"draft-1"}\n```',
      'https://evil.test/bare',
    ];
    // A touch screen shows previews of links.
    window.matchMedia = (() => ({
      matches: true,
      addEventListener() {},
      removeEventListener() {},
    })) as never;
    browser.route = serve(
      talk([
        message('a', hostile.join('\n\n')),
        message('b', hostile.join('\n\n'), { type: 'user' }),
        command('c', { name: '<img src=x>', input: hostile[1], output: hostile.join('\n') }),
      ]),
    );
    await show();
    await press(control('<img src=x>'));
    await wait(100);
    const panel = dialog()!;
    assert.equal((globalThis as { hacked?: number }).hacked, undefined);
    assert.equal(
      panel.querySelector('script, img, style, iframe, video, audio, object, [src], [onerror]'),
      null,
    );
    // The row of a bare link, which loads its preview and its image.
    assert.equal(panel.querySelector('[data-link-row]'), null);
    assert.ok(![...panel.querySelectorAll('a')].some((a) => /script/i.test(a.href)));
    assert.equal(panel.querySelectorAll('.language-chart, [data-code-bar]').length, 4);
    assert.ok(panelText().includes(chart));
    assert.ok(panelText().includes('"importId":"draft-1"'));
    for (const shown of [hostile[0], hostile[1], hostile[3]])
      assert.ok(panelText().includes(shown));
    assert.ok(!browser.asked.some((path) => /preview|import|evil/.test(path)));
  });

  it('follows the end only while the reader is there', async () => {
    const items = [message('a', 'one')];
    browser.route = serve(talk(items));
    await show();
    let height = 1000;
    Object.defineProperties(region(), {
      scrollHeight: { get: () => height },
      clientHeight: { get: () => 200 },
    });
    const grow = async (id: string) => {
      items.push(message(id, id));
      height += 100;
      browser.route = serve(talk([...items]));
      await reload();
    };
    const scrollTo = (top: number) =>
      act(async () => {
        region().scrollTop = top;
        region().dispatchEvent(new Event('scroll'));
      });
    await grow('b');
    assert.equal(region().scrollTop, 1100);
    await scrollTo(300);
    await grow('c');
    assert.equal(region().scrollTop, 300);
    await scrollTo(1000);
    await grow('d');
    assert.equal(region().scrollTop, 1300);
  });

  it('stays where a command was opened', async () => {
    browser.route = serve(talk([command('a')]));
    await show();
    let height = 1000;
    Object.defineProperties(region(), {
      scrollHeight: { get: () => height },
      clientHeight: { get: () => 200 },
    });
    await act(async () => {
      region().scrollTop = 800;
      region().dispatchEvent(new Event('scroll'));
    });
    height = 1400;
    await press(control('Bash: git status'));
    browser.route = serve(talk([command('a'), message('b', 'more')]));
    await reload();
    assert.equal(region().scrollTop, 800);
  });
});

describe('what was typed', () => {
  it('stands in the place of the line that names the card, once the comments are here', async () => {
    const line = message('m1', '[card] DEMO-1', { type: 'user' });
    browser.route = serve(talk([line, message('m2', 'On it.')]));
    const project = demoProject({ issues: [{ id: 1, identifier: 'DEMO-1' }] });
    await show({ project });
    assert.match(panelText(), /\[card\] DEMO-1/, 'without comments the line stays');

    browser.api['/issues/1/feed'] = {
      items: [
        {
          id: 7,
          kind: 'comment',
          actorUserId: 'u-ada',
          body: '@build\n\nIs the demo **ready**?',
          createdAt: '2026-01-01T09:04:50Z',
        },
      ],
      nextCursor: null,
    };
    await act(async () => void (await browser.client.refetchQueries({ queryKey: ['feed'] })));
    await wait();
    assert.match(panelText(), /Is the demo ready\?/);
    assert.doesNotMatch(panelText(), /\[card\]|@build/);
  });
});

describe('the update', () => {
  const hide = (state: string) =>
    act(async () => {
      Object.defineProperty(document, 'visibilityState', { configurable: true, value: state });
      window.dispatchEvent(new Event('visibilitychange'));
      document.dispatchEvent(new Event('visibilitychange', { bubbles: true }));
    });

  // The interval as it was asked for, and a clock that runs 20 times as fast.
  const { setInterval } = globalThis;
  let intervals: unknown[];
  beforeEach(() => {
    intervals = [];
    globalThis.setInterval = ((run: () => void, ms: number) => {
      intervals.push(ms);
      return setInterval(run, ms / 20);
    }) as typeof globalThis.setInterval;
  });
  afterEach(() => void (globalThis.setInterval = setInterval));

  it('runs every 3 seconds, and stops while the tab is hidden and once the panel closes', async () => {
    browser.route = serve(talk([message('a', 'one')]));
    await show();
    assert.equal(browser.reads(), 1);
    assert.ok(intervals.includes(3000));
    await wait(400);
    const visible = browser.reads();
    assert.ok(visible >= 3 && visible <= 4, `${visible} reads`);
    await hide('hidden');
    await wait(400);
    assert.equal(browser.reads(), visible);
    await hide('visible');
    await wait();
    assert.equal(browser.reads(), visible + 1);
    await browser.show(<p>closed</p>);
    const last = browser.reads();
    await wait(400);
    assert.equal(browser.reads(), last);
  });
});

describe('the session it follows', () => {
  const A = session({ link: LINK });
  // As the other place has it: only the key is the same.
  const elsewhere = { kind: 'review', branch: 'feat/demo', since: LATER } as const;
  const mine = (words = 'my words', patch = {}) => talk([message('a', words)], patch);
  // Alike in all but the key.
  const B = session({ key: OTHER_KEY });
  const theirs = talk([message('b', 'other words')], { key: OTHER_KEY });

  const issueHas = (...sessions: IssueSession[]) => show({ opened: A, sessions });
  const fileHas = async (...sessions: TalkSession[]) => {
    browser.route = serve(...sessions);
    await reload();
  };
  function assertPanel(shown: string[], hasBox: boolean) {
    const known = ['my words', 'later words', 'other words', text.missing, text.stale, text.ended];
    assert.deepEqual(
      known.filter((each) => panelText().includes(each)),
      shown,
    );
    assert.equal(box() !== null, hasBox);
  }

  it('is found by its key when kind, branch and time differ in the file', async () => {
    browser.route = serve(theirs, mine('my words', elsewhere));
    await issueHas(B, A);
    assertPanel(['my words'], true);
  });

  it('is never another one of the same kind, branch and time', async () => {
    browser.route = serve(theirs);
    await issueHas(B, A);
    assertPanel([text.missing], true);
    await fileHas(theirs, mine());
    assertPanel(['my words'], true);
    await fileHas(theirs);
    assertPanel(['my words', text.stale], true);
    await issueHas(B);
    assertPanel(['my words', text.ended], false);
  });

  it('shows no conversation for a key that two have, in the issue or in the file', async () => {
    browser.route = serve(mine());
    await issueHas(A, { ...B, key: KEY });
    assertPanel([text.missing], true);
    await issueHas(A);
    assertPanel(['my words'], true);
    await fileHas(mine(), mine('other words', elsewhere));
    assertPanel([text.missing], true);
    // What was read of either is not kept.
    await fileHas();
    assertPanel([text.missing], true);
  });

  it('keeps nothing of the one that was picked before', async () => {
    browser.route = serve(mine());
    await issueHas(A, B);
    assertPanel(['my words'], true);
    await show({ opened: B, sessions: [A, B] });
    assertPanel([text.missing], true);
  });

  it('ends and comes back with its key, and shows its newest line', async () => {
    browser.route = serve(mine());
    await issueHas(A);
    await issueHas({ ...A, ...elsewhere, state: 'idle', machine: 'demo-desktop' });
    assert.match(panelText(), /^Review session.*Idle.*demo-desktop/);
    assertPanel(['my words'], false);
    await issueHas();
    assert.match(panelText(), /^Review session.*Ended.*demo-desktop/);
    assertPanel(['my words', text.ended], false);
    // A new one of the same kind and branch is not followed.
    await issueHas(B);
    await fileHas(theirs);
    assertPanel(['my words', text.ended], false);
    await issueHas(B, session({ since: LATER }));
    assert.match(panelText(), /^Main session.*Running.*demo-laptop/);
    assertPanel(['my words', text.stale], true);
    await fileHas(theirs, mine('later words'));
    assertPanel(['later words'], true);
  });
});

describe('the box', () => {
  const sent = { path: '/issues/1/comments', body: '@build\n\n- ship it' };

  it('sends one comment that mentions the agent, also on a double click', async () => {
    let answer = (_: Response) => {};
    browser.comment = () => new Promise((resolve) => (answer = resolve));
    await show();
    assert.equal(box()!.placeholder, 'Message to build agent…');
    const send = control(text.send);
    assert.ok((send as HTMLButtonElement).disabled);
    await type('  - ship it ');
    await act(async () => {
      send.click();
      send.click();
    });
    assert.deepEqual(browser.posted, [sent]);
    await act(async () => {
      answer(Response.json({ id: 9 }, { status: 201 }));
      await new Promise((resolve) => setTimeout(resolve, 5));
      send.click();
    });
    assert.deepEqual(browser.posted, [sent]);
    assert.ok(panelText().includes(text.sent));
    assert.equal(box()!.value, '');
    await type('more');
    assert.ok(!panelText().includes(text.sent));
  });

  it('sends once when the answer comes before the box shows that it is sending', async () => {
    await show();
    await type('- ship it');
    const send = control(text.send);
    // A busy page: the timer that disables the button is late, and `act` holds the next render.
    const { setTimeout } = globalThis;
    globalThis.setTimeout = ((run: () => void, ms = 0) =>
      setTimeout(run, ms + 100)) as typeof globalThis.setTimeout;
    try {
      await act(async () => {
        send.click();
        await new Promise((resolve) => setTimeout(resolve, 20));
        send.click();
      });
    } finally {
      globalThis.setTimeout = setTimeout;
    }
    await wait(150);
    assert.deepEqual(browser.posted, [sent]);
    assert.ok(panelText().includes(text.sent));
  });

  it('keeps the text when sending fails', async () => {
    browser.comment = () => Response.json({ error: 'Refused' }, { status: 403 });
    await show();
    await type('- ship it');
    await press(control(text.send));
    assert.equal(box()!.value, '- ship it');
    assert.deepEqual(browser.toasts, ['Refused']);
    assert.ok(!panelText().includes(text.sent));
    browser.comment = () => Response.json({ id: 9 }, { status: 201 });
    await press(control(text.send));
    assert.deepEqual(browser.posted, [sent, sent]);
  });

  it('is there only with one agent a mention starts, in the main session', async () => {
    const shown = async (assignees: object[], opened = session()) => {
      await show({ opened, project: demoProject({ assignees }) });
      return box() !== null;
    };
    const person = agent('ada', { kind: 'member', respondsToMention: null });
    assert.equal(await shown([agent('build'), person]), true);
    assert.equal(await shown([]), false);
    assert.equal(await shown([person]), false);
    assert.equal(await shown([agent('build'), agent('docs')]), false);
    assert.equal(await shown([agent('build', { respondsToMention: false })]), false);
    assert.equal(await shown([agent('build'), agent('docs', { respondsToMention: false })]), true);
    assert.equal(await shown([agent('build', { restrictedToUserId: 'u-bob' })]), false);
    assert.equal(await shown([agent('build', { restrictedToUserId: 'u-ada' })]), true);
    assert.equal(await shown([agent('build', { canAssign: false })]), false);
    for (const kind of ['implement', 'review'] as const)
      assert.equal(await shown([agent('build')], session({ kind })), false);
  });

  it('is not there for who may not comment', async () => {
    await show({ project: demoProject({ permissions: { work_items: { read: true } } }) });
    assert.equal(box(), null);
  });
});

describe('the focus', () => {
  it('goes in, and comes back to what opened the panel', async () => {
    await browser.show(<button type="button">opener</button>);
    control('opener').focus();
    const { default: SessionPanel } = await import('./SessionPanel');
    const opened = session();
    const page = (open: boolean) => (
      <>
        <button type="button">opener</button>
        {open && (
          <SessionPanel
            project={demoProject()}
            issueId={1}
            sessions={[opened]}
            opened={opened}
            onClose={() => void closed++}
          />
        )}
      </>
    );
    await browser.show(page(true));
    assert.ok(document.activeElement === dialog());
    await escape();
    assert.equal(closed, 1);
    await browser.show(page(false));
    assert.ok(document.activeElement === control('opener'));
  });
});
