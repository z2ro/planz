import assert from 'node:assert/strict';
import { afterEach, describe, it } from 'node:test';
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
  serve,
  SINCE,
  spyOn,
  talk,
  TALK_PATH,
  text,
  wait,
  type Browser,
} from '../../../../../test/sessionTalk';

const MAIN = `main | running | ${SINCE} | demo-laptop | | | ${LINK} | ${KEY}`;
const REVIEW = `review | idle | ${SINCE} | demo-desktop | demo-shop | feat/demo | | ${OTHER_KEY}`;

let browser: Browser;
let closedIssue: number;
let barSpy: { mockRestore: () => void } | undefined;
afterEach(async () => {
  await browser.close();
  barSpy?.mockRestore();
});

const issueWith = (value: string, id = 1) => ({
  id,
  projectId: 1,
  identifier: `DEMO-${id}`,
  sequenceNumber: id,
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
  fields: [{ fieldId: 5, value, valueEnd: null, optionIds: [] }],
});

async function start(options?: { sessionTalk?: boolean }) {
  browser = await openBrowser(options);
  browser.route = serve(
    talk([message('a', 'main words')]),
    talk([message('b', 'review words')], { key: OTHER_KEY }),
  );
  closedIssue = 0;
}

async function showSection(value: string, id = 1) {
  const { default: IssueSessionsPanel } = await import('./IssueSessionsPanel');
  await browser.show(
    <IssueSessionsPanel project={demoProject()} issue={issueWith(value, id) as never} />,
  );
}

async function showIssue(value: string) {
  browser.api['/issues/1'] = issueWith(value);
  // The bar's menus do not settle in jsdom.
  const bar = await import('../actions/IssueActionsBar');
  barSpy = spyOn(bar, 'default').mockImplementation((() => null) as unknown as typeof bar.default);
  const { default: IssueDetail } = await import('./IssueDetail');
  await browser.show(
    <IssueDetail
      project={demoProject()}
      showProject={false}
      issueId={1}
      onClose={() => void closedIssue++}
      onExpand={() => {}}
      onBack={null}
      width={600}
      onWidthChange={() => {}}
      onWidthReset={() => {}}
    />,
  );
}

async function open(name: string) {
  await press(control(name));
  for (let i = 0; i < 100 && !panelText().includes('words'); i++) await wait();
}

describe('a session in the section of an issue', () => {
  it('opens its conversation, with a link and without one', async () => {
    await start();
    await showSection(`${MAIN}\n${REVIEW}`);
    assert.equal(document.querySelector('a'), null);
    assert.doesNotMatch(document.body.textContent ?? '', /new tab/);
    await open('Main session');
    assert.ok(panelText().includes('main words'));
    assert.equal(control(text.openSite).getAttribute('href'), LINK);
    await press(control('Review session'));
    assert.ok(panelText().includes('review words'));
  });

  it('keeps the panel when the last session ends, and not on another issue', async () => {
    await start();
    await showSection(MAIN);
    await open('Main session');
    await showSection('');
    assert.ok(panelText().includes('main words'));
    assert.ok(panelText().includes(text.ended));
    await showSection(MAIN, 2);
    assert.equal(dialog(), null);
  });

  it('gives Escape to the panel first, and leaves the issue open behind it', async () => {
    await start();
    await showIssue(MAIN);
    await open('Main session');
    assert.ok(document.activeElement === dialog());
    // A click in the panel is not one outside the issue.
    await press(dialog()!.querySelector('ol')!);
    assert.equal(closedIssue, 0);
    await escape();
    assert.equal(dialog(), null);
    assert.equal(closedIssue, 0);
    assert.ok(document.activeElement === control('Main session'));
    await escape();
    assert.equal(closedIssue, 1);
  });

  it('opens as before without a key, and without the feature', async () => {
    for (const { sessionTalk, lines } of [
      { sessionTalk: true, lines: [MAIN.replace(KEY, 'not a key'), REVIEW.replace(OTHER_KEY, '')] },
      { sessionTalk: false, lines: [MAIN, REVIEW] },
    ]) {
      await start({ sessionTalk });
      await showSection(lines.join('\n'));
      const [main, review] = document.querySelectorAll('li');
      const link = main.querySelector('a')!;
      assert.equal(link.getAttribute('href'), LINK);
      assert.equal(link.target, '_blank');
      assert.match(link.textContent ?? '', /\(opens in a new tab\)/);
      assert.equal(main.querySelector('button'), null);
      assert.equal(review.querySelector('a, button'), null);
      await press(link);
      assert.equal(dialog(), null);
      assert.ok(!browser.asked.includes(TALK_PATH));
      if (sessionTalk) await browser.close();
    }
  });
});
