import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { Column } from '@/lib/api/endpoints/columns';
import type { CustomField } from '@/lib/api/endpoints/customFields';
import { frontMergeRequests } from './frontMergeRequests';

const columns = ['started', 'completed', 'canceled'].map(
  (stateType, id) => ({ id, stateType }) as unknown as Column,
);

const read = (
  value: string | null,
  { name = 'MRs', fieldType = 'text', columnId = 0, parentId = null as number | null } = {},
) =>
  frontMergeRequests(
    { columnId, parentId },
    [{ fieldId: 5, value, valueEnd: null, optionIds: [] }],
    [{ id: 5, name, fieldType, options: [] } as unknown as CustomField],
    columns,
  );

const LINK = 'https://git.example.test/demo-shop/7';
const AT = '2026-01-01T09:00:00Z';
const GOOD = `demo-shop!7 | Approved | ${AT} | ${LINK}`;

describe('frontMergeRequests', () => {
  it('reads one merge request per line, with any spaces and either line ending', () => {
    assert.deepEqual(read(`${GOOD}\r\n demo-shop!8|Opened|${AT}|\r\n`), [
      { name: 'demo-shop!7', event: 'Approved', at: AT, link: LINK },
      { name: 'demo-shop!8', event: 'Opened', at: AT, link: null },
    ]);
  });

  for (const [what, line] of [
    ['3 parts', `demo-shop!7 | Approved | ${AT}`],
    ['5 parts', `${GOOD} | more`],
    ['no name', GOOD.replace('demo-shop!7', '')],
    ['no time', GOOD.replace(AT, '')],
    ['a time of another zone', GOOD.replace(AT, '2026-01-01T09:00:00-03:00')],
    ['a time without a zone', GOOD.replace(AT, '2026-01-01T09:00:00')],
    ['a day that does not exist', GOOD.replace('2026-01-01', '2026-02-30')],
    ['nothing in it', ''],
  ]) {
    it(`leaves out a line with ${what} and keeps the one beside it`, () => {
      assert.equal(read(`${line}\n${GOOD}\n${line}`).length, 1);
    });
  }

  it('keeps the merge request without its link when that is not a valid https address', () => {
    for (const link of [
      'http://git.example.test/7',
      'javascript:alert(1)',
      'javascript:alert(1)//https://git.example.test/',
      'HTTPS://git.example.test/7',
      'https://',
      'https://a b/',
      '//git.example.test/7',
    ])
      assert.deepEqual(read(GOOD.replace(LINK, link)), [
        { name: 'demo-shop!7', event: 'Approved', at: AT, link: null },
      ]);
  });

  it('finds the text field in any case', () => {
    for (const name of ['MRs', 'mrs', ' MRS ']) assert.equal(read(GOOD, { name }).length, 1, name);
    assert.deepEqual(read(GOOD, { name: 'MR' }), []);
    assert.deepEqual(read(GOOD, { fieldType: 'markdown' }), []);
    assert.deepEqual(read(null), []);
  });

  it('gives a subtask and a closed issue none', () => {
    assert.deepEqual(read(GOOD, { parentId: 9 }), []);
    assert.deepEqual(read(GOOD, { columnId: 1 }), []);
    assert.deepEqual(read(GOOD, { columnId: 2 }), []);
  });
});
