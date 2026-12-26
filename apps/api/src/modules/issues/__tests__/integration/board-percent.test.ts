import { beforeEach, expect, it } from 'bun:test';
import { authedApi, createProject } from '#tests/helpers/app';
import { signUpTestUser } from '#tests/helpers/auth';
import { resetDb } from '#tests/helpers/db';

// The board leaves the description out, and gives the percentage of its status line instead.

beforeEach(resetDb);

it('reads the percentage of the status line, and nothing else that looks like one', async () => {
  const owner = authedApi((await signUpTestUser()).cookie);
  await createProject(owner, { key: 'MKT', name: 'Marketing' });
  const project = owner.projects({ projectKey: 'MKT' });
  const columnId = (await project.get()).data!.columns[0].id;
  const cases: [description: string, percent: number | null][] = [
    ['Status (01/02, 10h): 40%. Half of the rest is 50%.', 40],
    ['**Status (01/02): 2 de 4 itens com prova (50%).**', 50],
    ['\n Status (01/02): 0%', 0],
    ['Status (01/02): 100% of what can be shown', 100],
    ['Status (01/02): 250% more', null],
    ['Status (01/02): not started\n\n75% later', null],
    ['The disk is 84% full', null],
    ['Intro\n\nStatus (01/02): 40%', null],
    ['', null],
  ];
  for (const [at, [description]] of cases.entries()) {
    const made = await project.issues.post({ columnId, title: `Case ${at}`, description });
    expect(made.error).toBeNull();
  }
  const { issues } = (await project.issues.board.get()).data!;
  const percent = new Map(issues.map((issue) => [issue.title, issue.statusPercent]));
  expect(cases.map((_, at) => percent.get(`Case ${at}`))).toEqual(cases.map(([, want]) => want));
  expect(issues[0]).not.toHaveProperty('description');
});
