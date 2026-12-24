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

const yesNo = (id: number, name: string) => ({
  id,
  name,
  fieldType: 'boolean',
  issueTypeId: null,
  options: [],
});
const SESSIONS = { ...yesNo(5, 'Sessões'), fieldType: 'text' };
const WITHOUT_FIELD = [SESSIONS, yesNo(7, 'Pausado')];
const FIELDS = [...WITHOUT_FIELD, yesNo(8, 'Abrir sessão')];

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

const front = ({ asked = false, paused = false, sessions = '' } = {}, patch: object = {}) =>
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
    fieldValues: [
      { fieldId: 5, value: sessions, valueEnd: null, optionIds: [] },
      { fieldId: 7, value: paused, valueEnd: null, optionIds: [] },
      { fieldId: 8, value: asked, valueEnd: null, optionIds: [] },
    ],
    ...patch,
  }) as unknown as BoardIssue;

async function show(
  issue: BoardIssue,
  { readOnly = false, canEdit = true, customFields = FIELDS as object[] } = {},
) {
  stored = [issue];
  const { default: MapView } = await import('./MapView');
  const permissions = { work_items: { read: true, edit: canEdit } };
  function Board() {
    const { issues } = useQuery({
      queryKey: qk.boardIssues('demo.DEMO'),
      queryFn: async () => ({ issues: stored }),
      initialData: { issues: stored },
      staleTime: Infinity,
    }).data;
    return (
      <MapView
        project={demoProject({ issues, customFields, permissions })}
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
      />
    );
  }
  await browser.show(<Board />);
}

// Somebody else changes the issue, and the live refresh reads the board again.
async function change(issue: BoardIssue) {
  stored = [issue];
  await act(() => browser.client.invalidateQueries({ queryKey: qk.boardIssues('demo.DEMO') }));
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
});
const NOTHING = { create: false, opening: false, open: false, pause: false, resume: false };
const inDialog = (label: string) => {
  const found = [...(dialog()?.querySelectorAll('button') ?? [])].find(
    (each) => each.textContent === label,
  );
  assert.ok(found, `no button "${label}" in the dialog`);
  return found;
};

describe('the main session of a front on the map', () => {
  it('asks first, writes the field, says so, and keeps the focus in its place', async () => {
    await show(front());
    assert.deepEqual(shown(), { ...NOTHING, create: true });
    const button = named(CREATE)!;
    assert.equal(button.textContent, text.create);
    assert.equal(button.getAttribute('aria-haspopup'), 'dialog');
    assert.ok(button.closest('.nopan'));
    const place = button.parentElement;
    await press(button);
    assert.ok(dialog()?.textContent?.includes(text.confirmTitle));
    assert.ok(dialog()?.textContent?.includes(text.confirmText));
    assert.deepEqual(browser.posted, []);

    stored = [front({ asked: true })];
    await press(inDialog(text.create));
    assert.deepEqual(browser.posted, [WRITE]);
    assert.equal(dialog(), null);
    assert.deepEqual(shown(), { ...NOTHING, opening: true });
    assert.ok(place?.querySelector('svg'));
    assert.ok(document.activeElement === place);
    assert.deepEqual(said, ['The main session of DEMO-1 is opening.']);
    assert.deepEqual(openedIssues, []);
  });

  it('writes nothing when the dialog is canceled, and gives the focus back', async () => {
    await show(front());
    for (const leave of [() => press(inDialog('Cancel')), escape]) {
      await press(named(CREATE)!);
      assert.ok(dialog());
      await leave();
      assert.equal(dialog(), null);
      assert.ok(document.activeElement === named(CREATE));
    }
    assert.deepEqual(browser.posted, []);
    assert.deepEqual(openedIssues, []);
  });

  it('writes a double click on the confirmation once', async () => {
    await show(front());
    await press(named(CREATE)!);
    let answer = (_: Response) => {};
    browser.write = () => new Promise((resolve) => (answer = resolve));
    const confirm = inDialog(text.create);
    await press(confirm);
    await press(confirm);
    assert.equal(browser.posted.length, 1);
    stored = [front({ asked: true })];
    await act(async () => answer(Response.json({ ok: true })));
    await wait();
    assert.equal(dialog(), null);
    assert.equal(browser.posted.length, 1);
  });

  it('goes back to the button when the write fails, says so, and takes another try', async () => {
    await show(front());
    browser.write = () => Response.json({ message: 'No write' }, { status: 500 });
    await press(named(CREATE)!);
    await press(inDialog(text.create));
    assert.ok(dialog());
    assert.deepEqual(shown(), { ...NOTHING, create: true });
    assert.equal(browser.toasts.length, 1);
    assert.deepEqual(said, []);

    browser.write = () => Response.json({ ok: true });
    stored = [front({ asked: true })];
    await press(inDialog(text.create));
    assert.equal(browser.posted.length, 2);
    assert.deepEqual(shown(), { ...NOTHING, opening: true });
  });

  it('follows what others change: asked, cleared, opened, ended', async () => {
    await show(front());
    await change(front({ asked: true }));
    assert.deepEqual(shown(), { ...NOTHING, opening: true });
    await change(front());
    assert.deepEqual(shown(), { ...NOTHING, create: true });
    await change(front({ asked: true, sessions: MAIN }));
    assert.deepEqual(shown(), { ...NOTHING, open: true, pause: true });
    await change(front({ sessions: MAIN }));
    assert.deepEqual(shown(), { ...NOTHING, open: true, pause: true });
    await change(front());
    assert.deepEqual(shown(), { ...NOTHING, create: true });
  });

  it('writes nothing when somebody else asked while the dialog was open', async () => {
    await show(front());
    await press(named(CREATE)!);
    await change(front({ asked: true }));
    await press(inDialog(text.create));
    assert.equal(dialog(), null);
    assert.deepEqual(browser.posted, []);
    assert.deepEqual(said, []);
  });

  it('links the conversation in a new tab, and the click does not open the issue', async () => {
    await show(front({ sessions: MAIN }));
    const link = named(OPEN) as HTMLAnchorElement;
    assert.equal(link.textContent, text.conversation);
    assert.equal(link.getAttribute('href'), LINK);
    assert.equal(link.target, '_blank');
    assert.equal(link.rel, 'noopener noreferrer');
    link.addEventListener('click', (event) => event.preventDefault());
    await press(link);
    assert.deepEqual(openedIssues, []);
  });

  it('shows only the pause for a main session without a link', async () => {
    await show(front({ asked: true, sessions: MAIN.replace(LINK, '') }));
    assert.deepEqual(shown(), { ...NOTHING, pause: true });
  });

  it('keeps the badge and the resume of a paused front without a session', async () => {
    for (const asked of [false, true]) {
      await show(front({ paused: true, asked }));
      assert.deepEqual(shown(), { ...NOTHING, resume: true, create: !asked, opening: asked });
      assert.ok(document.querySelector('[data-slot="badge"]'));
      await browser.close();
      browser = await openBrowser();
    }
  });

  it('shows a reader the opening and the conversation, but no button', async () => {
    await show(front(), { canEdit: false });
    assert.deepEqual(shown(), NOTHING);
    await change(front({ asked: true }));
    assert.deepEqual(shown(), { ...NOTHING, opening: true });
    await change(front({ sessions: MAIN }));
    assert.deepEqual(shown(), { ...NOTHING, open: true });
  });

  for (const [what, issue, options, pause] of [
    ['without the field', front({ asked: true }), { customFields: WITHOUT_FIELD }, true],
    [
      'without the field, with a session',
      front({ sessions: MAIN }),
      { customFields: WITHOUT_FIELD },
      true,
    ],
    ['on a subtask', front({ asked: true }, { parentId: 9 }), {}, false],
    ['on a public map', front({ asked: true }), { readOnly: true }, false],
  ] as const) {
    it(`shows nothing of it ${what}`, async () => {
      await show(issue, options as Parameters<typeof show>[1]);
      assert.ok(body().includes('Demo front'));
      assert.deepEqual(shown(), { ...NOTHING, pause });
    });
  }
});
