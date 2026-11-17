import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { prisma } from '../../lib/prisma.js';
import { actAs, buildApp, resetDatabase, signUp, type Actor } from '../../test/helpers.js';
import { MAX_ITEMS_PER_COLUMN } from './roadmap.service.js';

const app = buildApp();
let alice: Actor, bob: Actor, carol: Actor, dave: Actor;
let wa: string, pa: string, publicKey: string;

type Seed = Partial<{
  title: string;
  description: string;
  type: 'BUG' | 'FEATURE' | 'OTHER';
  status: 'UNDER_REVIEW' | 'PLANNED' | 'IN_PROGRESS' | 'COMPLETED' | 'DECLINED';
  isPublic: boolean;
  archivedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
  projectId: string;
}>;

/** A PUBLIC, active, planned item unless told otherwise. */
const make = (over: Seed = {}) =>
  prisma.feedback.create({
    data: {
      projectId: pa,
      type: 'FEATURE',
      status: 'PLANNED',
      isPublic: true,
      title: 'Roadmap idea',
      description: 'A description that is long enough.',
      ...over,
    },
  });

const base = (key = publicKey) => `/api/public/projects/${key}`;
const roadmap = (key = publicKey) => request(app).get(`${base(key)}/roadmap`);
const column = (res: request.Response, status: string) =>
  res.body.columns.find((c: { status: string }) => c.status === status);
const titlesIn = (res: request.Response, status: string) =>
  column(res, status).items.map((i: { title: string }) => i.title);
const note = (feedbackId: string, body: string, createdAt = new Date()) =>
  prisma.roadmapUpdate.create({ data: { feedbackId, body, createdAt } });
const voterId = (n: number) => `voter-${String(n).padStart(12, '0')}`;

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
  const project = (await A.post(`/api/workspaces/${wa}/projects`).send({ name: 'Acme Webshop' }))
    .body.project;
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
});
afterAll(async () => {
  await prisma.$disconnect();
});

describe('the roadmap columns', () => {
  it('groups public items into Planned, In progress and Completed, in that order', async () => {
    await make({ title: 'P', status: 'PLANNED' });
    await make({ title: 'I', status: 'IN_PROGRESS' });
    await make({ title: 'C', status: 'COMPLETED' });
    const res = await roadmap();
    expect(res.status).toBe(200);
    expect(res.body.project).toEqual({ name: 'Acme Webshop' });
    expect(res.body.columns.map((c: { status: string }) => c.status)).toEqual([
      'PLANNED',
      'IN_PROGRESS',
      'COMPLETED',
    ]);
    expect([
      titlesIn(res, 'PLANNED'),
      titlesIn(res, 'IN_PROGRESS'),
      titlesIn(res, 'COMPLETED'),
    ]).toEqual([['P'], ['I'], ['C']]);
  });

  it('shows ONLY public, active items with a roadmap status', async () => {
    await make({ title: 'Shown' });
    await make({ title: 'Private one', isPublic: false });
    await make({ title: 'Archived one', archivedAt: new Date() });
    await make({ title: 'Still under review', status: 'UNDER_REVIEW' });
    await make({ title: 'Declined idea', status: 'DECLINED' });
    const res = await roadmap();
    const everything = res.body.columns.flatMap((c: { items: { title: string }[] }) =>
      c.items.map((i) => i.title),
    );
    expect(everything).toEqual(['Shown']);
    expect(column(res, 'PLANNED').total).toBe(1);
  });

  it('orders planned work by votes, and completed work by most recently updated', async () => {
    const quiet = await make({ title: 'Quiet', createdAt: new Date('2026-01-03T00:00:00Z') });
    const popular = await make({ title: 'Popular', createdAt: new Date('2026-01-01T00:00:00Z') });
    await prisma.vote.createMany({
      data: [
        { feedbackId: popular.id, voterKey: 'a' },
        { feedbackId: popular.id, voterKey: 'b' },
      ],
    });
    await prisma.vote.createMany({ data: [{ feedbackId: quiet.id, voterKey: 'a' }] });
    await make({
      title: 'Done long ago',
      status: 'COMPLETED',
      updatedAt: new Date('2026-02-01T00:00:00Z'),
    });
    await make({
      title: 'Done lately',
      status: 'COMPLETED',
      updatedAt: new Date('2026-03-01T00:00:00Z'),
    });
    const res = await roadmap();
    expect(titlesIn(res, 'PLANNED')).toEqual(['Popular', 'Quiet']);
    expect(titlesIn(res, 'COMPLETED')).toEqual(['Done lately', 'Done long ago']);
  });

  it(`caps each column at ${MAX_ITEMS_PER_COLUMN} items, and says how many there really are`, async () => {
    await prisma.feedback.createMany({
      data: Array.from({ length: MAX_ITEMS_PER_COLUMN + 2 }, (_, i) => ({
        projectId: pa,
        type: 'FEATURE' as const,
        status: 'PLANNED' as const,
        isPublic: true,
        title: `Bulk ${i}`,
        description: 'A description that is long enough.',
      })),
    });
    const planned = column(await roadmap(), 'PLANNED');
    expect(planned.items).toHaveLength(MAX_ITEMS_PER_COLUMN);
    expect(planned.total).toBe(MAX_ITEMS_PER_COLUMN + 2);
    expect(planned.hasMore).toBe(true);
    expect(column(await roadmap(), 'COMPLETED').hasMore).toBe(false);
  });

  it('gives each item exactly the public fields, with vote count and its latest 3 updates (newest first)', async () => {
    const item = await make({ title: 'With news', description: 'Full description text here.' });
    await prisma.vote.createMany({
      data: [
        { feedbackId: item.id, voterKey: 'a' },
        { feedbackId: item.id, voterKey: 'b' },
      ],
    });
    for (let i = 1; i <= 5; i++)
      await note(item.id, `news ${i}`, new Date(`2026-05-0${i}T00:00:00Z`));
    const shown = column(await roadmap(), 'PLANNED').items[0];
    expect(Object.keys(shown).sort()).toEqual([
      'createdAt',
      'description',
      'id',
      'status',
      'title',
      'type',
      'updatedAt',
      'updates',
      'voteCount',
    ]);
    expect(shown).toMatchObject({
      title: 'With news',
      description: 'Full description text here.',
      voteCount: 2,
    });
    expect(shown.updates.map((u: { body: string }) => u.body)).toEqual([
      'news 5',
      'news 4',
      'news 3',
    ]);
    expect(Object.keys(shown.updates[0]).sort()).toEqual(['body', 'createdAt', 'id']);
  });

  it('can be cached for a short time (it is the same for every visitor)', async () => {
    expect((await roadmap()).headers['cache-control']).toBe('public, max-age=30');
  });
});

describe('who can see the roadmap', () => {
  it('answers a switched-off roadmap, an unknown key, a malformed key and an archived project with the SAME 404', async () => {
    await make({});
    const bodies: unknown[] = [];
    await actAs(app, alice).patch(`/api/projects/${pa}`).send({ roadmapPublic: false });
    bodies.push((await roadmap()).body);
    bodies.push((await roadmap('pk_' + 'A'.repeat(22))).body);
    bodies.push((await roadmap('not-a-key')).body);
    await actAs(app, alice).patch(`/api/projects/${pa}`).send({ roadmapPublic: true });
    await actAs(app, alice).post(`/api/projects/${pa}/archive`);
    bodies.push((await roadmap()).body);
    expect(new Set(bodies.map((b) => JSON.stringify(b))).size).toBe(1);
    expect(bodies[0]).toEqual({ error: { code: 'NOT_FOUND', message: 'Project not found' } });
  });

  it('needs no login, sets no cookie, and allows any website to read it', async () => {
    await make({});
    const res = await request(app)
      .get(`${base()}/roadmap`)
      .set('Origin', 'https://some-customer-shop.example');
    expect(res.status).toBe(200);
    expect(res.headers['set-cookie']).toBeUndefined();
    expect(res.headers['access-control-allow-origin']).toBe('*');
    expect(res.headers['access-control-allow-credentials']).toBeUndefined();
  });

  it('is rate limited per IP address', async () => {
    const limited = buildApp({ publicLimits: { read: { windowMs: 60_000, limit: 2 } } });
    for (let i = 0; i < 2; i++) {
      expect((await request(limited).get(`${base()}/roadmap`)).status).toBe(200);
    }
    const blocked = await request(limited).get(`${base()}/roadmap`);
    expect(blocked.status).toBe(429);
    expect(blocked.body.error.code).toBe('RATE_LIMITED');
  });

  it("never mixes in another project's items", async () => {
    await make({ title: 'Mine' });
    const other = (
      await actAs(app, alice).post(`/api/workspaces/${wa}/projects`).send({ name: 'Other' })
    ).body.project;
    await actAs(app, alice).patch(`/api/projects/${other.id}`).send({ roadmapPublic: true });
    await make({ title: 'Theirs', projectId: other.id });
    expect(titlesIn(await roadmap(), 'PLANNED')).toEqual(['Mine']);
    expect(titlesIn(await roadmap(other.publicKey), 'PLANNED')).toEqual(['Theirs']);
  });
});

describe('privacy: what the public must NEVER see', () => {
  it('leaks no internal comments, member names, emails, or private fields', async () => {
    const item = await make({ title: 'Has internal chatter' });
    await actAs(app, carol)
      .post(`/api/feedback/${item.id}/comments`)
      .send({ body: 'INTERNAL-ONLY: customer is difficult' });
    await note(item.id, 'Shipping next week');
    const detail = await request(app).get(`${base()}/feedback/${item.id}`);
    for (const res of [await roadmap(), detail]) {
      const text = JSON.stringify(res.body);
      expect(text).toContain('Has internal chatter');
      expect(text).not.toMatch(
        /INTERNAL-ONLY|difficult|Carol|Alice|Bob|Dave|@example\.com|isPublic|projectId|workspace/i,
      );
    }
  });

  it('keeps public update notes of an item hidden until the item itself is public', async () => {
    const item = await make({ title: 'Not published yet', isPublic: false });
    await note(item.id, 'A note for later');
    expect(JSON.stringify((await roadmap()).body)).not.toMatch(
      /Not published yet|A note for later/,
    );
    expect((await request(app).get(`${base()}/feedback/${item.id}`)).status).toBe(404);

    await actAs(app, dave).patch(`/api/feedback/${item.id}`).send({ isPublic: true });
    expect(JSON.stringify((await roadmap()).body)).toContain('A note for later');
  });

  it('returns scripts as harmless JSON text, never as a web page', async () => {
    await make({ title: '<script>alert(1)</script>' });
    const res = await roadmap();
    expect(res.headers['content-type']).toMatch(/application\/json/);
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(titlesIn(res, 'PLANNED')).toEqual(['<script>alert(1)</script>']);
  });
});

describe('one public item (what a roadmap card links to)', () => {
  it('returns the item with ALL its updates, newest first, and whether THIS visitor voted', async () => {
    const item = await make({ title: 'Detailed' });
    for (let i = 1; i <= 5; i++)
      await note(item.id, `update ${i}`, new Date(`2026-05-0${i}T00:00:00Z`));
    await request(app).put(`${base()}/feedback/${item.id}/vote`).set('X-Voter-Id', voterId(1));

    const voter = await request(app)
      .get(`${base()}/feedback/${item.id}`)
      .set('X-Voter-Id', voterId(1));
    const stranger = await request(app)
      .get(`${base()}/feedback/${item.id}`)
      .set('X-Voter-Id', voterId(2));
    const anonymous = await request(app).get(`${base()}/feedback/${item.id}`);
    expect(voter.status).toBe(200);
    expect(voter.body.item.updates.map((u: { body: string }) => u.body)).toEqual([
      'update 5',
      'update 4',
      'update 3',
      'update 2',
      'update 1',
    ]);
    expect(voter.body.item).toMatchObject({ title: 'Detailed', voteCount: 1, hasVoted: true });
    expect(stranger.body.item.hasVoted).toBe(false);
    expect(anonymous.body.item.hasVoted).toBe(false);
    expect(voter.headers['cache-control']).toBeUndefined(); // voter-specific: must not be shared
  });

  it('answers private, archived, other-project, missing and malformed ids with the SAME 404', async () => {
    const privateItem = await make({ isPublic: false });
    const archived = await make({ archivedAt: new Date() });
    const other = (
      await actAs(app, alice).post(`/api/workspaces/${wa}/projects`).send({ name: 'Other' })
    ).body.project;
    const foreign = await make({ projectId: other.id });
    const results: string[] = [];
    for (const id of [privateItem.id, archived.id, foreign.id, crypto.randomUUID(), 'not-a-uuid']) {
      const res = await request(app).get(`${base()}/feedback/${id}`);
      expect(res.status).toBe(404);
      results.push(JSON.stringify(res.body));
    }
    expect(new Set(results).size).toBe(2); // "Feedback not found" for real ids, plain "not found" for a malformed one
    expect(results.slice(0, 4).every((r) => r === results[0])).toBe(true);
  });

  it('is invisible while the public board is switched off', async () => {
    const item = await make({});
    await actAs(app, alice).patch(`/api/projects/${pa}`).send({ roadmapPublic: false });
    expect((await request(app).get(`${base()}/feedback/${item.id}`)).status).toBe(404);
  });
});

describe('the team changes what customers see (dashboard and public API together)', () => {
  it('follows publishing, status changes, hiding and archiving', async () => {
    const item = await make({
      title: 'Customers want this',
      isPublic: false,
      status: 'UNDER_REVIEW',
    });
    const D = actAs(app, dave);
    const everything = async () =>
      (await roadmap()).body.columns.flatMap((c: { items: { title: string }[] }) =>
        c.items.map((i) => i.title),
      );

    expect(await everything()).toEqual([]);
    await D.patch(`/api/feedback/${item.id}`).send({ isPublic: true });
    expect(await everything()).toEqual([]); // public, but "under review" is not a roadmap status
    await D.patch(`/api/feedback/${item.id}`).send({ status: 'PLANNED' });
    expect(titlesIn(await roadmap(), 'PLANNED')).toEqual(['Customers want this']);
    await D.patch(`/api/feedback/${item.id}`).send({ status: 'IN_PROGRESS' });
    expect([
      titlesIn(await roadmap(), 'PLANNED'),
      titlesIn(await roadmap(), 'IN_PROGRESS'),
    ]).toEqual([[], ['Customers want this']]);
    await D.patch(`/api/feedback/${item.id}`).send({ status: 'COMPLETED' });
    expect(titlesIn(await roadmap(), 'COMPLETED')).toEqual(['Customers want this']);
    await D.post(`/api/feedback/${item.id}/archive`);
    expect(await everything()).toEqual([]);
    await D.post(`/api/feedback/${item.id}/unarchive`);
    expect(await everything()).toEqual(['Customers want this']);
    await D.patch(`/api/feedback/${item.id}`).send({ isPublic: false });
    expect(await everything()).toEqual([]);
  });
});
