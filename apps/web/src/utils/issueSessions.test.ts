import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { Column } from '@/lib/api/endpoints/columns';
import type { CustomField } from '@/lib/api/endpoints/customFields';
import { issueSessions, issueWakeUps } from './issueSessions';

const columnById = new Map(
  ['started', 'completed', 'canceled'].map((stateType, id) => [
    id,
    { id, stateType } as unknown as Column,
  ]),
);

const readWith =
  <T>(reader: (...issue: Parameters<typeof issueSessions>) => T) =>
  (value: string | null, { name = 'Sessions', fieldType = 'text', columnId = 0 } = {}) =>
    reader(
      { columnId },
      [{ fieldId: 5, value, valueEnd: null, optionIds: [] }],
      [{ id: 5, name, fieldType, options: [] } as unknown as CustomField],
      columnById,
    );
const read = readWith(issueSessions);
const wakeUps = readWith(issueWakeUps);

const LINK = 'https://claude.ai/code/session_demo';
const GOOD = 'main | idle | 2026-01-01T09:00:00Z | demo-laptop | | |';

describe('issueSessions', () => {
  it('reads every kind and state, with any spaces and either line ending', () => {
    const text = [
      `main | idle | 2026-01-01T09:00:00Z | demo-laptop | | | ${LINK} | demo-key-1`,
      'implement|running|2026-01-01T10:00:00.500Z|demo-laptop|demo-shop|feat/demo-cart||Demo-Key-2',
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
        key: 'demo-key-1',
      },
      {
        kind: 'implement',
        state: 'running',
        since: '2026-01-01T10:00:00.500Z',
        machine,
        repository: 'demo-shop',
        branch: 'feat/demo-cart',
        link: null,
        key: 'Demo-Key-2',
      },
      {
        kind: 'review',
        state: 'queued',
        since: '2026-01-01T10:05:00+00:00',
        machine,
        repository: 'demo-shop',
        branch: '',
        link: null,
        key: null,
      },
    ]);
  });

  for (const [what, line] of [
    ['too few cells', 'main | idle | 2026-01-01T09:00:00Z | demo-laptop | |'],
    ['too many cells', `${GOOD} | demo-key-1 |`],
    ['an unknown kind', GOOD.replace('main', 'deploy')],
    ['an unknown state', GOOD.replace('idle', 'paused')],
    ['no date', GOOD.replace('2026-01-01T09:00:00Z', '')],
    ['a date that does not exist', GOOD.replace('2026-01-01', '2026-13-01')],
    ['a day that February does not have', GOOD.replace('2026-01-01', '2026-02-30')],
    ['29 February of a common year', GOOD.replace('2026-01-01', '2026-02-29')],
    [
      'a day that April does not have, with a fraction',
      GOOD.replace('2026-01-01T09:00:00', '2026-04-31T09:00:00.5'),
    ],
    ['a date that is not a UTC ISO time', GOOD.replace('2026-01-01T09:00:00Z', '1')],
    ['no machine', GOOD.replace('demo-laptop', '')],
    ['nothing in it', ''],
  ]) {
    it(`leaves out a line with ${what} and keeps the one beside it`, () => {
      assert.equal(read(`${line}\n${GOOD}\n${line}`).length, 1);
    });
  }

  it('reads a real date, with and without seconds and fractions', () => {
    for (const since of [
      '2028-02-29T09:00Z',
      '2028-02-29T09:00:00Z',
      '2028-02-29T23:59:59.999+00:00',
      '2026-12-31T23:59Z',
      '2026-04-30T00:00:00.5Z',
    ])
      assert.equal(read(GOOD.replace('2026-01-01T09:00:00Z', since))[0]?.since, since);
  });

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

  it('keeps a session without its key when the key is not one', () => {
    const key = 'k'.repeat(64);
    assert.equal(read(`${GOOD} | ${key}`)[0].key, key);
    for (const bad of ['', 'demo key', 'demo/key', 'demo_key', 'démo', `${key}k`]) {
      const [session] = read(`${GOOD} | ${bad}`);
      assert.equal(session.machine, 'demo-laptop');
      assert.equal(session.key, null, bad);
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

describe('issueWakeUps', () => {
  const LATER = 'later | 2026-01-02T09:00:00Z | Read the build again';

  it('reads the wake-ups between the sessions, which stay the sessions they were', () => {
    const text = `${LATER}\r\n${GOOD}\r\nlater|2026-01-01T09:00Z|`;
    assert.deepEqual(wakeUps(text), [
      { time: '2026-01-02T09:00:00Z', reason: 'Read the build again' },
      { time: '2026-01-01T09:00Z', reason: '' },
    ]);
    assert.deepEqual(read(text), read(GOOD));
    assert.equal(read(GOOD).length, 1);
  });

  it('leaves out a line in another form', () => {
    for (const line of [
      GOOD,
      'later | 2026-01-02T09:00:00Z',
      `${LATER} | more`,
      LATER.replace('later', 'Later on'),
      LATER.replace('2026-01-02T09:00:00Z', 'tomorrow'),
      LATER.replace('2026-01-02T09:00:00Z', '2026-01-02T09:00:00-03:00'),
      LATER.replace('2026-01-02', '2026-02-30'),
    ])
      assert.deepEqual(wakeUps(line), [], line);
  });

  it('gives a closed issue none, nor one whose field has another name', () => {
    assert.equal(wakeUps(LATER, { name: 'Sessões' }).length, 1);
    assert.deepEqual(wakeUps(LATER, { columnId: 1 }), []);
    assert.deepEqual(wakeUps(LATER, { name: 'Session log' }), []);
    assert.deepEqual(wakeUps(null), []);
  });
});
