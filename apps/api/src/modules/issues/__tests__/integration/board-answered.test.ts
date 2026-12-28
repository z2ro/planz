import { beforeEach, expect, it } from 'bun:test';
import { createAgent } from '#tests/helpers/agents';
import { api, apiKeyApi, authedApi, createProject } from '#tests/helpers/app';
import { signUpTestUser } from '#tests/helpers/auth';
import { resetDb } from '#tests/helpers/db';
import { createComment } from '../../activity';

// The board says of each issue whether a person wrote the newest comment after one of an agent, or
// after a question set in the field.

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
  return { owner, agent, userId, project, issueWith, comment, answered };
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

for (const name of ['Question', ' pergunta '])
  it(`is true when a person wrote after the text of the field "${name}"`, async () => {
    const { owner, agent, project, issueWith, comment, answered } = await setup();
    const field = (await project['custom-fields'].post({ name, fieldType: 'text' })).data!;
    const ask = async (issueId: number, value: string | null, api = agent) => {
      const set = await api.issues({ issueId }).fields({ fieldId: field.id }).put({ value });
      expect(set.error).toBeNull();
    };
    const issueId = await issueWith('person');
    const isAnswered = async () => (await answered()).person;

    // The comment that gave the agent its task is older than the question.
    await ask(issueId, 'Which plan?');
    expect(await isAnswered()).toBe(false);
    await comment(issueId, 'person');
    expect(await isAnswered()).toBe(true);
    await ask(issueId, null);
    expect(await isAnswered()).toBe(true);
    await ask(issueId, 'And the date?', owner);
    expect(await isAnswered()).toBe(false);
    await comment(issueId, 'person');
    expect(await isAnswered()).toBe(true);
  });

it('takes no other field, and no emptied question field, for a question', async () => {
  const { agent, project, issueWith, comment, answered } = await setup();
  const issueId = await issueWith('person');
  for (const [name, value] of [
    ['Status', 'Working'],
    ['Question', ' '],
    ['Pergunta', null],
  ] as const) {
    const field = (await project['custom-fields'].post({ name, fieldType: 'text' })).data!;
    const set = await agent.issues({ issueId }).fields({ fieldId: field.id }).put({ value });
    expect(set.error).toBeNull();
  }
  await comment(issueId, 'person');
  expect(await answered()).toEqual({ person: false });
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
