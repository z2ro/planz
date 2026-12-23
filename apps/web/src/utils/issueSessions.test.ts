import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { Column } from '@/lib/api/endpoints/columns';
import type { CustomField } from '@/lib/api/endpoints/customFields';
import { issueSessions } from './issueSessions';

const columnById = new Map(
  ['started', 'completed', 'canceled'].map((stateType, id) => [
    id,
    { id, stateType } as unknown as Column,
  ]),
);

const read = (value: string | null, { name = 'Sessions', fieldType = 'text', columnId = 0 } = {}) =>
  issueSessions(
    { columnId },
    [{ fieldId: 5, value, valueEnd: null, optionIds: [] }],
    [{ id: 5, name, fieldType, options: [] } as unknown as CustomField],
    columnById,
  );

const LINK = 'https://claude.ai/code/session_demo';
const GOOD = 'main | idle | 2026-01-01T09:00:00Z | demo-laptop | | |';

describe('issueSessions', () => {
  it('reads every kind and state, with any spaces and either line ending', () => {
    const text = [
      `main | idle | 2026-01-01T09:00:00Z | demo-laptop | | | ${LINK}`,
      'implement|running|2026-01-01T10:00:00.500Z|demo-laptop|demo-shop|feat/demo-cart|',
      '  review  |  queued | 2026-01-01T10:05:00+00:00 |  demo-laptop | demo-shop |  | ',
    ].join('\r\n');
    const machine = 'demo-laptop';
    assert.deepEqual(read(`${text}\r\n`), [
      {
        kind: 'main',
        state: 'idle',
        since: '2026-01-01T09:00:00Z',
        machine,
        repository: '',
        branch: '',
        link: LINK,
      },
      {
        kind: 'implement',
        state: 'running',
        since: '2026-01-01T10:00:00.500Z',
        machine,
        repository: 'demo-shop',
        branch: 'feat/demo-cart',
        link: null,
      },
      {
        kind: 'review',
        state: 'queued',
        since: '2026-01-01T10:05:00+00:00',
        machine,
        repository: 'demo-shop',
        branch: '',
        link: null,
      },
    ]);
  });

  for (const [what, line] of [
    ['too few cells', 'main | idle | 2026-01-01T09:00:00Z | demo-laptop | |'],
    ['too many cells', `${GOOD} |`],
    ['an unknown kind', GOOD.replace('main', 'deploy')],
    ['an unknown state', GOOD.replace('idle', 'paused')],
    ['no date', GOOD.replace('2026-01-01T09:00:00Z', '')],
    ['a date that does not exist', GOOD.replace('2026-01-01', '2026-13-01')],
    ['a date that is not a UTC ISO time', GOOD.replace('2026-01-01T09:00:00Z', '1')],
    ['no machine', GOOD.replace('demo-laptop', '')],
    ['nothing in it', ''],
  ]) {
    it(`leaves out a line with ${what} and keeps the one beside it`, () => {
      assert.equal(read(`${line}\n${GOOD}\n${line}`).length, 1);
    });
  }

  it('keeps a session without its link when the link is to another address', () => {
    for (const link of [
      'http://claude.ai/code/session_demo',
      'https://claude.ai.example.test/',
      'https://claude.ai@example.test/',
      'https://claude.ai',
      'HTTPS://claude.ai/',
      'javascript:alert(1)//https://claude.ai/',
    ]) {
      const [session] = read(`${GOOD} ${link}`);
      assert.equal(session.machine, 'demo-laptop');
      assert.equal(session.link, null, link);
    }
  });

  it('finds the text field by either name, in any case', () => {
    for (const name of ['Sessions', ' SESSIONS ', 'Sessões', 'sessões'])
      assert.equal(read(GOOD, { name }).length, 1, name);
    assert.deepEqual(read(GOOD, { name: 'Session log' }), []);
    assert.deepEqual(read(GOOD, { fieldType: 'markdown' }), []);
    assert.deepEqual(read(null), []);
  });

  it('gives a completed or canceled issue no session', () => {
    assert.deepEqual(read(GOOD, { columnId: 1 }), []);
    assert.deepEqual(read(GOOD, { columnId: 2 }), []);
  });
});
