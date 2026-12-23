import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { act } from 'react';
import { useQuery } from '@tanstack/react-query';
import { toast } from 'sonner';
import type { BoardIssue } from '@/lib/api/endpoints/issues';
import { qk } from '@/services/queryKeys';
import { EMPTY_FILTER_SET } from '@/utils/filters';
import { defaultViewSettings } from '@/utils/viewSettings';
import issueMessages from '../../../../../messages/en/issue.json';
import {
  control,
  demoProject,
  dialog,
  escape,
  openBrowser,
  press,
  spyOn,
  wait,
  type Browser,
} from '../../../../../test/sessionTalk';

const text = issueMessages.pause;
const PAUSE = 'Pause front DEMO-1 Demo front';
const RESUME = 'Resume front DEMO-1 Demo front';
const FIELD = { id: 7, name: 'Paused', fieldType: 'boolean', issueTypeId: null, options: [] };

let browser: Browser;
let openedIssues: number[];
let said: string[];
let toastSpy: { mockRestore: () => void };
// What the api holds, which a refetch of the board reads.
let stored: BoardIssue[];

beforeEach(async () => {
  browser = await openBrowser();
  openedIssues = [];
  said = [];
  toastSpy = spyOn(toast, 'success').mockImplementation(((message: string) =>
    said.push(message)) as typeof toast.success);
});
afterEach(async () => {
  toastSpy.mockRestore();
  await browser.close();
});

const front = (paused: boolean, patch: object = {}) =>
  ({
    id: 1,
    projectId: 1,
    identifier: 'DEMO-1',
    title: 'Demo front',
    columnId: 1,
    typeId: null,
    parentId: null,
    links: [],
    checklists: [],
    fieldValues: [{ fieldId: 7, value: paused, valueEnd: null, optionIds: [] }],
    ...patch,
  }) as unknown as BoardIssue;
const closedItem = front(false, { id: 2, title: 'Closed item', columnId: 2, parentId: 1 });

async function show(
  issues: BoardIssue[],
  { readOnly = false, canEdit = true, customFields = [FIELD] as object[] } = {},
) {
  stored = issues;
  const { default: MapView } = await import('./MapView');
  const permissions = { work_items: { read: true, edit: canEdit } };
  function Board() {
    const board = useQuery({
      queryKey: qk.boardIssues('demo.DEMO'),
      queryFn: async () => ({ issues: stored }),
      initialData: { issues },
      staleTime: Infinity,
    });
    return (
      <MapView
        project={demoProject({ issues: board.data.issues, customFields, permissions })}
        allIssues={board.data.issues}
        filters={EMPTY_FILTER_SET}
        columnCounts={new Map()}
        customFields={[]}
        settings={defaultViewSettings('map')}
        onSettingsChange={() => {}}
        onOpenIssue={(id) => openedIssues.push(id)}
        onAddIssue={() => {}}
        newIssueDefaults={{}}
        readOnly={readOnly}
      />
    );
  }
  await browser.show(<Board />);
}

const named = (name: string) =>
  document.querySelector<HTMLButtonElement>(`button[aria-label="${name}"]`);
const anyButton = () => named(PAUSE) ?? named(RESUME);
const badge = () => document.querySelector('[data-slot="badge"]');
const inDialog = (label: string) => {
  const found = [...(dialog()?.querySelectorAll('button') ?? [])].find(
    (each) => each.textContent === label,
  );
  assert.ok(found, `no button "${label}" in the dialog`);
  return found;
};
const WRITE = { path: '/issues/1/fields/7' };

describe('the pause of a front on the map', () => {
  it('asks before it pauses, writes the field, and gives the focus back', async () => {
    await show([front(false)]);
    assert.equal(badge(), null);
    const button = named(PAUSE)!;
    assert.equal(button.textContent, text.pause);
    assert.equal(button.getAttribute('aria-haspopup'), 'dialog');
    assert.ok(button.closest('.nopan'));
    await press(button);
    assert.ok(dialog()?.textContent?.includes(text.confirmText));
    assert.deepEqual(browser.posted, []);

    stored = [front(true)];
    await press(inDialog(text.pause));
    assert.deepEqual(browser.posted, [{ ...WRITE, value: true }]);
    assert.equal(dialog(), null);
    assert.ok(named(RESUME));
    assert.equal(badge()?.textContent, text.paused);
    assert.ok(badge()?.querySelector('svg'));
    assert.deepEqual(said, ['DEMO-1 is paused.']);
    assert.ok(document.activeElement === named(RESUME));
    assert.deepEqual(openedIssues, []);
  });

  it('writes nothing when the dialog is canceled, and gives the focus back', async () => {
    await show([front(false)]);
    for (const leave of [() => press(inDialog('Cancel')), escape]) {
      await press(named(PAUSE)!);
      assert.ok(dialog());
      await leave();
      assert.equal(dialog(), null);
      assert.ok(document.activeElement === named(PAUSE));
    }
    assert.deepEqual(browser.posted, []);
    assert.deepEqual(openedIssues, []);
  });

  it('resumes without asking, and takes no second click while it writes', async () => {
    await show([front(true)]);
    let answer = (_: Response) => {};
    browser.write = () => new Promise((resolve) => (answer = resolve));
    await press(named(RESUME)!);
    assert.equal(dialog(), null);
    const button = anyButton()!;
    assert.equal(button.getAttribute('aria-disabled'), 'true');
    await press(button);
    await press(button);
    assert.equal(dialog(), null);
    assert.deepEqual(browser.posted, [{ ...WRITE, value: false }]);

    stored = [front(false)];
    await act(async () => answer(Response.json({ ok: true })));
    await wait();
    assert.equal(named(PAUSE)?.getAttribute('aria-disabled'), 'false');
    assert.equal(badge(), null);
    assert.deepEqual(said, ['DEMO-1 was resumed.']);
    assert.equal(browser.posted.length, 1);
    assert.deepEqual(openedIssues, []);
  });

  it('writes a double click on the confirmation once', async () => {
    await show([front(false)]);
    await press(named(PAUSE)!);
    let answer = (_: Response) => {};
    browser.write = () => new Promise((resolve) => (answer = resolve));
    const confirm = inDialog(text.pause);
    await press(confirm);
    await press(confirm);
    assert.equal(browser.posted.length, 1);
    stored = [front(true)];
    await act(async () => answer(Response.json({ ok: true })));
    await wait();
    assert.equal(dialog(), null);
    assert.equal(browser.posted.length, 1);
  });

  it('goes back to the state before when the write fails, and says so', async () => {
    const fail = () => Response.json({ message: 'No write' }, { status: 500 });
    await show([front(true)]);
    browser.write = fail;
    await press(named(RESUME)!);
    assert.ok(named(RESUME));
    assert.ok(badge());
    assert.equal(browser.toasts.length, 1);
    assert.equal(named(RESUME)?.getAttribute('aria-disabled'), 'false');

    await browser.close();
    browser = await openBrowser();
    await show([front(false)]);
    browser.write = fail;
    await press(named(PAUSE)!);
    await press(inDialog(text.pause));
    // The dialog stays for another try.
    assert.ok(dialog());
    assert.equal(badge(), null);
    assert.equal(browser.toasts.length, 1);
    await press(inDialog('Cancel'));
    assert.ok(named(PAUSE));
    assert.deepEqual(said, []);
  });

  it('stands beside the toggle of closed items, each with its own effect', async () => {
    await show([front(false), closedItem]);
    await press(control('Show closed (1)'));
    assert.ok(document.body.textContent?.includes('Closed item'));
    assert.equal(dialog(), null);
    await press(named(PAUSE)!);
    assert.ok(dialog());
    assert.ok(document.body.textContent?.includes('Closed item'));
    await press(inDialog('Cancel'));
    assert.deepEqual(openedIssues, []);
  });

  it('shows the badge without the button to who may not edit', async () => {
    await show([front(true)], { canEdit: false });
    assert.ok(badge());
    assert.equal(anyButton(), null);
  });

  it('shows neither without the field, on a subtask, and on a public map', async () => {
    await show([front(true)], { customFields: [{ ...FIELD, name: 'Urgent' }] });
    assert.equal(anyButton() ?? badge(), null);
    await browser.close();
    browser = await openBrowser();
    // Its parent is not on the map, so it stands where a front does.
    await show([front(true, { parentId: 9 })]);
    assert.ok(document.body.textContent?.includes('Demo front'));
    assert.equal(anyButton() ?? badge(), null);
    await browser.close();
    browser = await openBrowser();
    await show([front(true)], { readOnly: true });
    assert.ok(document.body.textContent?.includes('Demo front'));
    assert.equal(anyButton() ?? badge(), null);
  });

  it('shows neither on a closed front', async () => {
    await show([front(true, { columnId: 2 })]);
    await press(control('Show closed fronts (1)'));
    assert.ok(document.body.textContent?.includes('Demo front'));
    assert.equal(anyButton() ?? badge(), null);
  });
});
