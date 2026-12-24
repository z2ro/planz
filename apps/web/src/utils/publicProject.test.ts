import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { FeedItem } from '@/lib/api/endpoints/activity';
import type { PublicScaffold } from '@/lib/api/endpoints/share';
import { toPublicFeed } from './publicProject';

const scaffold = {
  customFields: [
    { id: 1, name: 'Sessões', fieldType: 'text' },
    { id: 2, name: 'Notes', fieldType: 'text' },
    { id: 3, name: 'Sessions', fieldType: 'number' },
    { id: 4, name: 'Pausado', fieldType: 'boolean' },
    { id: 5, name: 'mrs', fieldType: 'text' },
    { id: 6, name: 'Urgent', fieldType: 'boolean' },
    { id: 7, name: 'Paused', fieldType: 'text' },
    { id: 8, name: 'Abrir sessão', fieldType: 'boolean' },
  ],
} as unknown as PublicScaffold;

const kept = (action: string, id: number, value: string) =>
  toPublicFeed(scaffold, [{ action, payload: { subject: { id, value } } } as unknown as FeedItem])
    .length === 1;

describe('toPublicFeed', () => {
  it('leaves out the changes of the session field, also of a renamed or deleted one', () => {
    assert.equal(kept('field', 1, 'Sessões'), false);
    assert.equal(kept('field', 1, 'Log'), false, 'named Log before');
    assert.equal(kept('field', 2, ' SESSIONS '), false, 'named Sessions before');
    assert.equal(kept('field', 9, 'Sessions'), false, 'deleted');
  });

  it('leaves out the changes of the pause and of the merge requests in the same way', () => {
    assert.equal(kept('field', 4, 'Pausado'), false);
    assert.equal(kept('field', 4, 'Urgent'), false, 'named Urgent before');
    assert.equal(kept('field', 6, ' PAUSED '), false, 'named Paused before');
    assert.equal(kept('field', 9, 'Paused'), false, 'deleted');
    assert.equal(kept('field', 5, 'MRs'), false);
    assert.equal(kept('field', 2, 'MRs'), false, 'named MRs before');
    assert.equal(kept('field', 9, 'MRs'), false, 'deleted');
    assert.equal(kept('field', 6, 'Urgent'), true);
    assert.equal(kept('field', 7, 'Paused'), true, 'of another type');
  });

  it('leaves out the changes of the field that asks for a session in the same way', () => {
    assert.equal(kept('field', 8, 'Abrir sessão'), false);
    assert.equal(kept('field', 8, 'Urgent'), false, 'named Urgent before');
    assert.equal(kept('field', 6, ' OPEN SESSION '), false, 'named Open session before');
    assert.equal(kept('field', 9, 'Open session'), false, 'deleted');
    assert.equal(kept('field', 7, 'Open session'), true, 'of another type');
  });

  it('keeps every other entry', () => {
    assert.equal(kept('field', 2, 'Notes'), true);
    assert.equal(kept('field', 3, 'Sessions'), true, 'of another type');
    assert.equal(kept('field', 9, 'Sessions notes'), true);
    assert.equal(kept('checklist_item_add', 1, 'Sessions'), true, 'a checklist');
    assert.equal(
      toPublicFeed(scaffold, [{ kind: 'comment', action: null, payload: {} } as FeedItem]).length,
      1,
    );
  });
});
