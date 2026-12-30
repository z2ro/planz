import { describe, it, expect, beforeEach, afterEach } from 'bun:test';
import { randomUUID } from 'node:crypto';
import { db, notificationDelivery, userTelegramAccount } from '@repo/db';
import { asc, eq } from 'drizzle-orm';
import { createAgent } from '#tests/helpers/agents';
import { apiKeyApi, authedApi, type Api, createProject, ownWorkspaceId } from '#tests/helpers/app';
import { signUpTestUser } from '#tests/helpers/auth';
import { createRole } from '#tests/helpers/roles';
import { resetDb } from '#tests/helpers/db';
import { notifyIssueChange } from '../../service';

// Notifications are fanned out when an issue changes and read back through the
// session user's inbox. The actor is never notified about their own action, and
// only project members receive notifications. New members join through invites, so
// a second member is added by creating and accepting an invite.

interface Member {
  api: Api;
  userId: string;
  username: string;
  email: string;
}

async function setup() {
  const u = await signUpTestUser();
  const api = authedApi(u.cookie);
  await createProject(api, { key: 'MKT', name: 'Marketing' });
  const view = await api.projects({ projectKey: 'MKT' }).get();
  const columns = view.data!.columns;
  const done = columns.find((c) => c.stateType === 'completed') ?? columns[columns.length - 1];
  return {
    owner: { api, userId: u.userId, username: u.username, email: u.email },
    project: view.data!.project,
    columnId: columns[0].id,
    doneColumnId: done.id,
  };
}

async function addMember(owner: Member): Promise<Member> {
  const u = await signUpTestUser();
  const invite = await owner.api
    .projects({ projectKey: 'MKT' })
    .invites.post({ email: u.email, role: 'member' });
  const api = authedApi(u.cookie);
  await api.invites({ token: invite.data!.token }).accept.post();
  return { api, userId: u.userId, username: u.username, email: u.email };
}

function createIssue(client: Api, columnId: number, patch: Record<string, unknown> = {}) {
  return client.projects({ projectKey: 'MKT' }).issues.post({ columnId, title: 'Task', ...patch });
}

describe('notifications', () => {
  it('bulk read and delete keep notifications outside the active type filter', async () => {
    const { owner, columnId, doneColumnId } = await setup();
    const member = await addMember(owner);
    const issue = (await createIssue(owner.api, columnId, { assigneeUserId: member.userId })).data!;
    const client = owner.api.issues({ issueId: issue.id });
    await client.comments.post({ body: 'Please review' } as never);
    await client.patch({ description: `@${member.username} review this` });
    await client.patch({ columnId: doneColumnId });

    const before = (await member.api.notifications.get({ query: {} })).data!.items;
    expect(before.map((item) => item.type).sort()).toEqual([
      'assigned',
      'mentioned',
      'state_changed',
    ]);
    const read = await member.api.notifications['read-all'].post({
      types: ['state_changed'],
      includeSnoozed: false,
    });
    expect(read.status).toBe(200);
    expect(read.data!.count).toBe(1);
    const afterRead = (await member.api.notifications.get({ query: {} })).data!.items;
    expect(afterRead.filter((item) => item.readAt != null).map((item) => item.type)).toEqual([
      'state_changed',
    ]);
    expect((await member.api.notifications['read-all'].post()).data!.count).toBe(2);
    const deleted = await member.api.notifications.delete(undefined, {
      query: { scope: 'read-completed', types: 'state_changed', includeSnoozed: 'false' },
    });
    expect(deleted.data!.count).toBe(1);
    const remaining = (await member.api.notifications.get({ query: {} })).data!.items;
    expect(remaining.map((item) => item.type).sort()).toEqual(['assigned', 'mentioned']);
    expect(remaining.every((item) => item.readAt != null)).toBe(true);
  });

  it('completed deletes unread and read notifications, and leaves active issues alone', async () => {
    const { owner, columnId, doneColumnId } = await setup();
    const member = await addMember(owner);
    const active = (await createIssue(owner.api, columnId, { assigneeUserId: member.userId }))
      .data!;
    const completed = (
      await createIssue(owner.api, doneColumnId, { assigneeUserId: member.userId })
    ).data!;
    await owner.api
      .issues({ issueId: completed.id })
      .comments.post({ body: `@${member.username} Done` } as never);

    const before = (await member.api.notifications.get({ query: {} })).data!.items;
    expect(before).toHaveLength(3);
    expect(
      before
        .filter((item) => item.issueId === completed.id)
        .map((item) => item.type)
        .sort(),
    ).toEqual(['assigned', 'mentioned']);
    expect(before.find((item) => item.issueId === active.id)!.type).toBe('assigned');
    expect(before.every((item) => item.readAt == null)).toBe(true);
    await member.api.notifications['read-all'].post({ types: ['mentioned'] });

    const assigned = await member.api.notifications.delete(undefined, {
      query: {
        scope: 'completed',
        types: 'assigned',
        includeRead: 'false',
        includeSnoozed: 'false',
      },
    });
    expect(assigned.data!.count).toBe(1);
    const afterAssigned = (await member.api.notifications.get({ query: {} })).data!.items;
    expect(afterAssigned.map((item) => item.issueId!).sort((a, b) => a - b)).toEqual(
      [active.id, completed.id].sort((a, b) => a - b),
    );
    expect(afterAssigned.find((item) => item.issueId === completed.id)!.readAt).not.toBeNull();
    expect(afterAssigned.find((item) => item.issueId === active.id)!.readAt).toBeNull();

    const all = await member.api.notifications.delete(undefined, {
      query: { scope: 'completed', includeRead: 'false', includeSnoozed: 'false' },
    });
    expect(all.data!.count).toBe(1);
    const remaining = (await member.api.notifications.get({ query: {} })).data!.items;
    expect(remaining).toHaveLength(1);
    expect(remaining[0].issueId).toBe(active.id);
    expect(remaining[0].readAt).toBeNull();
  });

  it('bulk actions respect actor and snooze filters', async () => {
    const { owner, columnId } = await setup();
    const member = await addMember(owner);
    const other = await addMember(owner);
    const issue = (await createIssue(owner.api, columnId, { assigneeUserId: member.userId })).data!;
    await other.api
      .issues({ issueId: issue.id })
      .comments.post({ body: `@${member.username} Other actor` } as never);
    await owner.api
      .issues({ issueId: issue.id })
      .comments.post({ body: `@${member.username} Owner actor` } as never);
    const items = (await member.api.notifications.get({ query: {} })).data!.items;
    const snoozed = items.find((item) => item.type === 'assigned')!;
    await member.api.notifications({ id: snoozed.id }).snooze.post({
      until: new Date(Date.now() + 86_400_000).toISOString(),
    });
    const read = await member.api.notifications['read-all'].post({
      from: owner.userId,
      includeSnoozed: false,
    });
    expect(read.data!.count).toBe(1);
    const deleted = await member.api.notifications.delete(undefined, {
      query: { scope: 'all', from: owner.userId, includeSnoozed: 'false' },
    });
    expect(deleted.data!.count).toBe(1);
    const remaining = (await member.api.notifications.get({ query: { includeSnoozed: 'true' } }))
      .data!.items;
    expect(remaining).toHaveLength(2);
    expect(remaining.every((item) => item.readAt == null)).toBe(true);
    expect(remaining.some((item) => item.id === snoozed.id)).toBe(true);
  });

  it('rejects an unknown bulk delete type without deleting notifications', async () => {
    const { owner, columnId } = await setup();
    const member = await addMember(owner);
    await createIssue(owner.api, columnId, { assigneeUserId: member.userId });
    const deleted = await member.api.notifications.delete(undefined, {
      query: { scope: 'all', types: 'unknown' },
    });
    expect(deleted.status).toBe(400);
    expect((await member.api.notifications.get({ query: {} })).data!.items).toHaveLength(1);
  });

  beforeEach(async () => {
    await resetDb();
  });

  it('notifies a member mentioned in the description', async () => {
    const { owner, columnId } = await setup();
    const member = await addMember(owner);
    const issue = (await createIssue(owner.api, columnId)).data!;

    await owner.api.issues({ issueId: issue.id }).patch({
      description: `@${member.username} please size this`,
    });

    const inbox = await member.api.notifications.get({ query: { types: 'mentioned' } });
    expect(inbox.data!.items).toHaveLength(1);
    expect(inbox.data!.items[0]).toMatchObject({
      type: 'mentioned',
      actorUserId: owner.userId,
      issueCommentId: null,
    });
  });

  it('notifies a member mentioned in a markdown custom field', async () => {
    const { owner, columnId } = await setup();
    const member = await addMember(owner);
    const field = (
      await owner.api
        .projects({ projectKey: 'MKT' })
        ['custom-fields'].post({ name: 'Notes', fieldType: 'markdown' })
    ).data!;
    const issue = (await createIssue(owner.api, columnId)).data!;

    await owner.api
      .issues({ issueId: issue.id })
      .fields({ fieldId: field.id })
      .put({ value: `@${member.username} take the copy` });

    const inbox = await member.api.notifications.get({ query: { types: 'mentioned' } });
    expect(inbox.data!.items).toHaveLength(1);
  });

  it('does not notify again for a mention the description already carried', async () => {
    const { owner, columnId } = await setup();
    const member = await addMember(owner);
    const issue = (await createIssue(owner.api, columnId)).data!;
    const client = owner.api.issues({ issueId: issue.id });
    await client.patch({ description: `@${member.username} please size this` });

    await client.patch({ description: `@${member.username} please size this today` });

    const inbox = await member.api.notifications.get({ query: { types: 'mentioned' } });
    expect(inbox.data!.items).toHaveLength(1);
  });

  it('keeps inbox links, read flags and project counts with a moved issue tree', async () => {
    const { owner, columnId, project } = await setup();
    const member = await addMember(owner);
    const ops = (await createProject(owner.api, { key: 'OPS', name: 'Operations' })).data!;
    const target = owner.api.projects({ projectKey: 'OPS' });
    await target.members.post({ userId: member.userId, role: 'member' });
    await target.issues.post({
      title: 'Existing',
      columnId: (await target.get()).data!.columns[0].id,
    });
    const assigned = { assigneeUserId: member.userId };
    const parent = (await createIssue(owner.api, columnId, assigned)).data!;
    const child = (await createIssue(owner.api, columnId, { ...assigned, parentId: parent.id }))
      .data!;
    const inbox = member.api.notifications;
    const before = (await inbox.get({ query: {} })).data!.items;
    const first = before.find((item) => item.issueId === parent.id)!;
    expect((await inbox({ id: first.id }).read.post({ read: true })).status).toBe(204);

    const moved = await owner.api.issues({ issueId: parent.id }).move.post({ projectId: ops.id });
    expect(moved.status).toBe(200);
    expect(moved.data!.sequenceNumber).not.toBe(parent.sequenceNumber);
    const subtask = (await owner.api.issues({ issueId: child.id }).get()).data!;
    // A notification prepared before the move can reach the insert afterwards.
    await notifyIssueChange({
      projectId: project.id,
      issueId: parent.id,
      actorUserId: owner.userId,
      assignedUserId: member.userId,
    });
    const items = (await inbox.get({ query: {} })).data!.items;
    expect(items.map((item) => item.issueId).sort()).toEqual([parent.id, child.id].sort());
    for (const item of items) {
      const issue = item.issueId === parent.id ? moved.data! : subtask;
      expect(item).toMatchObject({
        id: before.find((row) => row.issueId === issue.id)!.id,
        projectId: ops.id,
        projectKey: 'OPS',
        issueSeq: issue.sequenceNumber,
      });
      expect(item.readAt !== null).toBe(issue.id === parent.id);
    }
    const count = async (id: number) =>
      (await inbox.unread.get({ query: { projectId: String(id) } })).data!.unread;
    expect(await count(project.id)).toBe(0);
    expect(await count(ops.id)).toBe(1);
  });

  it('hides moved issue notifications for recipients who cannot read the destination', async () => {
    const { owner, columnId } = await setup();
    const left = await addMember(owner);
    const restricted = await addMember(owner);
    const ops = (await createProject(owner.api, { key: 'OPS', name: 'Operations' })).data!;
    const role = await createRole(owner.api, 'OPS', { name: 'No issues', permissions: {} });
    const joined = await owner.api.projects({ projectKey: 'OPS' }).members.post({
      userId: restricted.userId,
      role: 'member',
      roleId: role.data!.id,
    });
    expect(joined.status).toBe(204);
    const task = (await createIssue(owner.api, columnId, { assigneeUserId: left.userId })).data!;
    const client = owner.api.issues({ issueId: task.id });
    await client.patch({ description: `@${restricted.username} review` });
    for (const recipient of [left, restricted]) {
      expect((await recipient.api.notifications.unread.get({ query: {} })).data!.unread).toBe(1);
    }

    expect((await client.move.post({ projectId: ops.id })).status).toBe(200);
    for (const recipient of [left, restricted]) {
      expect((await recipient.api.notifications.get({ query: {} })).data!.items).toHaveLength(0);
      expect((await recipient.api.notifications.unread.get({ query: {} })).data!.unread).toBe(0);
    }

    await owner.api
      .projects({ projectKey: 'OPS' })
      .members.post({ userId: left.userId, role: 'member' });
    const restored = (await left.api.notifications.get({ query: {} })).data!.items;
    expect(restored).toHaveLength(1);
    expect(restored[0]).toMatchObject({ issueId: task.id, projectId: ops.id, readAt: null });
  });

  for (const rank of ['team manager', 'workspace admin']) {
    it(`keeps moved issue notifications readable through a ${rank} grant`, async () => {
      const { owner, columnId, project } = await setup();
      const member = await addMember(owner);
      const ops = (await createProject(owner.api, { key: 'OPS', name: 'Operations' })).data!;
      const role = await createRole(owner.api, 'OPS', { name: 'No issues', permissions: {} });
      const joined = await owner.api.projects({ projectKey: 'OPS' }).members.post({
        userId: member.userId,
        role: 'member',
        roleId: role.data!.id,
      });
      expect(joined.status).toBe(204);
      if (rank === 'team manager') {
        const team = owner.api.teams({ teamId: project.teamId });
        expect(
          (await team.members({ userId: member.userId }).patch({ role: 'manager' })).status,
        ).toBe(204);
      } else {
        const workspace = owner.api.workspaces({ workspaceId: await ownWorkspaceId(owner.api) });
        expect((await workspace.managers.post({ userId: member.userId })).status).toBe(201);
      }

      const task = (await createIssue(owner.api, columnId, { assigneeUserId: member.userId }))
        .data!;
      const move = await owner.api.issues({ issueId: task.id }).move.post({ projectId: ops.id });
      expect(move.status).toBe(200);
      expect((await member.api.issues({ issueId: task.id }).get()).status).toBe(200);
      const inbox = member.api.notifications;
      expect((await inbox.get({ query: {} })).data!.items).toMatchObject([
        { issueId: task.id, projectId: ops.id },
      ]);
      expect((await inbox.unread.get({ query: {} })).data!.unread).toBe(1);
    });
  }

  it('notifies the new assignee, not the actor', async () => {
    const { owner, columnId } = await setup();
    const member = await addMember(owner);

    await createIssue(owner.api, columnId, {
      title: 'Ship it',
      assigneeUserId: member.userId,
    });

    const inbox = await member.api.notifications.get({ query: {} });
    expect(inbox.status).toBe(200);
    expect(inbox.data!.items).toHaveLength(1);
    expect(inbox.data!.items[0]).toMatchObject({
      type: 'assigned',
      actorUserId: owner.userId,
      issueTitle: 'Ship it',
      projectKey: 'MKT',
      readAt: null,
    });

    // The actor is not notified about their own action.
    const ownerInbox = await owner.api.notifications.get({ query: {} });
    expect(ownerInbox.data!.items).toHaveLength(0);
  });

  it('notifies the member put into a member custom field', async () => {
    const { owner, columnId } = await setup();
    const member = await addMember(owner);
    const field = (
      await owner.api
        .projects({ projectKey: 'MKT' })
        ['custom-fields'].post({ name: 'Reviewer', fieldType: 'member', memberScope: 'humans' })
    ).data!;
    const issue = (await createIssue(owner.api, columnId, { title: 'Ship it' })).data!;

    await owner.api
      .issues({ issueId: issue.id })
      .fields({ fieldId: field.id })
      .put({ value: member.userId });

    const inbox = await member.api.notifications.get({ query: {} });
    expect(inbox.data!.items).toHaveLength(1);
    expect(inbox.data!.items[0]).toMatchObject({
      type: 'assigned',
      actorUserId: owner.userId,
      issueTitle: 'Ship it',
    });
  });

  it('tells watchers about a comment in Discussions, not in the Inbox', async () => {
    const { owner, columnId } = await setup();
    const member = await addMember(owner);

    // Owner creates the issue assigned to member, which subscribes both: the owner
    // as its author, the member through the assignment.
    const issue = await createIssue(owner.api, columnId, { assigneeUserId: member.userId });
    const issueId = issue.data!.id;

    // Member comments -> owner (a watcher) gets a 'commented' notification.
    await owner.api.issues({ issueId }).comments.post({ body: 'looking into it' } as never);
    await member.api.issues({ issueId }).comments.post({ body: 'done' });

    const ownerInbox = await owner.api.notifications.get({ query: {} });
    expect(ownerInbox.data!.items).toHaveLength(0);
    expect((await owner.api.notifications.unread.get({ query: {} })).data!.unread).toBe(0);
    const workspaceId = await ownWorkspaceId(owner.api);
    expect(
      (await owner.api.workspaces({ workspaceId }).discussions.unread.get()).data!.unread,
    ).toBe(1);
  });

  it('keeps the notification of a deleted comment, pointing at the issue only', async () => {
    const { owner, columnId } = await setup();
    const member = await addMember(owner);
    const issue = (await createIssue(owner.api, columnId)).data!;
    const comment = (
      await owner.api
        .issues({ issueId: issue.id })
        .comments.post({ body: `@${member.username} look` })
    ).data!;

    await owner.api.comments({ commentId: comment.id }).delete();

    const inbox = await member.api.notifications.get({ query: {} });
    expect(inbox.data!.items).toHaveLength(1);
    expect(inbox.data!.items[0]).toMatchObject({
      type: 'mentioned',
      issueId: issue.id,
      issueCommentId: null,
    });
  });

  it('links the email about a comment to the comment, and about a description to the issue', async () => {
    const { owner, project, columnId } = await setup();
    const member = await addMember(owner);
    await owner.api.teams({ teamId: project.teamId })['notification-settings'].put({
      smtp: {
        enabled: true,
        host: 'smtp.example.com',
        port: 587,
        encryption: 'none',
        username: 'mailer@example.com',
        password: 'secret',
        timeout: null,
      },
    });
    const events = { assigned: true, mentioned: true, commented: true, state_changed: true };
    await member.api.projects({ projectKey: 'MKT' })['notification-preferences'].put({
      emailEvents: events,
      telegramEvents: events,
    });
    const issue = (await createIssue(owner.api, columnId)).data!;
    const client = owner.api.issues({ issueId: issue.id });
    const comment = (await client.comments.post({ body: `@${member.username} have a look` })).data!;
    await client.patch({ description: `@${member.username} size this` });

    // No route reads the outbox, and its rows are what the worker sends.
    const queued = await db
      .select({ payload: notificationDelivery.payload })
      .from(notificationDelivery)
      .orderBy(asc(notificationDelivery.id));
    const issueLink = `${process.env.APP_URL}/${project.workspaceSlug}/${project.teamRef}/issue/${issue.identifier}`;
    expect(queued.map((row) => row.payload.url)).toEqual([
      `${issueLink}#comment-${comment.id}`,
      issueLink,
    ]);
  });

  it('sends each recipient the email in their language, with what god changed', async () => {
    const { owner, project, columnId, doneColumnId } = await setup();
    const member = await addMember(owner);
    await owner.api.teams({ teamId: project.teamId })['notification-settings'].put({
      smtp: {
        enabled: true,
        host: 'smtp.example.com',
        port: 587,
        encryption: 'none',
        username: 'mailer@example.com',
        password: 'secret',
        timeout: null,
      },
    });
    const events = { assigned: true, mentioned: true, commented: true, state_changed: true };
    await member.api.projects({ projectKey: 'MKT' })['notification-preferences'].put({
      emailEvents: events,
      telegramEvents: events,
    });
    await member.api.account.preferences.patch({ locale: 'ru' });
    await owner.api.god['email-templates'].put({
      edits: {
        stateChanged: {
          ru: {
            subject: 'Статус {ref}: {to}',
            body: '**{title}** {from} → {to}',
            button: 'Открыть',
          },
        },
      },
      layout: null,
    });
    const issue = (
      await createIssue(owner.api, columnId, {
        title: '<b>Loud</b> title',
        assigneeUserId: member.userId,
      })
    ).data!;
    await db.delete(notificationDelivery);

    await owner.api.issues({ issueId: issue.id }).patch({ columnId: doneColumnId });

    const [queued] = await db
      .select({ payload: notificationDelivery.payload })
      .from(notificationDelivery);
    expect(queued!.payload.subject).toStartWith(`Статус ${issue.identifier}:`);
    expect(queued!.payload.text).toContain('<b>Loud</b> title');
    expect(queued!.payload.html).toContain('&lt;b&gt;Loud&lt;/b&gt; title');
    expect(queued!.payload.html).toContain('class="button"');
  });

  it('a status change notification names the states it moved between', async () => {
    const { owner, columnId, doneColumnId } = await setup();
    const member = await addMember(owner);
    const issue = await createIssue(owner.api, columnId, { assigneeUserId: member.userId });

    await owner.api.issues({ issueId: issue.data!.id }).patch({ columnId: doneColumnId });

    const view = await owner.api.projects({ projectKey: 'MKT' }).get();
    const names = new Map(view.data!.columns.map((c) => [c.id, c.name]));
    const inbox = await member.api.notifications.get({ query: { types: 'state_changed' } });
    expect(inbox.data!.items).toHaveLength(1);
    expect(inbox.data!.items[0]).toMatchObject({
      type: 'state_changed',
      fromState: names.get(columnId),
      toState: names.get(doneColumnId),
    });
  });

  it('unread count tracks reads', async () => {
    const { owner, columnId } = await setup();
    const member = await addMember(owner);
    await createIssue(owner.api, columnId, { assigneeUserId: member.userId });

    const first = await member.api.notifications.unread.get({ query: {} });
    expect(first.data!.unread).toBe(1);

    const inbox = await member.api.notifications.get({ query: {} });
    const id = inbox.data!.items[0].id;
    const read = await member.api.notifications({ id }).read.post({ read: true } as never);
    expect(read.status).toBe(204);

    expect((await member.api.notifications.unread.get({ query: {} })).data!.unread).toBe(0);

    // includeRead=false hides the now-read notification.
    const unreadOnly = await member.api.notifications.get({ query: { includeRead: 'false' } });
    expect(unreadOnly.data!.items).toHaveLength(0);
  });

  it('lists only the notifications of the given projects', async () => {
    const { owner, project, columnId } = await setup();
    const member = await addMember(owner);
    await createIssue(owner.api, columnId, { assigneeUserId: member.userId });
    await createProject(owner.api, { key: 'OPS', name: 'Operations' });
    const ops = (await owner.api.projects({ projectKey: 'OPS' }).get()).data!;
    await owner.api
      .projects({ projectKey: 'OPS' })
      .members.post({ userId: member.userId, role: 'member' });
    await owner.api.projects({ projectKey: 'OPS' }).issues.post({
      columnId: ops.columns[0].id,
      title: 'Ops task',
      assigneeUserId: member.userId,
    });

    const keys = async (projectIds: string) =>
      (await member.api.notifications.get({ query: { projectIds } })).data!.items.map(
        (n) => n.projectKey,
      );
    expect(await keys(`${project.id}`)).toEqual(['MKT']);
    expect(await keys(`${ops.project.id}`)).toEqual(['OPS']);
    expect((await keys(`${project.id},${ops.project.id}`)).sort()).toEqual(['MKT', 'OPS']);

    const onlyMkt = { projectIds: `${project.id}` };
    expect((await member.api.notifications.unread.get({ query: onlyMkt })).data!.unread).toBe(1);
    const read = await member.api.notifications['read-all'].post({ projectIds: [ops.project.id] });
    expect(read.data!.count).toBe(1);
    expect((await member.api.notifications.unread.get({ query: {} })).data!.unread).toBe(1);
    const deleted = await member.api.notifications.delete(undefined, {
      query: { scope: 'all', ...onlyMkt },
    });
    expect(deleted.data!.count).toBe(1);
    expect(await keys(`${project.id},${ops.project.id}`)).toEqual(['OPS']);
  });

  it('leaves out the notifications of an archived project', async () => {
    const { owner, project, columnId } = await setup();
    const member = await addMember(owner);
    await createIssue(owner.api, columnId, { assigneeUserId: member.userId });
    expect((await member.api.notifications.unread.get({ query: {} })).data!.unread).toBe(1);

    const archived = await owner.api
      .teams({ teamId: project.teamId })
      .projects({ projectId: project.id })
      .archive.post();
    expect(archived.status).toBe(200);

    expect((await member.api.notifications.get({ query: {} })).data!.items).toEqual([]);
    expect((await member.api.notifications.unread.get({ query: {} })).data!.unread).toBe(0);
  });

  it('rejects a malformed project id list', async () => {
    const { owner } = await setup();
    const list = (projectIds: string) => owner.api.notifications.get({ query: { projectIds } });
    expect((await list('123456789')).status).toBe(200);
    expect((await list('')).data!.items).toEqual([]);
    for (const projectIds of ['0', '1,,2', 'a', '1234567890', ',']) {
      expect((await list(projectIds)).status).toBe(400);
      expect((await owner.api.notifications.unread.get({ query: { projectIds } })).status).toBe(
        400,
      );
    }
    for (const projectIds of [[], [0], [1.5]]) {
      expect((await owner.api.notifications['read-all'].post({ projectIds })).status).toBe(400);
    }
  });

  it('drops the notifications of a project the user was removed from', async () => {
    const { owner, columnId } = await setup();
    const member = await addMember(owner);
    await createIssue(owner.api, columnId, { assigneeUserId: member.userId });
    expect((await member.api.notifications.get({ query: {} })).data!.items).toHaveLength(1);

    await owner.api.projects({ projectKey: 'MKT' }).members({ userId: member.userId }).delete();

    expect((await member.api.notifications.get({ query: {} })).data!.items).toHaveLength(0);
    expect((await member.api.notifications.unread.get({ query: {} })).data!.unread).toBe(0);
  });

  it("a member cannot read or mutate another user's notification", async () => {
    const { owner, columnId } = await setup();
    const member = await addMember(owner);
    await createIssue(owner.api, columnId, { assigneeUserId: member.userId });
    const inbox = await member.api.notifications.get({ query: {} });
    const id = inbox.data!.items[0].id;

    // The owner does not own this notification: mutating it is a 404.
    const res = await owner.api.notifications({ id }).read.post({ read: true } as never);
    expect(res.status).toBe(404);
  });
});

// Push is the instance's, not the team's: it is on while the WEB_PUSH_* variables are
// set, and each member chooses its events per project like email and Telegram.
describe('push notifications', () => {
  const ENV = ['WEB_PUSH_VAPID_PUBLIC_KEY', 'WEB_PUSH_VAPID_PRIVATE_KEY', 'WEB_PUSH_SUBJECT'];
  const none = {
    assigned: false,
    mentioned: false,
    commented: false,
    state_changed: false,
    reacted: false,
  };
  let saved: (string | undefined)[];

  beforeEach(async () => {
    saved = ENV.map((name) => process.env[name]);
    await resetDb();
    process.env.WEB_PUSH_VAPID_PUBLIC_KEY =
      'BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8';
    process.env.WEB_PUSH_VAPID_PRIVATE_KEY = 'yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw';
    process.env.WEB_PUSH_SUBJECT = 'mailto:ops@example.com';
  });

  afterEach(() => {
    ENV.forEach((name, i) => {
      if (saved[i] === undefined) delete process.env[name];
      else process.env[name] = saved[i];
    });
  });

  async function subscribeBrowser(member: Member): Promise<number> {
    const pair = (await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, [
      'deriveBits',
    ])) as CryptoKeyPair;
    const res = await member.api.push.subscriptions.post({
      endpoint: `https://example.com/push/${randomUUID()}`,
      keys: {
        p256dh: Buffer.from(await crypto.subtle.exportKey('raw', pair.publicKey)).toString(
          'base64url',
        ),
        auth: Buffer.from(crypto.getRandomValues(new Uint8Array(16))).toString('base64url'),
      },
    });
    return res.data!.id;
  }

  function queuedPushes() {
    return db
      .select({ recipient: notificationDelivery.recipient, payload: notificationDelivery.payload })
      .from(notificationDelivery)
      .where(eq(notificationDelivery.channel, 'push'))
      .orderBy(asc(notificationDelivery.id));
  }

  it('queues one push per browser for the events the member turned on', async () => {
    const { owner, project, columnId } = await setup();
    const member = await addMember(owner);
    const browsers = [await subscribeBrowser(member), await subscribeBrowser(member)];
    await member.api.projects({ projectKey: 'MKT' })['notification-preferences'].put({
      emailEvents: none,
      telegramEvents: none,
      pushEvents: { ...none, assigned: true },
    });

    const issue = (await createIssue(owner.api, columnId, { assigneeUserId: member.userId })).data!;
    await owner.api.issues({ issueId: issue.id }).comments.post({ body: 'Started on it' });

    const inbox = (await member.api.notifications.get({ query: {} })).data!.items;
    expect(inbox.map((n) => n.type)).toEqual(['assigned']);
    const assigned = inbox.find((n) => n.type === 'assigned');
    const queued = await queuedPushes();
    expect(queued.map((row) => Number(row.recipient)).sort()).toEqual(browsers.sort());
    for (const row of queued) {
      expect(row.payload).toEqual({
        title: `${issue.identifier} Task`,
        text: `Assigned by ${assigned!.actorName}`,
        url: `${process.env.APP_URL}/${project.workspaceSlug}/${project.teamRef}/issue/${issue.identifier}`,
        tag: `inbox-${assigned!.id}`,
      });
    }
  });

  it('writes the push in the language of its reader', async () => {
    const { owner, columnId, doneColumnId } = await setup();
    const member = await addMember(owner);
    await subscribeBrowser(member);
    await member.api.account.preferences.patch({ locale: 'fr' });
    await member.api.projects({ projectKey: 'MKT' })['notification-preferences'].put({
      emailEvents: none,
      telegramEvents: none,
      pushEvents: { ...none, assigned: true, state_changed: true },
    });

    const issue = (await createIssue(owner.api, columnId, { assigneeUserId: member.userId })).data!;
    await owner.api.issues({ issueId: issue.id }).patch({ columnId: doneColumnId });

    const inbox = (await member.api.notifications.get({ query: {} })).data!.items;
    const { actorName, fromState, toState } = inbox.find((n) => n.type === 'state_changed')!;
    expect((await queuedPushes()).map((row) => row.payload.text)).toEqual([
      `${actorName} vous a assigné le ticket`,
      `${actorName} a fait passer l'état de ${fromState} à ${toState}`,
    ]);
  });

  it('queues no push for a browser that subscribed with keys the instance no longer has', async () => {
    const { owner, columnId } = await setup();
    const member = await addMember(owner);
    await subscribeBrowser(member);
    await member.api.projects({ projectKey: 'MKT' })['notification-preferences'].put({
      emailEvents: none,
      telegramEvents: none,
      pushEvents: { ...none, assigned: true },
    });
    // A new key pair: the push services refuse this instance's token for the browser above.
    process.env.WEB_PUSH_VAPID_PUBLIC_KEY =
      'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4';
    process.env.WEB_PUSH_VAPID_PRIVATE_KEY = 'q1dXpw3UpT5VOmu_cf_v6ih07Aems3njxI-JWgLcM94';
    const current = await subscribeBrowser(member);

    await createIssue(owner.api, columnId, { assigneeUserId: member.userId });

    expect((await queuedPushes()).map((row) => Number(row.recipient))).toEqual([current]);
  });

  it('queues no push while push is off', async () => {
    const { owner, columnId } = await setup();
    const member = await addMember(owner);
    await subscribeBrowser(member);
    const all = { assigned: true, mentioned: true, commented: true, state_changed: true };
    await member.api.projects({ projectKey: 'MKT' })['notification-preferences'].put({
      emailEvents: none,
      telegramEvents: none,
      pushEvents: all,
    });
    delete process.env.WEB_PUSH_SUBJECT;

    await createIssue(owner.api, columnId, { assigneeUserId: member.userId });

    expect(await queuedPushes()).toEqual([]);
  });

  it('keeps the stored push events when a write leaves them out', async () => {
    const { owner } = await setup();
    const member = await addMember(owner);
    const prefs = member.api.projects({ projectKey: 'MKT' })['notification-preferences'];
    await prefs.put({
      emailEvents: none,
      telegramEvents: none,
      slackEvents: { ...none, commented: true },
      pushEvents: { ...none, mentioned: true },
    });

    const res = await prefs.put({ emailEvents: { ...none, assigned: true }, telegramEvents: none });

    expect(res.data).toEqual({
      emailEvents: { ...none, assigned: true },
      telegramEvents: none,
      slackEvents: { ...none, commented: true },
      discordEvents: none,
      pushEvents: { ...none, mentioned: true },
    });
  });
});

// Slack goes through the app that serves the project's workspace; a member is reached at
// the Slack account they connected through it.
describe('slack notifications', () => {
  const none = {
    assigned: false,
    mentioned: false,
    commented: false,
    state_changed: false,
    reacted: false,
  };
  const realFetch = globalThis.fetch;
  let nonce = '';
  // The Slack account Slack confirms on the next connection.
  let slackUserId = '';

  beforeEach(async () => {
    await resetDb();
    const part = (o: object) => Buffer.from(JSON.stringify(o)).toString('base64url');
    globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
      const url = String(input);
      if (url === 'https://slack.com/api/auth.test') {
        return Response.json({ ok: true, bot_id: 'B1', team_id: 'T1', team: 'Acme' });
      }
      if (url === 'https://slack.com/api/openid.connect.token') {
        const claims = {
          aud: '1.2',
          nonce,
          'https://slack.com/user_id': slackUserId,
          'https://slack.com/team_id': 'T1',
        };
        return Response.json({ ok: true, id_token: `${part({})}.${part(claims)}.sig` });
      }
      return realFetch(input, init);
    }) as typeof fetch;
  });

  afterEach(() => {
    globalThis.fetch = realFetch;
  });

  // The instance app, and the member's account connected through it.
  async function connect(owner: Member, member: Member, slackUser: string) {
    slackUserId = slackUser;
    await owner.api.god['slack-settings'].put({
      enabled: true,
      botToken: 'xoxb-1',
      clientId: '1.2',
      clientSecret: 'secret',
    });
    const { accounts } = member.api.slack;
    const url = new URL((await accounts({ slackTeamId: 'T1' }).link.post()).data!.url);
    nonce = url.searchParams.get('nonce')!;
    const done = await accounts.complete.post({
      code: 'code',
      state: url.searchParams.get('state')!,
    });
    expect(done.status).toBe(204);
  }

  function queuedSlack() {
    return db
      .select({ recipient: notificationDelivery.recipient, payload: notificationDelivery.payload })
      .from(notificationDelivery)
      .where(eq(notificationDelivery.channel, 'slack'))
      .orderBy(notificationDelivery.id);
  }

  it('queues a Slack message to the connected account for the events the member turned on', async () => {
    const { owner, project, columnId } = await setup();
    const member = await addMember(owner);
    await connect(owner, member, 'U-MEMBER');
    await member.api.projects({ projectKey: 'MKT' })['notification-preferences'].put({
      emailEvents: none,
      telegramEvents: none,
      slackEvents: { ...none, assigned: true },
    });

    const issue = (
      await createIssue(owner.api, columnId, {
        title: '<b>Loud</b> & co',
        assigneeUserId: member.userId,
      })
    ).data!;
    await owner.api.issues({ issueId: issue.id }).comments.post({ body: 'Started on it' });

    const inbox = (await member.api.notifications.get({ query: {} })).data!.items;
    const actor = inbox.find((n) => n.type === 'assigned')!.actorName;
    const url = `${process.env.APP_URL}/${project.workspaceSlug}/${project.teamRef}/issue/${issue.identifier}`;
    expect(await queuedSlack()).toEqual([
      {
        recipient: 'U-MEMBER',
        payload: {
          text: `📌 ${issue.identifier} <b>Loud</b> & co\n\nAssigned by ${actor}`,
          mrkdwn: `📌 <${url}|*${issue.identifier}*> &lt;b&gt;Loud&lt;/b&gt; &amp; co\n\nAssigned by ${actor}`,
          url,
        },
      },
    ]);
  });

  it('writes the message in the language of its reader', async () => {
    const { owner, columnId } = await setup();
    const member = await addMember(owner);
    await connect(owner, member, 'U-MEMBER');
    await member.api.account.preferences.patch({ locale: 'fr' });
    await member.api.projects({ projectKey: 'MKT' })['notification-preferences'].put({
      emailEvents: none,
      telegramEvents: none,
      slackEvents: { ...none, assigned: true },
    });

    await createIssue(owner.api, columnId, { assigneeUserId: member.userId });

    const [sent] = await queuedSlack();
    expect(sent!.payload.text).toEndWith(' vous a assigné le ticket');
    expect(sent!.payload.mrkdwn).toEndWith(' vous a assigné le ticket');
  });

  it('quotes the comment of a comment event, escaped and cut at 300 characters', async () => {
    const { owner, columnId } = await setup();
    const member = await addMember(owner);
    await connect(owner, member, 'U-MEMBER');
    await member.api.projects({ projectKey: 'MKT' })['notification-preferences'].put({
      emailEvents: none,
      telegramEvents: none,
      slackEvents: { ...none, commented: true },
    });
    const issue = (await createIssue(owner.api, columnId, { assigneeUserId: member.userId })).data!;
    const comments = owner.api.issues({ issueId: issue.id }).comments;
    await comments.post({ body: 'Started <now>\n& tested' });
    await comments.post({ body: 'a'.repeat(301) });

    const [short, long] = await queuedSlack();
    expect(short!.payload.mrkdwn).toEndWith('\n>Started &lt;now&gt;\n>&amp; tested');
    expect(short!.payload.text).toEndWith('\n\nStarted <now>\n& tested');
    expect(long!.payload.mrkdwn).toEndWith(`\n>${'a'.repeat(300)}…`);
  });

  it('queues nothing for a member with no connected account, or while the workspace has Slack off', async () => {
    const { owner, columnId } = await setup();
    const member = await addMember(owner);
    await connect(owner, owner, 'U-OWNER');
    const all = { ...none, assigned: true };
    await member.api.projects({ projectKey: 'MKT' })['notification-preferences'].put({
      emailEvents: none,
      telegramEvents: none,
      slackEvents: all,
    });
    await createIssue(owner.api, columnId, { assigneeUserId: member.userId });
    expect(await queuedSlack()).toEqual([]);

    await connect(owner, member, 'U-MEMBER');
    const workspaceId = (await owner.api.workspaces.get()).data!.find(
      (w) => w.role === 'owner',
    )!.id;
    await owner.api
      .workspaces({ workspaceId })
      ['slack-settings'].put({ enabled: false, own: false });
    await createIssue(owner.api, columnId, { assigneeUserId: member.userId });
    expect(await queuedSlack()).toEqual([]);
  });
});

// Discord goes through the application that serves the project's workspace; a member is
// reached at the Discord account they connected.
describe('discord notifications', () => {
  const none = {
    assigned: false,
    mentioned: false,
    commented: false,
    state_changed: false,
    reacted: false,
  };
  const realFetch = globalThis.fetch;
  // The Discord account Discord confirms on the next connection.
  let discordUserId = '';

  beforeEach(async () => {
    await resetDb();
    globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
      const url = String(input);
      if (url === 'https://discord.com/api/v10/applications/@me') {
        return Response.json({ id: '111', name: 'Acme Bot' });
      }
      if (url === 'https://discord.com/api/v10/oauth2/token') {
        return Response.json({ access_token: 'at', token_type: 'Bearer' });
      }
      if (url === 'https://discord.com/api/v10/users/@me') {
        return Response.json({ id: discordUserId, username: 'member' });
      }
      return realFetch(input, init);
    }) as typeof fetch;
  });

  afterEach(() => {
    globalThis.fetch = realFetch;
  });

  // The instance application, and the member's account connected through it.
  async function connect(owner: Member, member: Member, discordUser: string) {
    discordUserId = discordUser;
    await owner.api.god['discord-settings'].put({
      enabled: true,
      botToken: 'bot-1',
      clientSecret: 'secret',
    });
    const { account } = member.api.discord;
    const url = new URL((await account.link.post()).data!.url);
    const done = await account.complete.post({
      code: 'code',
      state: url.searchParams.get('state')!,
    });
    expect(done.status).toBe(204);
  }

  function queuedDiscord() {
    return db
      .select({ recipient: notificationDelivery.recipient, payload: notificationDelivery.payload })
      .from(notificationDelivery)
      .where(eq(notificationDelivery.channel, 'discord'))
      .orderBy(notificationDelivery.id);
  }

  it('queues a Discord message to the connected account for the events the member turned on', async () => {
    const { owner, project, columnId } = await setup();
    const member = await addMember(owner);
    await connect(owner, member, '42');
    await member.api.projects({ projectKey: 'MKT' })['notification-preferences'].put({
      emailEvents: none,
      telegramEvents: none,
      discordEvents: { ...none, assigned: true },
    });

    const issue = (
      await createIssue(owner.api, columnId, {
        title: '**Loud** <@1> [x](y)',
        assigneeUserId: member.userId,
      })
    ).data!;
    await owner.api.issues({ issueId: issue.id }).comments.post({ body: 'Started on it' });

    const inbox = (await member.api.notifications.get({ query: {} })).data!.items;
    const actor = inbox.find((n) => n.type === 'assigned')!.actorName;
    const url = `${process.env.APP_URL}/${project.workspaceSlug}/${project.teamRef}/issue/${issue.identifier}`;
    const ref = issue.identifier.replace('-', '\\-');
    expect(await queuedDiscord()).toEqual([
      {
        recipient: '42',
        payload: {
          text: `📌 ${issue.identifier} **Loud** <@1> [x](y)\n\nAssigned by ${actor}`,
          markdown: `📌 [**${ref}**](${url}) \\*\\*Loud\\*\\* \\<@1\\> \\[x\\]\\(y\\)\n\nAssigned by ${actor}`,
          url,
        },
      },
    ]);
  });

  it('writes the message in the language of its reader', async () => {
    const { owner, columnId } = await setup();
    const member = await addMember(owner);
    await connect(owner, member, '42');
    await member.api.account.preferences.patch({ locale: 'fr' });
    await member.api.projects({ projectKey: 'MKT' })['notification-preferences'].put({
      emailEvents: none,
      telegramEvents: none,
      discordEvents: { ...none, assigned: true },
    });

    await createIssue(owner.api, columnId, { assigneeUserId: member.userId });

    const [sent] = await queuedDiscord();
    expect(sent!.payload.text).toEndWith(' vous a assigné le ticket');
    expect(sent!.payload.markdown).toEndWith(' vous a assigné le ticket');
  });

  it('quotes the comment of a comment event, escaped and cut at 300 characters', async () => {
    const { owner, columnId } = await setup();
    const member = await addMember(owner);
    await connect(owner, member, '42');
    await member.api.projects({ projectKey: 'MKT' })['notification-preferences'].put({
      emailEvents: none,
      telegramEvents: none,
      discordEvents: { ...none, commented: true },
    });
    const issue = (await createIssue(owner.api, columnId, { assigneeUserId: member.userId })).data!;
    const comments = owner.api.issues({ issueId: issue.id }).comments;
    await comments.post({ body: '# Started\n_tested_' });
    await comments.post({ body: 'a'.repeat(301) });

    const [short, long] = await queuedDiscord();
    expect(short!.payload.markdown).toEndWith('\n> \\# Started\n> \\_tested\\_');
    expect(short!.payload.text).toEndWith('\n\n# Started\n_tested_');
    expect(long!.payload.markdown).toEndWith(`\n> ${'a'.repeat(300)}…`);
  });

  it('queues nothing for a member with no connected account, or while the workspace has Discord off', async () => {
    const { owner, columnId } = await setup();
    const member = await addMember(owner);
    await connect(owner, owner, '1');
    await member.api.projects({ projectKey: 'MKT' })['notification-preferences'].put({
      emailEvents: none,
      telegramEvents: none,
      discordEvents: { ...none, assigned: true },
    });
    await createIssue(owner.api, columnId, { assigneeUserId: member.userId });
    expect(await queuedDiscord()).toEqual([]);

    await connect(owner, member, '42');
    const workspaceId = (await owner.api.workspaces.get()).data!.find(
      (w) => w.role === 'owner',
    )!.id;
    await owner.api
      .workspaces({ workspaceId })
      ['discord-settings'].put({ enabled: false, own: false });
    await createIssue(owner.api, columnId, { assigneeUserId: member.userId });
    expect(await queuedDiscord()).toEqual([]);
  });
});

// An agent's mention says in Telegram what it wants; its other mentions are as they were.
describe('telegram notifications', () => {
  const none = {
    assigned: false,
    mentioned: false,
    commented: false,
    state_changed: false,
    reacted: false,
  };
  const SECRET = 'Internal detail';

  beforeEach(resetDb);

  async function setupTelegram(locale: 'en' | 'pt-BR' = 'pt-BR') {
    const { owner, project, columnId } = await setup();
    await owner.api
      .teams({ teamId: project.teamId })
      ['notification-settings'].put({ telegram: { enabled: true, botToken: '123:test' } });
    const created = await createAgent(owner.api, 'MKT', {
      name: 'Bot',
      username: 'bot',
      kind: 'external',
    });
    await owner.api.account.preferences.patch({ locale });
    await listen(owner, 'chat-owner');
    return { owner, project, columnId, asAgent: apiKeyApi(created.data!.apiKey!) };
  }

  // A link ends in the bot, so no route completes one.
  async function listen(member: Member, chatId: string, mentioned = true) {
    await db
      .insert(userTelegramAccount)
      .values({ userId: member.userId, chatId, linkedAt: new Date() });
    await member.api.projects({ projectKey: 'MKT' })['notification-preferences'].put({
      emailEvents: none,
      telegramEvents: { ...none, mentioned },
    });
  }

  function queued() {
    return db
      .select({ recipient: notificationDelivery.recipient, payload: notificationDelivery.payload })
      .from(notificationDelivery)
      .where(eq(notificationDelivery.channel, 'telegram'))
      .orderBy(notificationDelivery.id);
  }

  async function issueIn(owner: Member, columnId: number, title: string, parentId?: number) {
    const issue = (await createIssue(owner.api, columnId, { title, parentId })).data!;
    expect(issue.title).toBe(title);
    return issue;
  }

  async function comment(client: Api, issueId: number, body: string, replyToId?: number) {
    const res = await client.issues({ issueId }).comments.post({ body, replyToId });
    expect(res.status).toBe(201);
    return res.data!;
  }

  // The first text of each question sent, in order.
  async function questions() {
    return (await queued()).map(({ payload }) => payload.text!.split('\n\n')[1]);
  }

  async function setField(
    owner: Member,
    issueId: number,
    name: string,
    value: string,
    fieldType: 'text' | 'select' = 'text',
  ) {
    const options = fieldType === 'select' ? ['Other', value] : undefined;
    const field = (
      await owner.api
        .projects({ projectKey: 'MKT' })
        ['custom-fields'].post({ name, fieldType, options })
    ).data!;
    const option = field.options.find((o) => o.value === value);
    const res = await owner.api
      .issues({ issueId })
      .fields({ fieldId: field.id })
      .put(option ? { optionIds: [option.id] } : { value });
    expect(res.status).toBe(200);
  }

  function linkOf(project: { workspaceSlug: string; teamRef: string }, identifier: string) {
    return `${process.env.APP_URL}/${project.workspaceSlug}/${project.teamRef}/issue/${identifier}`;
  }

  it('sends a question with the front from a parent two levels up', async () => {
    const { owner, project, columnId, asAgent } = await setupTelegram();
    const front = await issueIn(owner, columnId, 'FRENTE 21 — Avisos');
    const middle = await issueIn(owner, columnId, 'Middle', front.id);
    const issue = await issueIn(owner, columnId, 'Title of <the> issue', middle.id);
    const sent = await comment(
      asAgent,
      issue.id,
      `@${owner.username}\n\n**você pode colar o link no canal?** ${SECRET}\n\n${SECRET}?`,
    );

    const url = `${linkOf(project, issue.identifier)}#comment-${sent.id}`;
    expect(await queued()).toEqual([
      {
        recipient: 'chat-owner',
        payload: {
          text: `🔴 Precisa de você · Frente 21\n\nVocê pode colar o link no canal?\n\n${issue.identifier} Title of <the> issue`,
          html: `🔴 <b>Precisa de você</b> · Frente 21\n\n<b>Você pode colar o link no canal?</b>\n\n<a href="${url}">${issue.identifier}</a> Title of &lt;the&gt; issue`,
          url,
        },
      },
    ]);
  });

  it('sends the main sentence of a daily summary and no other text of it', async () => {
    const { owner, project, columnId, asAgent } = await setupTelegram();
    const issue = await issueIn(owner, columnId, 'F20: Resumos');
    const sent = await comment(
      asAgent,
      issue.id,
      `Resumo de 28/12: ${SECRET} @${owner.username}\n\n**Dois** [planos](https://x.test/p) <i>prontos</i>. Qual?\n\n${SECRET}`,
    );
    for (const line of ['Resumo diário', 'Summary of Dec 30', '## Daily summary'])
      await comment(asAgent, issue.id, `@${owner.username} ${line}`);

    const url = `${linkOf(project, issue.identifier)}#comment-${sent.id}`;
    const rows = await queued();
    expect(rows).toHaveLength(4);
    expect(rows[0]!.payload).toEqual({
      text: `📋 Resumo do dia · Frente 20\n\nDois planos <i>prontos</i>. Qual?\n\n${issue.identifier} Resumos`,
      html: `📋 <b>Resumo do dia</b> · Frente 20\n\nDois planos &lt;i&gt;prontos&lt;/i&gt;. Qual?\n\n<a href="${url}">${issue.identifier}</a> Resumos`,
      url,
    });
    for (const row of rows.slice(1))
      expect(row.payload.text).toBe(`📋 Resumo do dia · Frente 20\n\n${issue.identifier} Resumos`);
  });

  it('sends a question that begins like a summary but has no date', async () => {
    const { owner, columnId, asAgent } = await setupTelegram();
    const issue = await issueIn(owner, columnId, 'Task');
    for (const ending of ['', '\n\nAprovado = o menor'])
      await comment(asAgent, issue.id, `@${owner.username} Resumo de custos: qual plano?${ending}`);

    const text = `🔴 Precisa de você\n\nResumo de custos: qual plano?\n\n${issue.identifier} Task`;
    expect((await queued()).map(({ payload }) => payload.text)).toEqual([text, text]);
  });

  it('cuts a long summary at 300 characters with an ellipsis when no sentence ends', async () => {
    const { owner, columnId, asAgent } = await setupTelegram();
    const issue = await issueIn(owner, columnId, 'Task');
    await comment(asAgent, issue.id, `@${owner.username} Resumo de 28/12\n\n${'a'.repeat(301)}`);

    expect(await questions()).toEqual([`A${'a'.repeat(298)}…`]);
  });

  it('sends nothing for a reply that asks nothing, and still tells the inbox', async () => {
    const { owner, columnId, asAgent } = await setupTelegram();
    const issue = await issueIn(owner, columnId, 'Task');
    const asked = await comment(owner.api, issue.id, 'Is it done?');
    await comment(asAgent, issue.id, `@${owner.username} Done.\n\nMore?`, asked.id);

    expect(await queued()).toEqual([]);
    const inbox = await owner.api.notifications.get({ query: { types: 'mentioned' } });
    expect(inbox.data!.items).toHaveLength(1);

    await comment(asAgent, issue.id, `@${owner.username} Which one?`, asked.id);
    expect(await questions()).toEqual(['Which one?']);
  });

  it("keeps the message of a mention for an agent's own comment of no known form", async () => {
    const { owner, project, columnId, asAgent } = await setupTelegram('en');
    const issue = await issueIn(owner, columnId, 'F21: Task');
    const sent = await comment(asAgent, issue.id, `@${owner.username} ${SECRET}`);

    const url = `${linkOf(project, issue.identifier)}#comment-${sent.id}`;
    expect((await queued())[0]!.payload).toEqual({
      text: `💬 ${issue.identifier} F21: Task\n\nMentioned by Bot`,
      html: `💬 <a href="${url}"><b>${issue.identifier}</b></a> F21: Task\n\n<i>Mentioned by Bot</i>`,
      url,
    });
  });

  it('keeps the message of a mention by a person', async () => {
    const { owner, columnId } = await setupTelegram('en');
    const member = await addMember(owner);
    const issue = await issueIn(owner, columnId, 'F21: Task');
    const first = await comment(member.api, issue.id, `@${owner.username} Can you look?`);
    await comment(member.api, issue.id, `@${owner.username} Done`, first.id);

    const texts = (await queued()).map((row) => row.payload.text!);
    expect(texts).toHaveLength(2);
    for (const text of texts) {
      expect(text).toStartWith(`💬 ${issue.identifier} F21: Task\n\n`);
      expect(text).toContain('\n\nMentioned by Test User');
    }
  });

  it('writes English for another language, and no front when no title names one', async () => {
    const { owner, columnId, asAgent } = await setupTelegram();
    await owner.api.account.preferences.patch({ locale: 'fr' });
    const plain = await issueIn(owner, columnId, 'F16-jets');
    const front = await issueIn(owner, columnId, 'F21: Notices');
    await comment(asAgent, plain.id, `@${owner.username} Which one?`);
    await comment(asAgent, front.id, `@${owner.username} Which one?`);
    await comment(asAgent, front.id, `@${owner.username} Daily summary`);

    expect((await queued()).map((row) => row.payload.text)).toEqual([
      `🔴 Needs you\n\nWhich one?\n\n${plain.identifier} F16-jets`,
      `🔴 Needs you · Front 21\n\nWhich one?\n\n${front.identifier} Notices`,
      `📋 Daily summary · Front 21\n\n${front.identifier} Notices`,
    ]);
  });

  it('takes the question from the field when the issue waits on the reader', async () => {
    const { owner, columnId, asAgent } = await setupTelegram();
    const member = await addMember(owner);
    await listen(member, 'chat-member');
    const issue = await issueIn(owner, columnId, 'Task');
    await setField(owner, issue.id, 'Esperando', owner.username.toUpperCase());
    const both = `@${owner.username} @${member.username}`;
    const first = await comment(asAgent, issue.id, `${both} ${SECRET}`);
    await setField(owner, issue.id, ' Pergunta ', '**aprova** o [plano](https://x.test/?a=1)');
    await comment(asAgent, issue.id, `${both} ${SECRET}`, first.id);
    await comment(asAgent, issue.id, `${both} Qual?`, first.id);

    const rows = await queued();
    const of = (chat: string) =>
      rows.filter((row) => row.recipient === chat).map((row) => row.payload.text!.split('\n')[2]);
    // With no question in the field the wait alone changes nothing.
    expect(of('chat-owner')).toEqual(['Bot mencionou você', 'Aprova o plano', 'Qual?']);
    expect(of('chat-member')).toEqual(['Mentioned by Bot', 'Qual?']);
    expect(JSON.stringify(rows)).not.toContain(SECRET);
    expect(JSON.stringify(rows)).not.toContain('x.test');
  });

  it('reads the question without mentions, markup and URLs', async () => {
    const { owner, columnId, asAgent } = await setupTelegram('en');
    const issue = await issueIn(owner, columnId, 'Task');
    const cases = [
      ['**merge** `a?b` or [the plan](https://x.test/p?q=1)? Then this', 'Merge a?b or the plan?'],
      ['see https://x.test/a?b=1 and say if it is ok? yes', 'See and say if it is ok?'],
      ['can you open https://x.test/a? thanks', 'Can you open?'],
      ['is `ready?` the state? or not', 'Is ready? the state?'],
      ['is a?b the key? or not', 'Is a?'],
      ['[Wiki](https://x.test/a_(b)?c=1) is right? yes', 'Wiki is right?'],
      ['use <b> & "c"? yes', 'Use <b> & "c"?'],
      ['\n\n- **Which?**\nThis one?', 'Which?'],
      [`${'a'.repeat(299)}?`, `A${'a'.repeat(298)}?`],
      [`${'a'.repeat(300)}?`, `A${'a'.repeat(298)}…`],
    ];
    for (const [body] of cases) await comment(asAgent, issue.id, `**@${owner.username}**, ${body}`);

    expect(await questions()).toEqual(cases.map(([, question]) => question!));
    const rows = await queued();
    expect(rows[6]!.payload.html).toContain('<b>Use &lt;b&gt; &amp; &quot;c&quot;?</b>');
    expect(JSON.stringify(rows)).not.toContain('x.test');
  });

  it('sends a reply that asks, up to its first ? whatever stands around it', async () => {
    const { owner, columnId, asAgent } = await setupTelegram();
    const issue = await issueIn(owner, columnId, 'Task');
    const first = await comment(owner.api, issue.id, 'Start');
    const cases = [
      ['Posso seguir ?', 'Posso seguir ?'],
      ['Posso abrir https://x.test/a ?', 'Posso abrir ?'],
      [`Posso seguir?(${SECRET})`, 'Posso seguir?'],
      [`**Posso seguir?**${SECRET}`, 'Posso seguir?'],
      [`Posso seguir?${SECRET}, certo?`, 'Posso seguir?'],
    ];
    for (const [body] of cases)
      await comment(asAgent, issue.id, `@${owner.username} ${body}`, first.id);

    expect(await questions()).toEqual(cases.map(([, question]) => question!));
    expect(JSON.stringify(await queued())).not.toContain(SECRET);
  });

  it('leaves out HTML comments and the target of a link with brackets in its label', async () => {
    const { owner, columnId, asAgent } = await setupTelegram();
    const issue = await issueIn(owner, columnId, 'Task');
    const cases = [
      [`<!-- ${SECRET}? --> Posso?`, 'Posso?'],
      [`<!-- ${SECRET}\n${SECRET}? -->\nPosso <!-- ${SECRET} -->seguir?`, 'Posso seguir?'],
      ['`<!--` abre e `-->` fecha?', '<!-- abre e --> fecha?'],
      ['<!-- sem fim?', '<!-- sem fim?'],
      ['[a [b] c](https://x.test/?a=1) ok?', 'A [b] c ok?'],
      ['[a [b] c](/x.test?a=1) ok?', 'A [b] c ok?'],
      ['abre www.y.test/?a=1 agora?', 'Abre www.y.test/?a=1 agora?'],
    ];
    for (const [body] of cases) await comment(asAgent, issue.id, `@${owner.username} ${body}`);

    expect(await questions()).toEqual(cases.map(([, question]) => question!));
    expect(JSON.stringify(await queued())).not.toContain(SECRET);
    expect(JSON.stringify(await queued())).not.toContain('x.test');
  });

  it.each([
    ['text', 'username'],
    ['text', 'name'],
    ['select', 'username'],
    ['select', 'name'],
  ] as const)('reads whom the issue waits on from a %s field with the %s', async (type, held) => {
    const { owner, columnId, asAgent } = await setupTelegram();
    const member = await addMember(owner);
    await listen(member, 'chat-member');
    const issue = await issueIn(owner, columnId, 'Task');
    const first = await comment(owner.api, issue.id, 'Start');
    const members = (await owner.api.projects({ projectKey: 'MKT' }).members.get()).data!.items;
    const { name } = members.find((m) => m.username === owner.username)!;
    await setField(owner, issue.id, 'Esperando', held === 'name' ? name : owner.username, type);
    await setField(owner, issue.id, 'Pergunta', 'Aprova?');
    await comment(asAgent, issue.id, `@${owner.username} @${member.username} Feito`, first.id);

    expect(await questions()).toEqual(['Aprova?']);
    expect((await queued())[0]!.recipient).toBe('chat-owner');
  });

  it('finds no question in a URL, in code or after the first line', async () => {
    const { owner, columnId, asAgent } = await setupTelegram('en');
    const issue = await issueIn(owner, columnId, 'Task');
    const first = await comment(owner.api, issue.id, 'Start');
    for (const body of [
      'See https://x.test/a?b=1',
      'See www.x.test/a?b=1',
      '`ready?` is a state',
      'Done\nOk?',
    ])
      await comment(asAgent, issue.id, `@${owner.username} ${body}`, first.id);

    expect(await queued()).toEqual([]);
  });

  it('queues nothing for a member who turned the event off', async () => {
    const { owner, columnId, asAgent } = await setupTelegram();
    const member = await addMember(owner);
    await listen(member, 'chat-member', false);
    const issue = await issueIn(owner, columnId, 'Task');
    await comment(asAgent, issue.id, `@${member.username} Can you look?`);

    expect(await queued()).toEqual([]);
    const inbox = await member.api.notifications.get({ query: { types: 'mentioned' } });
    expect(inbox.data!.items).toHaveLength(1);
  });

  it('sends the message of a mention when the parents cannot be read', async () => {
    const { owner, columnId, asAgent } = await setupTelegram('en');
    const issue = await issueIn(owner, columnId, 'F21: Task');
    const real = db.execute;
    let failed = 0;
    db.execute = ((query: Parameters<typeof real>[0]) => {
      if (JSON.stringify(query).includes('RECURSIVE up(parent_id')) {
        failed += 1;
        throw new Error('no parents');
      }
      return real.call(db, query);
    }) as typeof real;
    try {
      await comment(asAgent, issue.id, `@${owner.username} Which one?`);
    } finally {
      db.execute = real;
    }

    expect(failed).toBe(1);
    expect((await queued())[0]!.payload.text).toBe(
      `💬 ${issue.identifier} F21: Task\n\nMentioned by Bot`,
    );
  });
});
