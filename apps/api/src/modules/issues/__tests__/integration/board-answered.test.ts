import { beforeEach, expect, it } from 'bun:test';
import { createAgent } from '#tests/helpers/agents';
import { api, apiKeyApi, authedApi, createProject } from '#tests/helpers/app';
import { signUpTestUser } from '#tests/helpers/auth';
import { resetDb } from '#tests/helpers/db';
import { createComment } from '../../activity';

// The board says of each issue whether a person wrote the newest comment after one of an agent.

beforeEach(resetDb);

async function setup() {
  const { cookie, userId } = await signUpTestUser();
  const owner = authedApi(cookie);
  await createProject(owner, { key: 'MKT', name: 'Marketing' });
  const project = owner.projects({ projectKey: 'MKT' });
  const columnId = (await project.get()).data!.columns[0].id;
  const made = await createAgent(owner, 'MKT', { name: 'Bot', username: 'bot', kind: 'external' });
  const agent = apiKeyApi(made.data!.apiKey!);
  const authors = { person: owner, agent };

  // An issue titled after the authors of its comments, oldest first.
  const issueWith = async (...comments: (keyof typeof authors)[]) => {
    const title = comments.join(', ') || 'none';
    const { id } = (await project.issues.post({ columnId, title })).data!;
    for (const author of comments) await comment(id, author);
    return id;
  };
  const comment = async (issueId: number, author: keyof typeof authors) => {
    const sent = await authors[author].issues({ issueId }).comments.post({ body: 'Text' });
    expect(sent.error).toBeNull();
  };
  const answered = async () => {
    const { issues } = (await project.issues.board.get()).data!;
    return Object.fromEntries(issues.map((issue) => [issue.title, issue.answered]));
  };
  return { owner, userId, project, issueWith, comment, answered };
}

it('is true only when a person wrote last, after an agent', async () => {
  const { issueWith, comment, answered } = await setup();
  await issueWith();
  await issueWith('person');
  await issueWith('agent');
  await issueWith('person', 'agent');
  await issueWith('agent', 'person', 'person');
  const asked = await issueWith('agent', 'person');
  const others = {
    none: false,
    person: false,
    agent: false,
    'person, agent': false,
    'agent, person, person': true,
  };
  expect(await answered()).toEqual({ ...others, 'agent, person': true });

  await comment(asked, 'agent');
  expect(await answered()).toEqual({ ...others, 'agent, person': false });
});

it('skips comments a sync brought in, with and without an account', async () => {
  const { userId, issueWith, answered } = await setup();
  const waiting = await issueWith('agent');
  const replied = await issueWith('agent', 'person');
  for (const issueId of [waiting, replied]) {
    await createComment({ issueId, body: 'Synced', actorUserId: userId, authorSource: 'github' });
    await createComment({ issueId, body: 'Synced', authorName: 'octo', authorSource: 'github' });
  }
  expect(await answered()).toEqual({ agent: false, 'agent, person': true });
});

it('stays off a public board', async () => {
  const { owner, project, issueWith } = await setup();
  await issueWith('agent', 'person');
  const view = (await project.views.post({ name: 'Board', filters: {} })).data!;
  const { token } = (await owner.views({ viewId: view.id }).share.post()).data!;
  const shared = (await api.share.view({ token }).get()).data!;
  expect(shared.issues).toHaveLength(1);
  expect(shared.issues[0]).not.toHaveProperty('answered');
});
