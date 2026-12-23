import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { FeedItem } from '@/lib/api/endpoints/activity';
import type { Assignee } from '@/lib/api/endpoints/projects';
import { findIssueQuestion } from './issueQuestion';

const assignees = [
  { userId: 'u-zero', kind: 'member' },
  { userId: 'u-bob', kind: 'member' },
  { userId: 'a-build', kind: 'agent' },
] as Assignee[];
const viewer = { id: 'u-zero', username: 'zero' };

// The minute of a comment follows its id unless given.
const comment = (id: number, actorUserId: string, body: string, patch: object = {}) =>
  ({
    id,
    actorUserId,
    body,
    replyToId: null,
    createdAt: `2026-01-01T00:${String(id).padStart(2, '0')}:00.000Z`,
    editedAt: null,
    ...patch,
  }) as FeedItem;

const find = (comments: FeedItem[], reader = viewer) =>
  findIssueQuestion(comments, assignees, reader);

describe('findIssueQuestion', () => {
  it('takes a mention an agent wrote, never one a person wrote', () => {
    const comments = [comment(1, 'a-build', 'Ship it, @zero?'), comment(2, 'u-bob', '@zero look')];
    assert.equal(find(comments).question?.id, 1);
    assert.equal(find([comments[1]]).question, null);
  });

  it('matches the whole username in any case', () => {
    for (const body of ['@zeroday ok?', '@zero-day ok?', 'zero ok?', 'mail me@zero.test'])
      assert.equal(find([comment(1, 'a-build', body)]).question, null, body);
    for (const body of ['@ZERO ok?', 'Ok, @zero.', '(@Zero)'])
      assert.equal(find([comment(1, 'a-build', body)]).question?.id, 1, body);
  });

  it('takes the newest by date, then by id, whatever the order of the list', () => {
    const at = (createdAt: string) => ({ createdAt });
    const newest = comment(3, 'a-build', '@zero three', at('2026-01-02T00:00:00.000Z'));
    const sameTime = comment(4, 'a-build', '@zero four', at('2026-01-02T00:00:00.000Z'));
    const old = comment(9, 'a-build', '@zero nine', at('2026-01-01T00:00:00.000Z'));
    assert.equal(find([old, newest]).question?.id, 3);
    assert.equal(find([sameTime, newest, old]).question?.id, 4);
  });

  it('finds nothing for a viewer without a username', () => {
    assert.equal(
      findIssueQuestion([comment(1, 'a-build', '@zero ok?')], assignees, { id: 'u-zero' }).question,
      null,
    );
  });

  it("reports the viewer's last reply as the answer only when it is to the question", () => {
    const question = comment(1, 'a-build', '@zero ok?');
    const answer = comment(2, 'u-zero', 'Approved', { replyToId: 1 });
    assert.equal(find([question, answer]).answer?.id, 2);
    assert.equal(find([question, comment(3, 'u-bob', 'Yes', { replyToId: 1 })]).answer, null);
    const newer = comment(4, 'a-build', '@zero and now?', { replyToId: 1 });
    assert.equal(find([question, answer, newer]).answer, null);
  });
});
