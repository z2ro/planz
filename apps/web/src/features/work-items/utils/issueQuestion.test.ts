import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { FeedItem } from '@/lib/api/endpoints/activity';
import type { Assignee } from '@/lib/api/endpoints/projects';
import { findIssueQuestion } from './issueQuestion';

const assignees = [
  { userId: 'u-ada', kind: 'member' },
  { userId: 'u-bob', kind: 'member' },
  { userId: 'a-build', kind: 'agent' },
] as Assignee[];
const viewer = { id: 'u-ada', username: 'ada' };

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
    const comments = [comment(1, 'a-build', 'Ship it, @ada?'), comment(2, 'u-bob', '@ada look')];
    assert.equal(find(comments).question?.id, 1);
    assert.equal(find([comments[1]]).question, null);
  });

  it('matches the whole username in any case', () => {
    for (const body of ['@adaline ok?', '@ada-day ok?', 'ada ok?', 'mail me@ada.test'])
      assert.equal(find([comment(1, 'a-build', body)]).question, null, body);
    for (const body of ['@ADA ok?', 'Ok, @ada.', '(@Ada)'])
      assert.equal(find([comment(1, 'a-build', body)]).question?.id, 1, body);
  });

  it('takes the newest by date, then by id, whatever the order of the list', () => {
    const at = (createdAt: string) => ({ createdAt });
    const newest = comment(3, 'a-build', '@ada three', at('2026-01-02T00:00:00.000Z'));
    const sameTime = comment(4, 'a-build', '@ada four', at('2026-01-02T00:00:00.000Z'));
    const old = comment(9, 'a-build', '@ada nine', at('2026-01-01T00:00:00.000Z'));
    assert.equal(find([old, newest]).question?.id, 3);
    assert.equal(find([sameTime, newest, old]).question?.id, 4);
  });

  it('finds nothing for a viewer without a username', () => {
    assert.equal(
      findIssueQuestion([comment(1, 'a-build', '@ada ok?')], assignees, { id: 'u-ada' }).question,
      null,
    );
  });

  it('prefers a top-level comment with a known ending to a newer one without', () => {
    const asked = comment(1, 'a-build', '@ada ok?\n\nApproved = deploy');
    const done = comment(2, 'a-build', 'Done, @ada');
    const reply = comment(3, 'a-build', '@ada ok?\nApproved = delete', { replyToId: 1 });
    const person = comment(4, 'u-bob', '@ada\nApproved = delete');
    assert.equal(find([asked, done, reply, person]).question?.id, 1);
    const later = comment(5, 'a-build', '@ada which?\nAnswer in the conversation');
    assert.equal(find([asked, done, later]).question?.id, 5);
    assert.equal(find([asked, done, later]).ending, 'conversation');
    // Without one, the newest mention stands and cannot be approved, whatever a reply says.
    const fallback = find([done, reply]);
    assert.equal(fallback.question?.id, 3);
    assert.equal(fallback.ending, null);
  });

  it('reads the last line that is not empty', () => {
    const ending = (lines: string) => find([comment(1, 'a-build', `@ada?\n${lines}`)]).ending;
    const approved = (meaning: string) => ({ word: 'Approved', meaning });
    for (const [line, expected] of [
      ['Approved = deploy it', approved('deploy it')],
      ['  APPROVED=deploy it  \r\n\n', approved('deploy it')],
      ['aprovado = publicar', { word: 'Aprovado', meaning: 'publicar' }],
      ['**Approved = deploy it**', approved('deploy it')],
      ['`Approved = deploy it`', approved('deploy it')],
      ['**`Approved = deploy it`**', approved('deploy it')],
      ['**Approved** = `deploy it`', approved('deploy it')],
      ['**Approved =** deploy it', approved('deploy it')],
      ['Approved = run `make`', approved('run `make`')],
      ['Approved = delete *.log', approved('delete *.log')],
      ['Approved = a = b', approved('a = b')],
      ['Responda na conversa', 'conversation'],
      ['** answer in the CONVERSATION **', 'conversation'],
      ['Responda na conversa.', 'conversation'],
      ['**Answer in the conversation.**', 'conversation'],
      ['`Answer in the conversation`.', 'conversation'],
      ['Approved = deploy\nThanks', null],
      ['Approved =', null],
      ['Approved = **', null],
      ['Not approved = deploy', null],
      ['Please answer in the conversation', null],
    ] as const)
      assert.deepEqual(ending(line), expected, line);
  });

  it('reads a very long last line in linear time', () => {
    const line = `Answer in the conversation${'`'.repeat(200_000)}`;
    const ending = (last: string) => find([comment(1, 'a-build', `@ada?\n${last}`)]).ending;
    const start = performance.now();
    assert.equal(ending(`${line}x`), null);
    assert.equal(ending(line), 'conversation');
    assert.equal(ending(`${line}.${'*'.repeat(200_000)}`), 'conversation');
    const elapsed = performance.now() - start;
    assert.ok(elapsed < 1000, `took ${Math.round(elapsed)} ms`);
  });

  it("reports the viewer's newest reply to the question, whatever they answered elsewhere", () => {
    const question = comment(1, 'a-build', '@ada ok?');
    const answer = comment(2, 'u-ada', 'Approved', { replyToId: 1 });
    assert.equal(find([question, answer]).answer?.id, 2);
    assert.equal(find([question, comment(3, 'u-bob', 'Yes', { replyToId: 1 })]).answer, null);
    const newer = comment(4, 'a-build', '@ada and now?', { replyToId: 1 });
    assert.equal(find([question, answer, newer]).answer, null);
    const elsewhere = comment(6, 'u-ada', 'Thanks', { replyToId: 5 });
    const second = comment(3, 'u-ada', 'Wait', { replyToId: 1 });
    assert.equal(find([question, second, answer, elsewhere]).answer?.id, 3);
  });
});
