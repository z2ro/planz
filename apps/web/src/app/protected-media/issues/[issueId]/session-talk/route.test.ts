import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { NextRequest } from 'next/server';
import { proxy } from '@/proxy';
import { GET } from './route';

const originalFetch = globalThis.fetch;
const replacedEnv = ['SESSION_TALK_DIR', 'SERVICE_URL_API'] as const;
const originalEnv = replacedEnv.map((name) => [name, process.env[name]] as const);

const SECRET = 'demo private text';
const TALK = {
  version: 1,
  updatedAt: '2026-01-01T10:00:00Z',
  sessions: [
    {
      key: 'demo-key-1',
      kind: 'main',
      branch: '',
      since: '2026-01-01T09:00:00Z',
      items: [
        { id: 'a', at: '2026-01-01T09:00:00Z', type: 'user', text: SECRET, cut: false },
        {
          id: 'b',
          at: '2026-01-01T09:01:00Z',
          type: 'tool',
          name: 'Bash',
          input: 'git status',
          output: 'clean',
          failed: false,
          cut: true,
        },
      ],
    },
  ],
};

let root: string;
let folder: string;
let asked: { url: string; init?: RequestInit }[];
let answer: () => Response | Promise<Response>;

beforeEach(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'session-talk-'));
  folder = path.join(root, 'talks');
  await mkdir(folder);
  process.env.SESSION_TALK_DIR = folder;
  process.env.SERVICE_URL_API = 'http://api:3000';
  asked = [];
  answer = () => Response.json({ id: 7, identifier: 'DEMO-1' });
  globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    asked.push({ url: String(input), init });
    return answer();
  }) as typeof fetch;
});

afterEach(async () => {
  globalThis.fetch = originalFetch;
  for (const [name, value] of originalEnv) {
    if (value === undefined) delete process.env[name];
    else process.env[name] = value;
  }
  await rm(root, { recursive: true });
});

const save = (name: string, content: unknown) =>
  writeFile(
    path.join(folder, name),
    typeof content === 'string' ? content : JSON.stringify(content),
  );

const get = (issueId = '7', headers: Record<string, string> = { cookie: 'session=value' }) =>
  GET(
    new Request(`https://plan.test/protected-media/issues/${issueId}/session-talk`, { headers }),
    {
      params: Promise.resolve({ issueId }),
    },
  );

async function assertRefused(response: Response, status: number) {
  assert.equal(response.status, status);
  assert.equal(await response.text(), '');
  assert.equal(response.headers.get('cache-control'), 'private, no-store');
  assert.deepEqual([...response.headers.keys()], ['cache-control']);
}

describe('session talk route', () => {
  it('answers the file of the issue the api names, uncached', async () => {
    await save('7.json', TALK);
    const response = await get('7', {
      cookie: 'session=value',
      authorization: 'drop-me',
      'x-api-key': 'drop-me',
    });
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('cache-control'), 'private, no-store');
    assert.deepEqual(await response.json(), TALK);
    assert.equal(asked.length, 1);
    assert.equal(asked[0].url, 'http://api:3000/issues/7');
    assert.deepEqual(asked[0].init?.headers, { cookie: 'session=value' });
    assert.equal(asked[0].init?.cache, 'no-store');
    // Followed, a redirect would let another address answer for the api.
    assert.equal(asked[0].init?.redirect, 'error');
  });

  it('is off without the folder, and asks the api nothing', async () => {
    await save('7.json', TALK);
    delete process.env.SESSION_TALK_DIR;
    await assertRefused(await get(), 404);
    process.env.SESSION_TALK_DIR = '';
    await assertRefused(await get(), 404);
    assert.deepEqual(asked, []);
  });

  it('answers 401 without a cookie, and with one the api refuses', async () => {
    await save('7.json', TALK);
    await assertRefused(await get('7', {}), 401);
    assert.deepEqual(asked, []);
    answer = () => Response.json({ id: 7 }, { status: 401 });
    await assertRefused(await get(), 401);
  });

  it('answers the same 404 for no access, no issue and no file', async () => {
    await assertRefused(await get(), 404);
    await save('7.json', TALK);
    for (const status of [403, 404]) {
      answer = () => Response.json({ id: 7 }, { status });
      await assertRefused(await get(), 404);
    }
  });

  it('takes the name of the file from the api, and not from the request', async () => {
    await save('7.json', { ...TALK, updatedAt: 'asked' });
    await save('8.json', { ...TALK, updatedAt: 'answered' });
    await save('DEMO-1.json', { ...TALK, updatedAt: 'key' });
    answer = () => Response.json({ id: 8, identifier: 'DEMO-1' });
    assert.equal(((await (await get('7')).json()) as typeof TALK).updatedAt, 'answered');
    await rm(path.join(folder, '8.json'));
    await assertRefused(await get('7'), 404);
    asked = [];
    for (const id of ['DEMO-1', '7/../8', '..%2F8', '0', '-1', '7?x=1', ''])
      await assertRefused(await get(id), 404);
    assert.deepEqual(asked, []);
  });

  it('opens nothing for an id that is not a positive whole number', async () => {
    await writeFile(path.join(root, '7.json'), JSON.stringify(TALK));
    const bad = [undefined, null, '7', '../7', '', 0, -7, 7.5, 2 ** 53, 1e21, true, [7]];
    // A file waits under each name, so only the check of the id refuses.
    for (const id of bad) if (id !== '../7') await save(`${id}.json`, TALK);
    for (const id of bad) {
      answer = () => Response.json({ id, identifier: 'DEMO-1' });
      await assertRefused(await get(), 404);
    }
  });

  it('gives the ended workers and the tokens of a front, without an entry in another format', async () => {
    const worker = {
      ...TALK.sessions[0],
      key: 'demo-key-2',
      kind: 'implement',
      until: '2026-01-01T09:30:00Z',
      card: 'DEMO-12',
      result: 'done',
      verdict: null,
    };
    const review = { ...worker, key: 'demo-key-3', kind: 'review', verdict: 'REJECTED' };
    const bad = [
      null,
      { ...worker, key: 'not a key' },
      { ...worker, kind: 'main' },
      { ...worker, items: undefined },
      { ...worker, since: 'yesterday' },
      { ...worker, until: undefined },
      { ...worker, until: '2026-02-30T09:30:00Z' },
      { ...worker, card: '' },
      { ...worker, card: 12 },
      { ...worker, result: 'finished' },
      { ...worker, verdict: 'APPROVED' },
      { ...review, verdict: 'MAYBE' },
    ];
    const tokens = { input: 1200, cache: 0, output: 34 };
    await save('7.json', { ...TALK, ended: [review, ...bad, worker], tokens });
    assert.deepEqual(await (await get()).json(), { ...TALK, ended: [review, worker], tokens });

    for (const wrong of [
      { ...tokens, input: 1.5 },
      { ...tokens, cache: -1 },
      { ...tokens, output: '34' },
      { input: 1, cache: 1 },
      [1, 2, 3],
    ]) {
      await save('7.json', { ...TALK, ended: { 0: worker }, tokens: wrong });
      assert.deepEqual(await (await get()).json(), TALK);
    }
  });

  it('gives the limits of the subscription, without a window in another format', async () => {
    const at = '2026-01-01T10:00:00Z';
    const session = { percent: 0, resetsAt: '2026-01-01T12:00:00Z' };
    const week = { percent: 100, resetsAt: '2026-01-05T12:00:00Z' };
    const read = async (limits: unknown) => {
      await save('7.json', { ...TALK, limits });
      return (await get()).json();
    };
    for (const limits of [
      { at, session, week },
      { at, session },
      { at, week },
    ])
      assert.deepEqual(await read(limits), { ...TALK, limits });

    for (const bad of [
      null,
      12,
      { ...session, percent: 12.5 },
      { ...session, percent: -1 },
      { ...session, percent: 101 },
      { ...session, percent: '12' },
      { percent: 12 },
      { ...session, resetsAt: 'tomorrow' },
      { ...session, resetsAt: '2026-02-30T12:00:00Z' },
    ]) {
      assert.deepEqual(await read({ at, session: bad, week }), { ...TALK, limits: { at, week } });
      assert.deepEqual(await read({ at, week: bad }), TALK);
    }
    for (const bad of [null, 'x', [], {}, { at }, { session, week }, { at: 'now', session }])
      assert.deepEqual(await read(bad), TALK);
  });

  it('reads whether a message was cut, and one without the field as whole', async () => {
    const [session] = TALK.sessions;
    const at = '2026-01-01T09:00:00Z';
    const items = (['user', 'agent'] as const).flatMap((type) => [
      { id: `${type}-cut`, at, type, text: 'demo', cut: true },
      { id: `${type}-whole`, at, type, text: 'demo', cut: false },
      { id: `${type}-old`, at, type, text: 'demo' },
    ]);
    await save('7.json', { ...TALK, sessions: [{ ...session, items }] });
    const read = (await (await get()).json()) as typeof TALK;
    assert.deepEqual(
      read.sessions[0].items.map((item) => [item.id, item.cut]),
      items.map((item) => [item.id, item.cut ?? false]),
    );
  });

  it('tells nothing about a file it cannot use', async () => {
    for (const content of [
      `{"version":1,"${SECRET}`,
      { ...TALK, version: 2 },
      { ...TALK, sessions: SECRET },
      [TALK],
      'null',
    ]) {
      await save('7.json', content);
      await assertRefused(await get(), 500);
    }
    await rm(path.join(folder, '7.json'));
    await mkdir(path.join(folder, '7.json'));
    await assertRefused(await get(), 500);
  });

  it('reads a file up to 32 MB, and none that is larger', async () => {
    const text = JSON.stringify(TALK);
    const padded = text + ' '.repeat(32 * 1024 * 1024 - text.length);
    await save('7.json', padded);
    assert.equal((await get()).status, 200);
    await save('7.json', `${padded} `);
    await assertRefused(await get(), 500);
  });

  it('leaves out what has another format', async () => {
    const [session] = TALK.sessions;
    await save('7.json', {
      ...TALK,
      folder: SECRET,
      sessions: [
        {
          ...session,
          items: [...session.items, { id: 'c' }, null, { ...session.items[0], text: 1 }],
        },
        { ...session, kind: 'other' },
        ...[undefined, 1, '', 'demo key', 'demo/key', 'démo', ' demo', 'k'.repeat(65)].map(
          (key) => ({
            ...session,
            key,
          }),
        ),
        { ...session, items: null },
        null,
      ],
    });
    assert.deepEqual(await (await get()).json(), TALK);
  });

  it('answers 502 when the api is down or answers something else', async () => {
    await save('7.json', TALK);
    answer = () => {
      throw new Error(`connect ${SECRET}`);
    };
    await assertRefused(await get(), 502);
    answer = () => Response.json({ id: 7 }, { status: 500 });
    await assertRefused(await get(), 502);
    answer = () => new Response('<html>');
    await assertRefused(await get(), 502);
  });

  it('is reached without a session, unlike the rest of the protected media', async () => {
    const reach = async (address: string) =>
      (await proxy(new NextRequest(`https://plan.test${address}`))).headers.get('location');
    assert.equal(await reach('/protected-media/issues/7/session-talk'), null);
    assert.match((await reach('/protected-media/documents/7/session-talk')) ?? '', /\/login/);
    assert.match((await reach('/protected-media/issues/7/session-talk/x')) ?? '', /\/login/);
  });
});
