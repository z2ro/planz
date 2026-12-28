import assert from 'node:assert/strict';
import { afterEach, describe, it } from 'node:test';
import { act } from 'react';
import type { BoardIssue } from '@/lib/api/endpoints/issues';
import { EMPTY_FILTER_SET } from '@/utils/filters';
import { defaultViewSettings } from '@/utils/viewSettings';
import {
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
  pressKey,
  serve,
  setCoarsePointer,
  SINCE,
  talk,
  TALK_PATH,
  text,
  wait,
  type Browser,
} from '../../../../../test/sessionTalk';

const MAIN = `main | running | ${SINCE} | demo-laptop | | | ${LINK} | ${KEY}`;
const REVIEW = `review | idle | ${SINCE} | demo-desktop | demo-shop | feat/demo | | ${OTHER_KEY}`;

let browser: Browser;
let openedIssues: number[];
afterEach(() => browser.close());

const issueWith = (value: string, patch: object = {}) =>
  ({
    id: 1,
    projectId: 1,
    identifier: 'DEMO-1',
    title: 'Demo issue',
    columnId: 1,
    parentId: null,
    links: [],
    checklists: [],
    fieldValues: [{ fieldId: 5, value, valueEnd: null, optionIds: [] }],
    ...patch,
  }) as unknown as BoardIssue;

async function start(options?: { sessionTalk?: boolean }) {
  browser = await openBrowser(options);
  browser.route = serve(
    talk([message('a', 'main words')]),
    talk([message('b', 'review words')], { key: OTHER_KEY }),
  );
  openedIssues = [];
}

async function show(issues: BoardIssue[], { readOnly = false, patch = {} } = {}) {
  const { default: MapView } = await import('./MapView');
  await browser.show(
    <MapView
      project={demoProject({ issues, ...patch })}
      allIssues={issues}
      filters={EMPTY_FILTER_SET}
      columnCounts={new Map()}
      customFields={[]}
      settings={defaultViewSettings('map')}
      onSettingsChange={() => {}}
      onOpenIssue={(id) => openedIssues.push(id)}
      onAddIssue={() => {}}
      newIssueDefaults={{}}
      readOnly={readOnly}
    />,
  );
}

// The panel is a chunk of its own, loaded on the first click.
async function open(name: string) {
  await press(control(name));
  for (let i = 0; i < 100 && !panelText().includes('words'); i++) await wait();
}

describe('a session on the map', () => {
  it('opens its conversation, with a link and without one, and not its issue', async () => {
    await start();
    await show([issueWith(`${MAIN}\n${REVIEW}`)]);
    assert.equal(document.querySelector(`a[href="${LINK}"]`), null);
    assert.doesNotMatch(document.body.textContent ?? '', /new tab/);

    await open('Main session');
    assert.ok(panelText().includes('main words'));
    assert.equal(control(text.openSite, dialog()!).getAttribute('href'), LINK);
    assert.ok(document.querySelector('textarea'));

    // The map stays in use: another session takes the place of the first.
    const other = control('Review session');
    await press(other);
    assert.equal(document.querySelectorAll('[role="dialog"]').length, 1);
    assert.ok(panelText().includes('review words'));
    assert.ok(!panelText().includes(text.openSite));
    assert.equal(document.querySelector('textarea'), null);
    assert.ok(document.activeElement === dialog());
    assert.deepEqual(openedIssues, []);

    await escape();
    assert.equal(dialog(), null);
    assert.ok(document.activeElement === other);
  });

  it('closes its panel when an issue opens, which is on the same edge', async () => {
    await start();
    await show([issueWith(MAIN)]);
    await open('Main session');
    await press(control('Demo issue'));
    assert.deepEqual(openedIssues, [1]);
    assert.equal(dialog(), null);
  });

  it('keeps its panel when the session ends or its issue leaves the board', async () => {
    await start();
    await show([issueWith(MAIN)]);
    await open('Main session');
    for (const issues of [[issueWith('')], [issueWith(MAIN, { columnId: 2 })], []]) {
      await show(issues);
      assert.ok(panelText().includes('main words'));
      assert.ok(panelText().includes(text.ended));
    }
  });

  it('opens as before without a key, without the feature, and on a read-only map', async () => {
    const keyed = [MAIN, REVIEW];
    const keyless = [MAIN.replace(KEY, 'not a key'), REVIEW.replace(OTHER_KEY, '')];
    for (const { sessionTalk, readOnly, lines } of [
      { sessionTalk: true, readOnly: false, lines: keyless },
      { sessionTalk: true, readOnly: true, lines: keyed },
      { sessionTalk: false, readOnly: false, lines: keyed },
    ]) {
      await start({ sessionTalk });
      await show([issueWith(lines.join('\n'))], { readOnly });
      const link = document.querySelector<HTMLAnchorElement>(`a[href="${LINK}"]`);
      assert.equal(link?.target, '_blank');
      assert.match(link.textContent ?? '', /\(opens in a new tab\)/);
      assert.equal(document.querySelector('[aria-haspopup="dialog"]'), null);
      await press(link);
      assert.deepEqual(openedIssues, []);
      await press(control('Review session'));
      assert.deepEqual(openedIssues, [1]);
      assert.equal(dialog(), null);
      assert.ok(!browser.asked.includes(TALK_PATH));
      if (sessionTalk) await browser.close();
    }
  });

  const messageBox = () => document.querySelector('textarea')!;
  async function write(value: string) {
    const { set } = Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, 'value')!;
    await act(async () => {
      set!.call(messageBox(), value);
      messageBox().dispatchEvent(new window.Event('input', { bubbles: true }));
    });
  }

  it('sends a message with Enter, once for two, and keeps Shift+Enter for a new line', async () => {
    await start();
    await show([issueWith(MAIN)]);
    await open('Main session');
    await pressKey(messageBox(), { key: 'Enter' });
    await write('  ');
    await pressKey(messageBox(), { key: 'Enter' });
    await write('Go on');
    assert.equal(await pressKey(messageBox(), { key: 'Enter', shiftKey: true }), true);
    assert.equal(await pressKey(messageBox(), { key: 'Enter', isComposing: true }), true);
    assert.equal(await pressKey(messageBox(), { key: 'Enter', keyCode: 229 }), true);
    await wait();
    assert.deepEqual(browser.posted, []);

    let respond = (_response: Response) => {};
    browser.comment = () => new Promise((resolve) => (respond = resolve));
    assert.equal(await pressKey(messageBox(), { key: 'Enter' }), false);
    await pressKey(messageBox(), { key: 'Enter' });
    await wait();
    await act(async () => respond(Response.json({ id: 9 }, { status: 201 })));
    await wait();
    await pressKey(messageBox(), { key: 'Enter' });
    await wait();
    assert.deepEqual(browser.posted, [{ path: '/issues/1/comments', body: '@build\n\nGo on' }]);
    assert.equal(messageBox().value, '');
    assert.ok(document.activeElement === messageBox());
  });

  it('leaves Enter to the box on a phone, where the button sends', async () => {
    await start();
    setCoarsePointer(true);
    await show([issueWith(MAIN)]);
    await open('Main session');
    await write('Go on');
    assert.equal(await pressKey(messageBox(), { key: 'Enter' }), true);
    await wait();
    assert.deepEqual(browser.posted, []);
    await press(control(text.send, dialog()!));
    assert.equal(browser.posted.length, 1);
  });

  it('polls the change markers right after a message', async () => {
    await start();
    browser.api['/sync/rev'] = { revs: { 'issue:1': '1' } };
    const asking = {
      customFields: [
        ...demoProject().customFields,
        { id: 6, name: 'Esperando', fieldType: 'text', issueTypeId: null, options: [] },
      ],
    };
    const issue = issueWith(MAIN);
    issue.fieldValues.push({ fieldId: 6, value: 'ada', valueEnd: null, optionIds: [] });
    await show([issue], { patch: asking });
    await open('Main session');
    const polls = () => browser.asked.filter((path) => path === '/sync/rev').length;
    const before = polls();
    await write('Yes');
    await pressKey(messageBox(), { key: 'Enter' });
    await wait();
    assert.equal(browser.posted.length, 1);
    assert.equal(polls(), before + 1);
  });
});
