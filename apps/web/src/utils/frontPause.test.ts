import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import type { ProjectDetail } from '@/lib/api/endpoints/projects';
import { frontPause } from './frontPause';

const read = ({
  name = 'Paused',
  fieldType = 'boolean',
  issueTypeId = null as number | null,
  value = true as boolean | null,
  columnId = 0,
  parentId = null as number | null,
  role = 'member',
  edit = true,
} = {}) =>
  frontPause(
    {
      project: { ref: 'demo.DEMO' },
      columns: ['started', 'completed', 'canceled'].map((stateType, id) => ({ id, stateType })),
      customFields: [
        { id: 4, name: 'Urgent', fieldType: 'boolean', issueTypeId: null },
        { id: 5, name, fieldType, issueTypeId },
      ],
      viewer: { role },
      permissions: { work_items: { edit } },
    } as unknown as ProjectDetail,
    { columnId, parentId, typeId: 1 },
    [{ fieldId: 5, value, valueEnd: null, optionIds: [] }],
  );

describe('frontPause', () => {
  it('finds the yes/no field by either name, in any case', () => {
    for (const name of ['Paused', ' PAUSED ', 'Pausado', 'pausado'])
      assert.equal(read({ name })?.fieldId, 5, name);
    assert.equal(read({ name: 'Paused by' }), null);
    assert.equal(read({ fieldType: 'text' }), null);
  });

  it('takes only a field the type of the issue has', () => {
    assert.ok(read({ issueTypeId: 1 }));
    assert.equal(read({ issueTypeId: 2 }), null);
  });

  it('gives a subtask and a closed issue none', () => {
    assert.equal(read({ parentId: 9 }), null);
    assert.equal(read({ columnId: 1 }), null);
    assert.equal(read({ columnId: 2 }), null);
  });

  it('is paused only when the field says yes', () => {
    assert.equal(read()?.paused, true);
    assert.equal(read({ value: false })?.paused, false);
    assert.equal(read({ value: null })?.paused, false);
  });

  it('tells who may edit work items from who may not', () => {
    assert.equal(read()?.canEdit, true);
    assert.equal(read({ edit: false })?.canEdit, false);
    assert.equal(read({ edit: false, role: 'owner' })?.canEdit, true);
  });
});

it('the name of the button starts with its text, in every language', () => {
  const messages = new URL('../../messages/', import.meta.url);
  for (const locale of readdirSync(messages)) {
    const { pause } = JSON.parse(readFileSync(new URL(`${locale}/issue.json`, messages), 'utf8'));
    assert.ok(pause.pauseFront.startsWith(pause.pause), locale);
    assert.ok(pause.resumeFront.startsWith(pause.resume), locale);
  }
});
