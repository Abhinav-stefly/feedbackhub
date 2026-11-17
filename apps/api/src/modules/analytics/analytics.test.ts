import { PrismaPg } from '@prisma/adapter-pg';
import request from 'supertest';
import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest';
import { env } from '../../config/env.js';
import { PrismaClient } from '../../generated/prisma/client.js';
import { prisma } from '../../lib/prisma.js';
import { actAs, buildApp, resetDatabase, signUp, type Actor } from '../../test/helpers.js';
import { getAnalytics, startOfUtcDay } from './analytics.service.js';

const app = buildApp();
let alice: Actor, bob: Actor, carol: Actor;
let wa: string, pa: string, pOther: string;

// A fixed "now" makes every date calculation deterministic: Saturday 14 Nov 2026, 10:00 UTC.
const NOW = new Date('2026-11-14T10:00:00.000Z');
const at = (iso: string) => new Date(iso);

type Seed = Partial<{
  title: string;
  type: 'BUG' | 'FEATURE' | 'OTHER';
  status: 'UNDER_REVIEW' | 'PLANNED' | 'IN_PROGRESS' | 'COMPLETED' | 'DECLINED';
  isPublic: boolean;
  archivedAt: Date | null;
  createdAt: Date;
  projectId: string;
}>;

const make = (over: Seed = {}) =>
  prisma.feedback.create({
    data: {
      projectId: pa,
      type: 'FEATURE',
      title: 'Some idea',
      description: 'A description that is long enough.',
      createdAt: at('2026-11-13T12:00:00.000Z'),
      ...over,
    },
  });

const votes = (feedbackId: string, count: number) =>
  prisma.vote.createMany({
    data: Array.from({ length: count }, (_, i) => ({ feedbackId, voterKey: `${feedbackId}-${i}` })),
  });

const stats = (days = 7, project = pa) => getAnalytics(prisma, project, days, NOW);

beforeEach(async () => {
  await resetDatabase();
  [alice, bob, carol] = (await Promise.all([
    signUp(app, 'alice@example.com', 'Alice'),
    signUp(app, 'bob@example.com', 'Bob'),
    signUp(app, 'carol@example.com', 'Carol'),
  ])) as [Actor, Actor, Actor];
  const A = actAs(app, alice);
  wa = (await A.post('/api/workspaces').send({ name: 'Workspace A' })).body.workspace.id;
  pa = (await A.post(`/api/workspaces/${wa}/projects`).send({ name: 'Web' })).body.project.id;
  pOther = (await A.post(`/api/workspaces/${wa}/projects`).send({ name: 'Other project' })).body
    .project.id;
  await A.post(`/api/workspaces/${wa}/members`).send({ email: carol.user.email, role: 'MEMBER' });
  await actAs(app, bob).post('/api/workspaces').send({ name: 'Workspace B' });
});
afterAll(async () => {
  await prisma.$disconnect();
});

describe('feedback over time (the day-by-day chart)', () => {
  it('returns exactly one entry per day, oldest first, with zeros for quiet days', async () => {
    await make({ createdAt: at('2026-11-10T08:00:00.000Z') });
    const result = await stats(7);
    expect(result.range).toEqual({ days: 7, from: '2026-11-08', to: '2026-11-14' });
    expect(result.overTime).toEqual([
      { date: '2026-11-08', count: 0 },
      { date: '2026-11-09', count: 0 },
      { date: '2026-11-10', count: 1 },
      { date: '2026-11-11', count: 0 },
      { date: '2026-11-12', count: 0 },
      { date: '2026-11-13', count: 0 },
      { date: '2026-11-14', count: 0 },
    ]);
  });

  it('puts items on the right UTC day at the exact midnight boundaries', async () => {
    await make({ createdAt: at('2026-11-11T23:59:59.999Z') }); // last millisecond of the 11th
    await make({ createdAt: at('2026-11-12T00:00:00.000Z') }); // first millisecond of the 12th
    await make({ createdAt: at('2026-11-12T00:00:00.001Z') });
    await make({ createdAt: at('2026-11-14T09:59:00.000Z') }); // today, before "now"
    const byDay = Object.fromEntries((await stats(7)).overTime.map((d) => [d.date, d.count]));
    expect(byDay['2026-11-11']).toBe(1);
    expect(byDay['2026-11-12']).toBe(2);
    expect(byDay['2026-11-14']).toBe(1);
  });

  it('includes the first instant of the range, and excludes everything before and after it', async () => {
    await make({ createdAt: at('2026-11-07T23:59:59.999Z') }); // one millisecond too early
    await make({ createdAt: at('2026-11-08T00:00:00.000Z') }); // first instant of the range
    await make({ createdAt: at('2026-11-15T00:00:00.000Z') }); // tomorrow: not in the chart
    const { overTime } = await stats(7);
    expect(overTime.map((d) => d.count)).toEqual([1, 0, 0, 0, 0, 0, 0]);
    expect(overTime.reduce((sum, d) => sum + d.count, 0)).toBe(1);
  });

  it('counts archived items too (the chart shows what was RECEIVED)', async () => {
    await make({
      createdAt: at('2026-11-13T10:00:00.000Z'),
      archivedAt: at('2026-11-14T00:00:00.000Z'),
    });
    expect((await stats(7)).overTime.find((d) => d.date === '2026-11-13')?.count).toBe(1);
  });

  it('covers a longer range when asked', async () => {
    const { overTime, range } = await stats(30);
    expect(overTime).toHaveLength(30);
    expect(range).toEqual({ days: 30, from: '2026-10-16', to: '2026-11-14' });
  });
});

describe('totals', () => {
  it('separates received (all time), active, archived and public correctly', async () => {
    await make({ isPublic: true });
    await make({ isPublic: true, archivedAt: new Date() }); // archived: not "public" any more
    await make({});
    await make({ archivedAt: new Date() });
    const { totals } = await stats();
    expect(totals).toMatchObject({ received: 4, active: 2, archived: 2, public: 1 });
  });

  it('counts votes on ACTIVE items only', async () => {
    const live = await make({});
    const gone = await make({ archivedAt: new Date() });
    await votes(live.id, 3);
    await votes(gone.id, 5);
    expect((await stats()).totals.votes).toBe(3);
  });

  it('counts "received in the last 7 / 30 days" by calendar day', async () => {
    await make({ createdAt: at('2026-11-07T23:59:59.999Z') }); // just before the 7-day window
    await make({ createdAt: at('2026-11-08T00:00:00.000Z') }); // first instant of it
    await make({ createdAt: at('2026-10-15T23:59:59.999Z') }); // just before the 30-day window
    await make({ createdAt: at('2026-10-16T00:00:00.000Z') }); // first instant of it
    const { totals } = await stats();
    expect(totals.receivedLast7Days).toBe(1);
    expect(totals.receivedLast30Days).toBe(3); // Nov 8, Nov 7, Oct 16
    expect(totals.received).toBe(4);
  });
});

describe('breakdowns', () => {
  it('counts ACTIVE items per status, with a zero for every status that has none', async () => {
    await make({ status: 'PLANNED' });
    await make({ status: 'PLANNED' });
    await make({ status: 'COMPLETED' });
    await make({ status: 'PLANNED', archivedAt: new Date() }); // archived: not counted
    expect((await stats()).byStatus).toEqual({
      UNDER_REVIEW: 0,
      PLANNED: 2,
      IN_PROGRESS: 0,
      COMPLETED: 1,
      DECLINED: 0,
    });
  });

  it('counts ACTIVE items per type', async () => {
    await make({ type: 'BUG' });
    await make({ type: 'BUG' });
    await make({ type: 'FEATURE' });
    await make({ type: 'OTHER', archivedAt: new Date() });
    expect((await stats()).byType).toEqual({ BUG: 2, FEATURE: 1, OTHER: 0 });
  });

  it('adds up: both breakdowns sum to the active total, the chart sums to what arrived in range', async () => {
    for (const status of [
      'UNDER_REVIEW',
      'PLANNED',
      'IN_PROGRESS',
      'COMPLETED',
      'DECLINED',
    ] as const) {
      await make({
        status,
        type: status === 'PLANNED' ? 'BUG' : 'FEATURE',
        createdAt: at('2026-11-12T12:00:00.000Z'),
      });
    }
    await make({ archivedAt: new Date(), createdAt: at('2026-11-13T12:00:00.000Z') });
    const result = await stats();
    const sum = (o: Record<string, number>) => Object.values(o).reduce((a, b) => a + b, 0);
    expect(sum(result.byStatus)).toBe(result.totals.active);
    expect(sum(result.byType)).toBe(result.totals.active);
    expect(result.overTime.reduce((s, d) => s + d.count, 0)).toBe(result.totals.received);
  });
});

describe('most-voted feature requests', () => {
  it('lists FEATURE requests with at least one vote, most votes first, at most five', async () => {
    const titles = ['F1', 'F2', 'F3', 'F4', 'F5', 'F6', 'F7'];
    for (const [i, title] of titles.entries()) {
      const item = await make({ title, createdAt: at(`2026-11-0${i + 1}T12:00:00.000Z`) });
      await votes(item.id, i + 1); // F7 has 7 votes ... F1 has 1
    }
    const top = (await stats()).topVoted;
    expect(top.map((t) => [t.title, t.voteCount])).toEqual([
      ['F7', 7],
      ['F6', 6],
      ['F5', 5],
      ['F4', 4],
      ['F3', 3],
    ]);
  });

  it('ignores bugs, archived items, and items nobody voted for', async () => {
    const bug = await make({ title: 'A bug', type: 'BUG' });
    const archived = await make({ title: 'Archived feature', archivedAt: new Date() });
    await make({ title: 'Unloved feature' });
    const good = await make({ title: 'Good feature' });
    await votes(bug.id, 9);
    await votes(archived.id, 9);
    await votes(good.id, 1);
    expect((await stats()).topVoted.map((t) => t.title)).toEqual(['Good feature']);
  });

  it('breaks ties by newest first, and reports status', async () => {
    const older = await make({
      title: 'Older',
      createdAt: at('2026-11-01T12:00:00.000Z'),
      status: 'PLANNED',
    });
    const newer = await make({ title: 'Newer', createdAt: at('2026-11-02T12:00:00.000Z') });
    await votes(older.id, 2);
    await votes(newer.id, 2);
    const top = (await stats()).topVoted;
    expect(top.map((t) => t.title)).toEqual(['Newer', 'Older']);
    expect(top[1]).toMatchObject({ status: 'PLANNED', voteCount: 2 });
  });
});

describe('recent activity', () => {
  it('merges new feedback, comments and public updates, newest first, naming only comment authors', async () => {
    const item = await make({ title: 'The item', createdAt: at('2026-11-10T09:00:00.000Z') });
    await prisma.comment.create({
      data: {
        feedbackId: item.id,
        authorId: carol.user.id,
        body: 'secret words',
        createdAt: at('2026-11-12T09:00:00.000Z'),
      },
    });
    await prisma.roadmapUpdate.create({
      data: {
        feedbackId: item.id,
        body: 'Shipping soon',
        createdAt: at('2026-11-13T09:00:00.000Z'),
      },
    });
    const { recentActivity } = await stats();
    expect(recentActivity.map((e) => [e.kind, e.actor, e.feedbackTitle])).toEqual([
      ['update', null, 'The item'],
      ['comment', 'Carol', 'The item'],
      ['feedback', null, 'The item'],
    ]);
    expect(JSON.stringify(recentActivity)).not.toMatch(/secret words|Shipping soon|@example\.com/); // titles and names only
  });

  it('keeps only the 10 most recent events across all three kinds', async () => {
    const item = await make({ title: 'Busy', createdAt: at('2026-11-01T00:00:00.000Z') });
    for (let i = 1; i <= 8; i++) {
      await prisma.comment.create({
        data: {
          feedbackId: item.id,
          authorId: alice.user.id,
          body: `c${i}`,
          createdAt: at(`2026-11-0${i}T12:00:00.000Z`),
        },
      });
    }
    for (let i = 1; i <= 4; i++) {
      await prisma.roadmapUpdate.create({
        data: { feedbackId: item.id, body: `u${i}`, createdAt: at(`2026-11-1${i}T12:00:00.000Z`) },
      });
    }
    const { recentActivity } = await stats();
    expect(recentActivity).toHaveLength(10);
    expect(recentActivity[0]?.kind).toBe('update');
    const times = recentActivity.map((e) => e.at.getTime());
    expect([...times].sort((a, b) => b - a)).toEqual(times); // strictly newest first
    expect(recentActivity.some((e) => e.kind === 'feedback')).toBe(false); // the oldest event fell off
  });
});

describe('isolation and the empty case', () => {
  it("never counts another project's data, anywhere", async () => {
    const mine = await make({ title: 'Mine' });
    await votes(mine.id, 1);
    const theirs = await make({
      title: 'Theirs',
      projectId: pOther,
      status: 'PLANNED',
      isPublic: true,
    });
    await votes(theirs.id, 9);
    await prisma.comment.create({
      data: { feedbackId: theirs.id, authorId: alice.user.id, body: 'x' },
    });
    await prisma.roadmapUpdate.create({ data: { feedbackId: theirs.id, body: 'y' } });

    const result = await stats();
    expect(result.totals).toMatchObject({ received: 1, active: 1, public: 0, votes: 1 });
    expect(result.byStatus.PLANNED).toBe(0);
    expect(result.topVoted.map((t) => t.title)).toEqual(['Mine']);
    expect(JSON.stringify(result)).not.toContain('Theirs');
    expect(result.recentActivity.map((e) => e.feedbackTitle)).toEqual(['Mine']);
  });

  it('returns zeros and empty lists for a project with no feedback', async () => {
    const result = await stats(7);
    expect(result.totals).toEqual({
      received: 0,
      active: 0,
      archived: 0,
      public: 0,
      votes: 0,
      receivedLast7Days: 0,
      receivedLast30Days: 0,
    });
    expect(Object.values(result.byStatus).every((n) => n === 0)).toBe(true);
    expect(Object.values(result.byType).every((n) => n === 0)).toBe(true);
    expect(result.topVoted).toEqual([]);
    expect(result.recentActivity).toEqual([]);
    expect(result.overTime).toHaveLength(7);
    expect(result.overTime.every((d) => d.count === 0)).toBe(true);
  });
});

/**
 * A UTC-only test suite would miss a whole family of bugs (day boundaries shifting when the
 * machine or the database session is in another time zone). So these tests change the time zone
 * of BOTH the Node process and the database session, and demand identical answers.
 */
describe('time zones: the answers must not depend on where the code runs', () => {
  const originalTz = process.env.TZ;
  afterEach(() => {
    if (originalTz === undefined) delete process.env.TZ;
    else process.env.TZ = originalTz;
  });

  /** A database client whose SESSION is set to the given time zone. */
  function clientInTimeZone(zone: string) {
    const url = new URL(env.DATABASE_URL);
    url.searchParams.set('options', `-c timezone=${zone}`);
    return new PrismaClient({ adapter: new PrismaPg({ connectionString: url.toString() }) });
  }

  it.each(['Asia/Kolkata', 'America/Los_Angeles', 'Pacific/Auckland'])(
    'gives the same day-by-day counts in %s as in UTC',
    async (zone) => {
      for (const iso of [
        '2026-11-07T23:59:59.999Z',
        '2026-11-08T00:00:00.000Z',
        '2026-11-11T23:59:59.999Z',
        '2026-11-12T00:00:00.000Z',
        '2026-11-12T00:00:00.001Z',
        '2026-11-14T09:59:00.000Z',
        '2026-11-15T00:00:00.000Z',
      ]) {
        await make({ createdAt: at(iso) });
      }
      process.env.TZ = zone; // the Node process now believes it is in this time zone
      expect(new Date(2026, 10, 14).getTimezoneOffset()).not.toBe(0); // (proof the switch worked)
      const inZone = clientInTimeZone(zone);
      try {
        const rows = await inZone.$queryRaw<
          { tz: string }[]
        >`SELECT current_setting('TimeZone') AS tz`;
        expect(rows[0]?.tz).toBe(zone); // (proof the DATABASE session really is in that zone)

        const result = await getAnalytics(inZone, pa, 7, NOW);
        expect(result.range).toEqual({ days: 7, from: '2026-11-08', to: '2026-11-14' });
        expect(result.overTime).toEqual([
          { date: '2026-11-08', count: 1 },
          { date: '2026-11-09', count: 0 },
          { date: '2026-11-10', count: 0 },
          { date: '2026-11-11', count: 1 },
          { date: '2026-11-12', count: 2 },
          { date: '2026-11-13', count: 0 },
          { date: '2026-11-14', count: 1 },
        ]);
      } finally {
        await inZone.$disconnect();
      }
    },
  );

  it('startOfUtcDay ignores the machine time zone', () => {
    for (const zone of ['Asia/Kolkata', 'America/Los_Angeles', 'Pacific/Auckland']) {
      process.env.TZ = zone;
      expect(startOfUtcDay(at('2026-11-14T23:59:59.999Z')).toISOString()).toBe(
        '2026-11-14T00:00:00.000Z',
      );
      expect(startOfUtcDay(at('2026-11-14T00:00:00.000Z')).toISOString()).toBe(
        '2026-11-14T00:00:00.000Z',
      );
    }
  });
});

describe('startOfUtcDay', () => {
  it("always gives 00:00 UTC of the same UTC day, whatever the machine's time zone", () => {
    expect(startOfUtcDay(at('2026-11-14T23:59:59.999Z')).toISOString()).toBe(
      '2026-11-14T00:00:00.000Z',
    );
    expect(startOfUtcDay(at('2026-11-14T00:00:00.000Z')).toISOString()).toBe(
      '2026-11-14T00:00:00.000Z',
    );
  });
});

describe('GET /api/projects/:id/analytics', () => {
  it('lets every member read it, with real "now" figures', async () => {
    await prisma.feedback.createMany({
      data: [1, 2, 3].map((n) => ({
        projectId: pa,
        type: 'BUG' as const,
        title: `Today ${n}`,
        description: 'Reported just now, long enough.',
      })),
    });
    const res = await actAs(app, carol).get(`/api/projects/${pa}/analytics`);
    expect(res.status).toBe(200);
    expect(res.body.totals).toMatchObject({ received: 3, active: 3, receivedLast7Days: 3 });
    expect(res.body.overTime).toHaveLength(30);
    expect(res.body.overTime.at(-1).count).toBe(3); // today is the last entry
    expect(res.body.byType.BUG).toBe(3);
  });

  it('validates the days parameter', async () => {
    const A = actAs(app, alice);
    expect((await A.get(`/api/projects/${pa}/analytics?days=7`)).body.overTime).toHaveLength(7);
    expect((await A.get(`/api/projects/${pa}/analytics?days=90`)).body.overTime).toHaveLength(90);
    for (const bad of ['6', '91', '0', 'abc', '10.5', '-3']) {
      expect((await A.get(`/api/projects/${pa}/analytics?days=${bad}`)).status, bad).toBe(400);
    }
  });

  it('is invisible to outsiders (same answer as a missing project) and to anonymous visitors', async () => {
    await make({ title: 'Secret numbers' });
    const outsider = await actAs(app, bob).get(`/api/projects/${pa}/analytics`);
    const missing = await actAs(app, bob).get(`/api/projects/${crypto.randomUUID()}/analytics`);
    expect(outsider.status).toBe(404);
    expect(outsider.body).toEqual(missing.body);
    expect(JSON.stringify(outsider.body)).not.toContain('Secret numbers');
    expect((await request(app).get(`/api/projects/${pa}/analytics`)).status).toBe(401);
  });
});
