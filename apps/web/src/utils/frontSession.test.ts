import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import type { ProjectDetail } from '@/lib/api/endpoints/projects';
import type { FrontPause } from './frontPause';
import { frontSession, pauseBeside, type FrontSession } from './frontSession';

const LINK = 'https://claude.ai/code/session_demo';
const line = (kind: string, link = LINK) =>
  `${kind} | idle | 2026-01-01T09:00:00Z | demo-laptop | | | ${link}`;

const read = ({
  name = 'Open session',
  fieldType = 'boolean',
  issueTypeId = null as number | null,
  value = false as boolean | null,
  sessions = '',
  columnId = 0,
  parentId = null as number | null,
  role = 'member',
  edit = true,
} = {}) =>
  frontSession(
    {
      project: { ref: 'demo.DEMO' },
      columns: ['started', 'completed', 'canceled'].map((stateType, id) => ({ id, stateType })),
      customFields: [
        { id: 4, name: 'Urgent', fieldType: 'boolean', issueTypeId: null },
        { id: 5, name, fieldType, issueTypeId },
        { id: 6, name: 'Sessões', fieldType: 'text', issueTypeId: null },
      ],
      viewer: { role },
      permissions: { work_items: { edit } },
    } as unknown as ProjectDetail,
    { columnId, parentId, typeId: 1 },
    [
      { fieldId: 5, value, valueEnd: null, optionIds: [] },
      { fieldId: 6, value: sessions, valueEnd: null, optionIds: [] },
    ],
  );

describe('frontSession', () => {
  it('finds the yes/no field by either name, in any case', () => {
    for (const name of ['Open session', ' OPEN SESSION ', 'Abrir sessão', 'abrir SESSÃO'])
      assert.equal(read({ name })?.fieldId, 5, name);
    assert.equal(read({ name: 'Open sessions' }), null);
    assert.equal(read({ fieldType: 'text' }), null);
  });

  it('takes only a field the type of the issue has', () => {
    assert.ok(read({ issueTypeId: 1 }));
    assert.equal(read({ issueTypeId: 2 }), null);
  });

  it('gives a subtask and a closed issue none, whatever the field says', () => {
    for (const value of [true, false]) {
      assert.equal(read({ value, parentId: 9 }), null);
      assert.equal(read({ value, columnId: 1 }), null);
      assert.equal(read({ value, columnId: 2 }), null);
    }
  });

  it('offers a session only to who may edit work items', () => {
    assert.equal(read()?.state, 'none');
    assert.equal(read({ value: null })?.state, 'none');
    assert.equal(read({ edit: false }), null);
    assert.equal(read({ edit: false, role: 'owner' })?.state, 'none');
  });

  it('is opening for every reader while the field is set', () => {
    assert.equal(read({ value: true })?.state, 'opening');
    assert.equal(read({ value: true, edit: false })?.state, 'opening');
  });

  it('is open with a main line, also while the field is set', () => {
    for (const value of [true, false]) {
      const session = read({ value, edit: false, sessions: `${line('review')}\n${line('main')}` });
      assert.equal(session?.state, 'open');
      assert.equal(session?.link, LINK);
      assert.equal(read({ value, sessions: line('main', '') }), null);
      assert.equal(read({ value, sessions: line('main', 'https://example.test/') }), null);
    }
  });

  it('takes no other kind of session, and no broken line, for the main one', () => {
    assert.equal(read({ sessions: `${line('implement')}\n${line('review')}` })?.state, 'none');
    assert.equal(read({ sessions: 'main | idle' })?.state, 'none');
  });
});

it('the pause gives way to a missing main session, but not on a paused front', () => {
  const pause = (paused: boolean) => ({ paused, canEdit: true }) as FrontPause;
  const session = (state: string) => ({ state }) as FrontSession;
  for (const state of ['none', 'opening']) {
    assert.equal(pauseBeside(session(state), pause(false)), null);
    assert.equal(pauseBeside(session(state), pause(true))?.paused, true);
  }
  for (const beside of [null, session('open')]) {
    assert.equal(pauseBeside(beside, pause(false))?.paused, false);
    assert.equal(pauseBeside(beside, pause(true))?.paused, true);
  }
  assert.equal(pauseBeside(session('none'), null), null);
});

it('the name of each control starts with its text, in every language', () => {
  const messages = new URL('../../messages/', import.meta.url);
  for (const locale of readdirSync(messages)) {
    const { mainSession } = JSON.parse(
      readFileSync(new URL(`${locale}/issue.json`, messages), 'utf8'),
    );
    for (const key of ['create', 'conversation']) {
      const name: string = mainSession[`${key}Front`];
      assert.ok(name.startsWith(mainSession[key]), `${locale} ${key}`);
      assert.ok(name.includes('{front}'), `${locale} ${key}`);
    }
  }
});
