import assert from 'node:assert/strict';
import { it } from 'node:test';
import type { FeedItem } from '@/lib/api/endpoints/activity';
import type { TalkItem } from '@/utils/sessionTalk';
import { agent } from '../../test/sessionTalk';
import { cardsOf, withComments } from './sessionCards';

const at = (time: string) => `2026-01-01T${time}Z`;
const line = (id: string, time: string, text = '[card] DEMO-1') =>
  ({ id, at: at(time), type: 'user', text, cut: false }) as TalkItem;
const comment = (id: number, time: string, body: string, actorUserId = 'u-ada') =>
  ({ id, kind: 'comment', createdAt: at(time), body, actorUserId }) as FeedItem;
const read = (items: TalkItem[], ...comments: FeedItem[]) =>
  withComments(items, new Map([['DEMO-1', comments]]), [agent('build')]).map((item) =>
    item.type === 'tool' ? item.name : item.text,
  );

it('puts what was typed in the place of the line, without the mention it opens with', () => {
  assert.deepEqual(read([line('a', '09:00:10')], comment(1, '09:00:00', '@build\n\n- ship it')), [
    '- ship it',
  ]);
  assert.deepEqual(read([line('a', '09:00:10')], comment(1, '09:00:00', 'ship it @Build')), [
    'ship it @Build',
  ]);
});

it('gives each line the comments since the line before, oldest first', () => {
  const said = [
    comment(3, '09:30:00', '@build three'),
    comment(2, '09:20:00', '@build two'),
    comment(1, '09:00:00', '@build one'),
    comment(4, '09:50:00', '@build later'),
  ];
  assert.deepEqual(read([line('a', '09:00:10'), line('b', '09:40:00')], ...said), [
    'one',
    'two\n\nthree',
  ]);
});

it('keeps the line when no comment caused it', () => {
  const kept = ['[card] DEMO-1'];
  const items = [line('a', '09:00:10')];
  assert.deepEqual(read(items), kept);
  assert.deepEqual(read(items, comment(1, '09:00:00', 'no mention')), kept);
  assert.deepEqual(read(items, comment(1, '09:00:00', '@builder not the agent')), kept);
  assert.deepEqual(read(items, comment(1, '09:00:00', '@build by an agent', 'a-build')), kept);
  assert.deepEqual(read(items, comment(1, '07:00:00', '@build long before')), kept);
  assert.deepEqual(read(items, comment(1, '09:00:00', '@build')), kept);
});

it('leaves other lines and other cards alone', () => {
  const items = [
    line('a', '09:00:10', '[worker] demo-1 done'),
    line('b', '09:00:10', 'see [card] DEMO-1'),
    line('c', '09:00:10', '[card] DEMO-2'),
  ];
  assert.deepEqual(
    read(items, comment(1, '09:00:00', '@build ship it')),
    items.map((item) => item.type !== 'tool' && item.text),
  );
  assert.deepEqual(cardsOf([...items, line('d', '09:01:00', '[card] DEMO-2')]), ['DEMO-2']);
});
