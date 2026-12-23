import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { toast } from 'sonner';
import issueMessages from '../../../../../messages/en/issue.json';
import {
  demoProject,
  dialog,
  openBrowser,
  press,
  spyOn,
  type Browser,
} from '../../../../../test/sessionTalk';

const text = issueMessages.pause;
const PAUSE = 'Pause front DEMO-1 Demo front';
const RESUME = 'Resume front DEMO-1 Demo front';
const LINK = 'https://git.example.test/demo-shop/7';
const AT = '2026-01-01T09:00:00Z';
const LINES = [
  `demo-shop!7 | Approved | ${AT} | ${LINK}`,
  `<b>demo</b> | **merged** <img src=x> | ${AT} | javascript:alert(1)`,
  `demo-shop!8 | Opened | ${AT} | http://git.example.test/8`,
  `demo-shop!9 | Opened | ${AT}`,
  `demo-shop!10 | Opened | yesterday | ${LINK}`,
].join('\n');

let browser: Browser;
let spies: { mockRestore: () => void }[];
let said: string[];

beforeEach(async () => {
  browser = await openBrowser();
  said = [];
  // The bar's menus do not settle in jsdom.
  const bar = await import('../actions/IssueActionsBar');
  spies = [
    spyOn(bar, 'default').mockImplementation((() => null) as unknown as typeof bar.default),
    spyOn(toast, 'success').mockImplementation(((message: string) =>
      said.push(message)) as typeof toast.success),
  ];
});
afterEach(async () => {
  for (const spy of spies) spy.mockRestore();
  await browser.close();
});

const serve = (paused: boolean, patch: object = {}) => {
  browser.api['/issues/1'] = {
    id: 1,
    projectId: 1,
    identifier: 'DEMO-1',
    sequenceNumber: 1,
    title: 'Demo front',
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
    fields: [
      { fieldId: 7, value: paused, optionIds: [] },
      { fieldId: 8, value: LINES, optionIds: [] },
      { fieldId: 9, value: true, optionIds: [] },
    ],
    ...patch,
  };
};

async function show({ canEdit = true, layout = 'panel' as 'panel' | 'page' | 'split' } = {}) {
  const { default: IssueDetailContent } = await import('./IssueDetailContent');
  const customFields = [
    { id: 7, name: 'Pausado', fieldType: 'boolean' },
    { id: 8, name: 'mrs', fieldType: 'text' },
    { id: 9, name: 'Urgent', fieldType: 'boolean' },
  ].map((field) => ({ ...field, issueTypeId: null, options: [], showInBody: false }));
  const permissions = { work_items: { read: true, edit: canEdit } };
  await browser.show(
    <IssueDetailContent
      project={demoProject({ customFields, permissions })}
      issueId={1}
      layout={layout}
    />,
  );
}

const named = (name: string) =>
  document.querySelector<HTMLButtonElement>(`button[aria-label="${name}"]`);
const badge = () =>
  [...document.querySelectorAll('[data-slot="badge"]')].find(
    (each) => each.textContent === text.paused,
  );
const body = () => document.body.textContent ?? '';
const section = () =>
  [...document.querySelectorAll('button')].find((each) => each.textContent === 'MRs3');

describe('the pause of a front in its detail', () => {
  it('pauses after a confirmation and resumes without one', async () => {
    serve(false);
    await show();
    assert.equal(badge(), undefined);
    await press(named(PAUSE)!);
    assert.ok(dialog()?.textContent?.includes(text.confirmText));
    const confirm = [...dialog()!.querySelectorAll('button')].at(-1)!;
    assert.equal(confirm.textContent, text.pause);
    serve(true);
    await press(confirm);
    assert.equal(dialog(), null);
    assert.ok(badge());
    assert.ok(document.activeElement === named(RESUME));

    serve(false);
    await press(named(RESUME)!);
    assert.equal(dialog(), null);
    assert.ok(named(PAUSE));
    assert.equal(badge(), undefined);
    const path = '/issues/1/fields/7';
    assert.deepEqual(browser.posted, [
      { path, value: true },
      { path, value: false },
    ]);
    assert.deepEqual(said, ['DEMO-1 is paused.', 'DEMO-1 was resumed.']);
  });

  it('keeps the state when the write fails, and says so', async () => {
    serve(true);
    await show();
    browser.write = () => Response.json({ message: 'No write' }, { status: 500 });
    await press(named(RESUME)!);
    assert.ok(named(RESUME));
    assert.ok(badge());
    assert.equal(browser.toasts.length, 1);
    assert.deepEqual(said, []);
  });

  for (const layout of ['panel', 'page', 'split'] as const) {
    it(`takes the place of the raw field, once, in the ${layout} layout`, async () => {
      serve(true);
      await show({ layout });
      assert.equal(document.querySelectorAll(`[aria-label="${RESUME}"]`).length, 1);
      assert.ok(body().includes('Urgent'));
      assert.doesNotMatch(body(), /Pausado/);
    });
  }

  it('leaves the raw field where the button does not show', async () => {
    serve(true);
    await show({ canEdit: false });
    assert.ok(badge());
    assert.equal(named(RESUME), null);
    assert.ok(body().includes('Pausado'));
  });

  for (const [what, patch] of [
    ['a closed front', { columnId: 2 }],
    ['a subtask', { parentId: 9 }],
  ] as const) {
    it(`shows no button, badge or merge request on ${what}`, async () => {
      serve(true, patch);
      await show();
      assert.equal(named(RESUME) ?? named(PAUSE), null);
      assert.equal(badge(), undefined);
      assert.ok(body().includes('Pausado'));
      assert.equal(section(), undefined);
      assert.doesNotMatch(body(), /demo-shop|mrs/);
    });
  }
});

describe('the merge requests of a front', () => {
  it('lists the good lines as text, and links only the https one', async () => {
    serve(false);
    await show();
    const list = section()?.closest('.border-t')?.querySelectorAll('li') ?? [];
    assert.equal(list.length, 3);
    const [first, second, third] = list;
    const link = first.querySelector('a')!;
    assert.equal(link.getAttribute('href'), LINK);
    assert.equal(link.target, '_blank');
    assert.equal(link.rel, 'noopener noreferrer');
    assert.match(first.textContent ?? '', /^demo-shop!7 \(opens in a new tab\)Approved · .*ago$/);
    assert.equal(first.querySelector('time')?.getAttribute('datetime'), AT);
    assert.match(second.textContent ?? '', /^<b>demo<\/b>\*\*merged\*\* <img src=x> · /);
    assert.equal(second.querySelector('b, img, strong, a'), null);
    assert.equal(third.querySelector('a'), null);
  });

  it('shows no section without a line, and no raw field either', async () => {
    serve(false, { fields: [{ fieldId: 8, value: 'not a line', optionIds: [] }] });
    await show();
    assert.doesNotMatch(body(), /MRs|mrs|not a line/);
  });
});
