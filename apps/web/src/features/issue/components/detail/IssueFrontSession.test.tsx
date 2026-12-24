import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { act } from 'react';
import { toast } from 'sonner';
import { qk } from '@/services/queryKeys';
import issueMessages from '../../../../../messages/en/issue.json';
import {
  demoProject,
  dialog,
  escape,
  LINK,
  openBrowser,
  press,
  spyOn,
  wait,
  type Browser,
} from '../../../../../test/sessionTalk';

const text = issueMessages.mainSession;
const CREATE = 'Create main session of front DEMO-1 Demo front';
const OPEN = 'Open conversation of front DEMO-1 Demo front (opens in a new tab)';
const PAUSE = 'Pause front DEMO-1 Demo front';
const RESUME = 'Resume front DEMO-1 Demo front';
const MAIN = `main | idle | 2026-01-01T09:00:00Z | demo-laptop | | | ${LINK}`;
const WRITE = { path: '/issues/1/fields/8', value: true };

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

function serve({ asked = false, paused = false, sessions = '' } = {}, patch: object = {}) {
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
      { fieldId: 5, value: sessions, optionIds: [] },
      { fieldId: 7, value: paused, optionIds: [] },
      { fieldId: 8, value: asked, optionIds: [] },
      { fieldId: 9, value: true, optionIds: [] },
    ],
    ...patch,
  };
}

async function show({
  canEdit = true,
  withField = true,
  layout = 'panel' as 'panel' | 'page' | 'split',
} = {}) {
  const { default: IssueDetailContent } = await import('./IssueDetailContent');
  const customFields = [
    { id: 5, name: 'Sessões', fieldType: 'text' },
    { id: 7, name: 'Pausado', fieldType: 'boolean' },
    ...(withField ? [{ id: 8, name: 'Abrir sessão', fieldType: 'boolean' }] : []),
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

// Somebody else changes the issue, and the live refresh reads it again.
async function change(...state: Parameters<typeof serve>) {
  serve(...state);
  await act(() => browser.client.invalidateQueries({ queryKey: qk.issue(1) }));
  await wait();
}

const named = (name: string) => document.querySelector<HTMLElement>(`[aria-label="${name}"]`);
const body = () => document.body.textContent ?? '';
const shown = () => ({
  create: named(CREATE) !== null,
  opening: body().includes(text.opening),
  open: named(OPEN) !== null,
  pause: named(PAUSE) !== null,
  resume: named(RESUME) !== null,
  rawField: body().includes('Abrir sessão'),
});
const NOTHING = {
  create: false,
  opening: false,
  open: false,
  pause: false,
  resume: false,
  rawField: false,
};
const confirm = () => [...dialog()!.querySelectorAll('button')].at(-1)!;

describe('the main session of a front in its detail', () => {
  it('asks first, writes the field, says so, and keeps the focus in its place', async () => {
    serve();
    await show();
    assert.deepEqual(shown(), { ...NOTHING, create: true });
    assert.doesNotMatch(body(), /Pausado/);
    const place = named(CREATE)!.parentElement;
    await press(named(CREATE)!);
    assert.ok(dialog()?.textContent?.includes(text.confirmText));
    assert.equal(confirm().textContent, text.create);
    serve({ asked: true });
    await press(confirm());
    assert.equal(dialog(), null);
    assert.deepEqual(browser.posted, [WRITE]);
    assert.deepEqual(shown(), { ...NOTHING, opening: true });
    assert.ok(document.activeElement === place);
    assert.deepEqual(said, ['The main session of DEMO-1 is opening.']);
  });

  it('writes nothing when canceled', async () => {
    serve();
    await show();
    await press(named(CREATE)!);
    await escape();
    assert.equal(dialog(), null);
    assert.ok(document.activeElement === named(CREATE));
    assert.deepEqual(browser.posted, []);
  });

  it('writes a double click once, and keeps the state when the write fails', async () => {
    serve();
    await show();
    let answer = (_: Response) => {};
    browser.write = () => new Promise((resolve) => (answer = resolve));
    await press(named(CREATE)!);
    const button = confirm();
    await press(button);
    await press(button);
    assert.deepEqual(browser.posted, [WRITE]);
    await act(async () => answer(Response.json({ message: 'No write' }, { status: 500 })));
    await wait();
    assert.ok(dialog());
    assert.deepEqual(shown(), { ...NOTHING, create: true });
    assert.equal(browser.toasts.length, 1);
    assert.deepEqual(said, []);
  });

  it('follows what others change: asked, cleared, opened', async () => {
    serve();
    await show();
    await change({ asked: true });
    assert.deepEqual(shown(), { ...NOTHING, opening: true });
    await change();
    assert.deepEqual(shown(), { ...NOTHING, create: true });
    await change({ asked: true, sessions: MAIN });
    assert.deepEqual(shown(), { ...NOTHING, open: true, pause: true });
    const link = named(OPEN) as HTMLAnchorElement;
    assert.equal(link.getAttribute('href'), LINK);
    assert.equal(link.target, '_blank');
    assert.equal(link.rel, 'noopener noreferrer');
  });

  it('shows only the pause, and the raw field, for a main session without a link', async () => {
    serve({ sessions: MAIN.replace(LINK, '') });
    await show();
    assert.deepEqual(shown(), { ...NOTHING, pause: true, rawField: true });
  });

  it('keeps the badge and the resume of a paused front without a session', async () => {
    serve({ paused: true });
    await show();
    assert.deepEqual(shown(), { ...NOTHING, resume: true, create: true });
    assert.ok(body().includes(issueMessages.pause.paused));
  });

  for (const layout of ['panel', 'page', 'split'] as const) {
    it(`takes the place of the raw field, once, in the ${layout} layout`, async () => {
      serve();
      await show({ layout });
      assert.equal(document.querySelectorAll(`[aria-label="${CREATE}"]`).length, 1);
      assert.ok(body().includes('Urgent'));
      assert.equal(shown().rawField, false);
    });
  }

  it('shows a reader the opening, and the raw field where nothing stands for it', async () => {
    serve();
    await show({ canEdit: false });
    assert.deepEqual(shown(), { ...NOTHING, rawField: true });
    await change({ asked: true });
    assert.deepEqual(shown(), { ...NOTHING, opening: true });
  });

  for (const [what, patch] of [
    ['a closed front', { columnId: 2 }],
    ['a subtask', { parentId: 9 }],
  ] as const) {
    it(`leaves the raw field on ${what}`, async () => {
      serve({ asked: true }, patch);
      await show();
      assert.deepEqual(shown(), { ...NOTHING, rawField: true });
    });
  }

  it('changes nothing in a project without the field', async () => {
    serve({ sessions: MAIN });
    await show({ withField: false });
    assert.deepEqual(shown(), { ...NOTHING, pause: true });
    await change();
    assert.deepEqual(shown(), { ...NOTHING, pause: true });
  });
});
