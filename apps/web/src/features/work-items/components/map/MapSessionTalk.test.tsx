import assert from 'node:assert/strict';
import { afterEach, describe, it } from 'node:test';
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
  serve,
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

async function show(issues: BoardIssue[], { readOnly = false } = {}) {
  const { default: MapView } = await import('./MapView');
  await browser.show(
    <MapView
      project={demoProject({ issues })}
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
});
