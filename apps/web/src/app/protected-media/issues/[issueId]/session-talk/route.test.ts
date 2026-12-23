import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, truncate, writeFile } from 'node:fs/promises';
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
    await save('DEMO-1.json', TALK);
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
  });

  it('is off without the folder, and asks the api nothing', async () => {
    await save('DEMO-1.json', TALK);
    delete process.env.SESSION_TALK_DIR;
    await assertRefused(await get(), 404);
    process.env.SESSION_TALK_DIR = '';
    await assertRefused(await get(), 404);
    assert.deepEqual(asked, []);
  });

  it('answers 401 without a cookie, and with one the api refuses', async () => {
    await save('DEMO-1.json', TALK);
    await assertRefused(await get('7', {}), 401);
    assert.deepEqual(asked, []);
    answer = () => Response.json({ identifier: 'DEMO-1' }, { status: 401 });
    await assertRefused(await get(), 401);
  });

  it('answers the same 404 for no access, no issue and no file', async () => {
    await assertRefused(await get(), 404);
    await save('DEMO-1.json', TALK);
    for (const status of [403, 404]) {
      answer = () => Response.json({ identifier: 'DEMO-1' }, { status });
      await assertRefused(await get(), 404);
    }
  });

  it('takes the name of the file from the api, and not from the request', async () => {
    await save('DEMO-1.json', TALK);
    await save('DEMO-2.json', { ...TALK, updatedAt: 'moved' });
    await save('7.json', { ...TALK, updatedAt: 'asked' });
    answer = () => Response.json({ identifier: 'DEMO-2' });
    assert.equal(((await (await get()).json()) as typeof TALK).updatedAt, 'moved');
    asked = [];
    for (const id of ['DEMO-1', '7/../8', '..%2F8', '0', '-1', '7?x=1', ''])
      await assertRefused(await get(id), 404);
    assert.deepEqual(asked, []);
  });

  it('opens nothing for an identifier of another form', async () => {
    await writeFile(path.join(root, 'DEMO-1.json'), JSON.stringify(TALK));
    await mkdir(path.join(folder, 'sub'));
    await writeFile(path.join(folder, 'sub', 'DEMO-1.json'), JSON.stringify(TALK));
    for (const name of ['demo-1', 'DEMO', 'DEMO-01', 'DEMO-1.json', 'DEMO-1 '])
      await save(`${name}.json`, TALK);
    for (const identifier of [
      '../DEMO-1',
      'sub/DEMO-1',
      `${root}/DEMO-1`,
      '..\\DEMO-1',
      'demo-1',
      'DEMO',
      'DEMO-01',
      'DEMO-1.json',
      'DEMO-1 ',
      'DEMO-1\n',
      'DEMO-1\0',
      '',
      1,
      null,
      ['DEMO-1'],
      undefined,
    ]) {
      answer = () => Response.json({ identifier });
      await assertRefused(await get(), 404);
    }
  });

  it('tells nothing about a file it cannot use', async () => {
    for (const content of [
      `{"version":1,"${SECRET}`,
      { ...TALK, version: 2 },
      { ...TALK, sessions: SECRET },
      [TALK],
      'null',
    ]) {
      await save('DEMO-1.json', content);
      await assertRefused(await get(), 500);
    }
    // A sparse file: valid at the start, and past the limit.
    await save('DEMO-1.json', TALK);
    await truncate(path.join(folder, 'DEMO-1.json'), 32 * 1024 * 1024 + 1);
    await assertRefused(await get(), 500);
    await rm(path.join(folder, 'DEMO-1.json'));
    await mkdir(path.join(folder, 'DEMO-1.json'));
    await assertRefused(await get(), 500);
  });

  it('reads a file at the limit', async () => {
    const text = JSON.stringify(TALK);
    await save('DEMO-1.json', text + ' '.repeat(32 * 1024 * 1024 - text.length));
    assert.equal((await get()).status, 200);
  });

  it('leaves out what has another format', async () => {
    const [session] = TALK.sessions;
    await save('DEMO-1.json', {
      ...TALK,
      folder: SECRET,
      sessions: [
        {
          ...session,
          items: [...session.items, { id: 'c' }, null, { ...session.items[0], text: 1 }],
        },
        { ...session, kind: 'other' },
        { ...session, items: null },
        null,
      ],
    });
    assert.deepEqual(await (await get()).json(), TALK);
  });

  it('answers 502 when the api is down or answers something else', async () => {
    await save('DEMO-1.json', TALK);
    answer = () => {
      throw new Error(`connect ${SECRET}`);
    };
    await assertRefused(await get(), 502);
    answer = () => Response.json({ identifier: 'DEMO-1' }, { status: 500 });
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
