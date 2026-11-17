import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../app.js';
import { prisma } from '../../lib/prisma.js';
import {
  WEB_ORIGIN,
  actAs,
  buildApp,
  resetDatabase,
  signUp,
  type Actor,
} from '../../test/helpers.js';
import { MAX_PUBLIC_UPDATES_PER_FEEDBACK } from './update.service.js';

/** Alice OWNER, Dave ADMIN, Carol MEMBER of Workspace A. Bob is an outsider. */
const app = buildApp();
let alice: Actor, bob: Actor, carol: Actor, dave: Actor;
let wa: string, pa: string, publicKey: string, feedbackId: string;

const updatesUrl = (id = feedbackId) => `/api/feedback/${id}/updates`;
const post = (actor: Actor, body: object, id = feedbackId) =>
  actAs(app, actor).post(updatesUrl(id)).send(body);

beforeEach(async () => {
  await resetDatabase();
  [alice, bob, carol, dave] = (await Promise.all([
    signUp(app, 'alice@example.com', 'Alice'),
    signUp(app, 'bob@example.com', 'Bob'),
    signUp(app, 'carol@example.com', 'Carol'),
    signUp(app, 'dave@example.com', 'Dave'),
  ])) as [Actor, Actor, Actor, Actor];
  const A = actAs(app, alice);
  wa = (await A.post('/api/workspaces').send({ name: 'Workspace A' })).body.workspace.id;
  const project = (await A.post(`/api/workspaces/${wa}/projects`).send({ name: 'Web' })).body
    .project;
  pa = project.id;
  publicKey = project.publicKey;
  await A.patch(`/api/projects/${pa}`).send({ roadmapPublic: true });
  for (const [person, role] of [
    [carol, 'MEMBER'],
    [dave, 'ADMIN'],
  ] as const) {
    await A.post(`/api/workspaces/${wa}/members`).send({ email: person.user.email, role });
  }
  await actAs(app, bob).post('/api/workspaces').send({ name: 'Workspace B' });
  feedbackId = (
    await prisma.feedback.create({
      data: {
        projectId: pa,
        type: 'FEATURE',
        title: 'An item',
        description: 'A description that is long enough.',
        status: 'PLANNED',
      },
    })
  ).id;
});
afterAll(async () => {
  await prisma.$disconnect();
});

describe('posting public updates', () => {
  it("lets an admin post a trimmed note, returning only the note's own fields", async () => {
    const res = await post(dave, { body: '  Shipping next week  ' });
    expect(res.status).toBe(201);
    expect(Object.keys(res.body.update).sort()).toEqual(['body', 'createdAt', 'id']);
    expect(res.body.update.body).toBe('Shipping next week');
  });

  it('forbids plain members, changing nothing', async () => {
    expect((await post(carol, { body: 'I am only a member' })).status).toBe(403);
    expect(await prisma.roadmapUpdate.count()).toBe(0);
  });

  it.each([
    ['an empty note', { body: '   ' }],
    ['a note over 500 characters', { body: 'x'.repeat(501) }],
    ['a NUL character', { body: 'bad\u0000text' }],
    ['extra fields', { body: 'hello', feedbackId: crypto.randomUUID() }],
    ['no body', {}],
  ])('rejects %s', async (_label, body) => {
    expect((await post(alice, body)).status).toBe(400);
    expect(await prisma.roadmapUpdate.count()).toBe(0);
  });

  it(`stops at ${MAX_PUBLIC_UPDATES_PER_FEEDBACK} notes per item`, async () => {
    await prisma.roadmapUpdate.createMany({
      data: Array.from({ length: MAX_PUBLIC_UPDATES_PER_FEEDBACK }, (_, i) => ({
        feedbackId,
        body: `note ${i}`,
      })),
    });
    const over = await post(alice, { body: 'one too many' });
    expect(over.status).toBe(409);
    expect(over.body.error.code).toBe('LIMIT_REACHED');
  });

  it('blocks another website (CSRF) and anonymous visitors', async () => {
    const forged = await request(app)
      .post(updatesUrl())
      .set('Cookie', alice.cookie)
      .set('Origin', 'https://evil.example')
      .send({ body: 'forged' });
    const anon = await request(app)
      .post(updatesUrl())
      .set('Origin', 'http://localhost:5173')
      .send({ body: 'anon' });
    expect([forged.status, anon.status]).toEqual([403, 401]);
    expect(await prisma.roadmapUpdate.count()).toBe(0);
  });
});

describe('reading updates', () => {
  it('lists newest first for every member, and says whether customers can see them', async () => {
    await prisma.roadmapUpdate.create({
      data: { feedbackId, body: 'older', createdAt: new Date('2026-05-01T00:00:00Z') },
    });
    await prisma.roadmapUpdate.create({
      data: { feedbackId, body: 'newer', createdAt: new Date('2026-05-02T00:00:00Z') },
    });

    const asMember = await actAs(app, carol).get(updatesUrl());
    expect(asMember.status).toBe(200);
    expect(asMember.body.updates.map((u: { body: string }) => u.body)).toEqual(['newer', 'older']);
    expect(asMember.body.visibleToPublic).toBe(false); // the item is still private

    await actAs(app, dave).patch(`/api/feedback/${feedbackId}`).send({ isPublic: true });
    expect((await actAs(app, carol).get(updatesUrl())).body.visibleToPublic).toBe(true);

    await actAs(app, dave).post(`/api/feedback/${feedbackId}/archive`);
    expect((await actAs(app, carol).get(updatesUrl())).body.visibleToPublic).toBe(false);
  });

  it('keeps internal comments and public updates completely separate', async () => {
    await actAs(app, carol)
      .post(`/api/feedback/${feedbackId}/comments`)
      .send({ body: 'INTERNAL-COMMENT' });
    await post(dave, { body: 'PUBLIC-NOTE' });
    const updates = JSON.stringify((await actAs(app, alice).get(updatesUrl())).body);
    const comments = JSON.stringify(
      (await actAs(app, alice).get(`/api/feedback/${feedbackId}/comments`)).body,
    );
    expect(updates).toContain('PUBLIC-NOTE');
    expect(updates).not.toContain('INTERNAL-COMMENT');
    expect(comments).toContain('INTERNAL-COMMENT');
    expect(comments).not.toContain('PUBLIC-NOTE');
  });
});

describe('what customers see', () => {
  it('shows a posted note on the public item once the item is public', async () => {
    await actAs(app, dave).patch(`/api/feedback/${feedbackId}`).send({ isPublic: true });
    await post(dave, { body: 'Coming in the next release' });
    const res = await request(app).get(`/api/public/projects/${publicKey}/feedback/${feedbackId}`);
    expect(res.body.item.updates.map((u: { body: string }) => u.body)).toEqual([
      'Coming in the next release',
    ]);
  });

  it('stops showing a deleted note straight away', async () => {
    await actAs(app, dave).patch(`/api/feedback/${feedbackId}`).send({ isPublic: true });
    const noteId = (await post(dave, { body: 'Oops, wrong information' })).body.update.id;
    await actAs(app, dave).delete(`/api/updates/${noteId}`);
    const res = await request(app).get(`/api/public/projects/${publicKey}/feedback/${feedbackId}`);
    expect(res.body.item.updates).toEqual([]);
  });
});

describe('deleting updates', () => {
  async function aNote() {
    return (await post(alice, { body: 'A note to delete' })).body.update.id as string;
  }

  it('lets admins and owners delete, and not twice', async () => {
    const noteId = await aNote();
    expect((await actAs(app, dave).delete(`/api/updates/${noteId}`)).status).toBe(204);
    expect((await actAs(app, dave).delete(`/api/updates/${noteId}`)).status).toBe(404);
    const second = await aNote();
    expect((await actAs(app, alice).delete(`/api/updates/${second}`)).status).toBe(204);
  });

  it('forbids members', async () => {
    const noteId = await aNote();
    expect((await actAs(app, carol).delete(`/api/updates/${noteId}`)).status).toBe(403);
    expect(await prisma.roadmapUpdate.count()).toBe(1);
  });

  it('treats outsiders, anonymous visitors and bad ids as "not found" / unauthenticated', async () => {
    const noteId = await aNote();
    expect((await actAs(app, bob).delete(`/api/updates/${noteId}`)).status).toBe(404);
    expect((await actAs(app, bob).delete(`/api/updates/${crypto.randomUUID()}`)).status).toBe(404);
    expect((await actAs(app, alice).delete('/api/updates/nope')).status).toBe(404);
    expect(
      (await request(app).delete(`/api/updates/${noteId}`).set('Origin', 'http://localhost:5173'))
        .status,
    ).toBe(401);
    expect(await prisma.roadmapUpdate.count()).toBe(1);
  });
});

describe('outsiders', () => {
  it("cannot read or post updates on another team's item", async () => {
    await prisma.roadmapUpdate.create({ data: { feedbackId, body: 'team-only draft' } });
    const read = await actAs(app, bob).get(updatesUrl());
    const write = await post(bob, { body: 'sneaky' });
    const missing = await actAs(app, bob).get(updatesUrl(crypto.randomUUID()));
    expect([read.status, write.status]).toEqual([404, 404]);
    expect(read.body).toEqual(missing.body);
    expect(JSON.stringify(read.body)).not.toContain('team-only draft');
    expect(await prisma.roadmapUpdate.count()).toBe(1);
  });
});

describe('an archived project is read-only', () => {
  it('still lets the team read updates, but refuses posting and deleting', async () => {
    const noteId = (await post(alice, { body: 'Before archiving' })).body.update.id;
    await actAs(app, alice).post(`/api/projects/${pa}/archive`);
    expect((await actAs(app, alice).get(updatesUrl())).status).toBe(200);
    const attempts = [
      await post(alice, { body: 'After archiving' }),
      await actAs(app, alice).delete(`/api/updates/${noteId}`),
    ];
    for (const res of attempts) {
      expect(res.status).toBe(409);
      expect(res.body.error.code).toBe('PROJECT_ARCHIVED');
    }
    expect(await prisma.roadmapUpdate.count()).toBe(1);
  });
});

describe('when the database fails mid-request', () => {
  it('answers with a server error, never disguised as "not found"', async () => {
    const note = await prisma.roadmapUpdate.create({ data: { feedbackId, body: 'a note' } });
    const failing = new Proxy(prisma, {
      get(target, prop) {
        if (prop === 'workspaceMember') {
          return {
            findFirst: async () => {
              throw new Error('connection lost');
            },
          };
        }
        return Reflect.get(target, prop, target);
      },
    });
    const brokenApp = createApp({
      checkDatabase: async () => {},
      prisma: failing,
      config: { webOrigin: WEB_ORIGIN, secureCookies: false },
    });
    const res = await actAs(brokenApp, alice).delete(`/api/updates/${note.id}`);
    expect(res.status).toBe(500);
    expect(res.body.error.code).toBe('INTERNAL_ERROR');
    expect(await prisma.roadmapUpdate.count()).toBe(1);
  });
});
