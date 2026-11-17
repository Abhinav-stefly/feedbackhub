import type { FeedbackStatus, FeedbackType, PrismaClient } from '../../generated/prisma/client.js';

const DAY_MS = 24 * 60 * 60 * 1000;
const STATUSES: FeedbackStatus[] = [
  'UNDER_REVIEW',
  'PLANNED',
  'IN_PROGRESS',
  'COMPLETED',
  'DECLINED',
];
const TYPES: FeedbackType[] = ['BUG', 'FEATURE', 'OTHER'];
const TOP_VOTED = 5;
const RECENT_ACTIVITY = 10;

/** Midnight (00:00 UTC) at the start of the given moment's UTC day. */
export function startOfUtcDay(moment: Date): Date {
  return new Date(Date.UTC(moment.getUTCFullYear(), moment.getUTCMonth(), moment.getUTCDate()));
}

const dayKey = (moment: Date) => moment.toISOString().slice(0, 10); // "2026-11-14"

export type ActivityEvent = {
  kind: 'feedback' | 'comment' | 'update';
  at: Date;
  feedbackId: string;
  feedbackTitle: string;
  /** Who did it (comments only). Feedback and public updates have no named actor. */
  actor: string | null;
};

/**
 * Every number here comes from a real database query. All dates are UTC calendar days.
 *   "received"  counts everything ever submitted, archived or not (it is history).
 *   everything else (by status, by type, votes, top voted, public) counts ACTIVE items only.
 */
export async function getAnalytics(
  prisma: PrismaClient,
  projectId: string,
  days: number,
  now: Date = new Date(),
) {
  const today = startOfUtcDay(now);
  const tomorrow = new Date(today.getTime() + DAY_MS);
  const rangeStart = new Date(today.getTime() - (days - 1) * DAY_MS);
  const sevenDaysStart = new Date(today.getTime() - 6 * DAY_MS); // today + the 6 days before it
  const thirtyDaysStart = new Date(today.getTime() - 29 * DAY_MS);
  const active = { projectId, archivedAt: null };

  const [
    received,
    archived,
    publicCount,
    statusRows,
    typeRows,
    votes,
    receivedLast7Days,
    receivedLast30Days,
    topRows,
    dayRows,
    recentFeedback,
    recentComments,
    recentUpdates,
  ] = await Promise.all([
    prisma.feedback.count({ where: { projectId } }),
    prisma.feedback.count({ where: { projectId, archivedAt: { not: null } } }),
    prisma.feedback.count({ where: { ...active, isPublic: true } }),
    prisma.feedback.groupBy({ by: ['status'], where: active, _count: { _all: true } }),
    prisma.feedback.groupBy({ by: ['type'], where: active, _count: { _all: true } }),
    prisma.vote.count({ where: { feedback: active } }),
    prisma.feedback.count({ where: { projectId, createdAt: { gte: sevenDaysStart } } }),
    prisma.feedback.count({ where: { projectId, createdAt: { gte: thirtyDaysStart } } }),
    prisma.feedback.findMany({
      where: { ...active, type: 'FEATURE', votes: { some: {} } },
      orderBy: [{ votes: { _count: 'desc' } }, { createdAt: 'desc' }, { id: 'asc' }],
      take: TOP_VOTED,
      select: { id: true, title: true, status: true, _count: { select: { votes: true } } },
    }),
    // Group by UTC day in the database. to_char returns TEXT, so no time-zone conversion can
    // shift a row onto the wrong day; CAST(... AS timestamp) ignores the "Z" the same way.
    prisma.$queryRaw<{ day: string; count: number }[]>`
      SELECT to_char(date_trunc('day', "createdAt"), 'YYYY-MM-DD') AS day, count(*)::int AS count
      FROM "Feedback"
      WHERE "projectId" = ${projectId}::uuid
        AND "createdAt" >= CAST(${rangeStart.toISOString()} AS timestamp)
        AND "createdAt" <  CAST(${tomorrow.toISOString()} AS timestamp)
      GROUP BY 1
      ORDER BY 1`,
    prisma.feedback.findMany({
      where: { projectId },
      orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
      take: RECENT_ACTIVITY,
      select: { id: true, title: true, createdAt: true },
    }),
    prisma.comment.findMany({
      where: { feedback: { projectId } },
      orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
      take: RECENT_ACTIVITY,
      select: {
        createdAt: true,
        author: { select: { name: true } },
        feedback: { select: { id: true, title: true } },
      },
    }),
    prisma.roadmapUpdate.findMany({
      where: { feedback: { projectId } },
      orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
      take: RECENT_ACTIVITY,
      select: { createdAt: true, feedback: { select: { id: true, title: true } } },
    }),
  ]);

  // ---- shape the raw numbers: every status/type present (zero when none), every day present ----
  const statusCounts = new Map(statusRows.map((row) => [row.status, row._count._all]));
  const typeCounts = new Map(typeRows.map((row) => [row.type, row._count._all]));
  const dayCounts = new Map(dayRows.map((row) => [row.day, row.count]));

  const overTime = Array.from({ length: days }, (_, index) => {
    const date = dayKey(new Date(rangeStart.getTime() + index * DAY_MS));
    return { date, count: dayCounts.get(date) ?? 0 };
  });

  const recentActivity: ActivityEvent[] = [
    ...recentFeedback.map((row) => ({
      kind: 'feedback' as const,
      at: row.createdAt,
      feedbackId: row.id,
      feedbackTitle: row.title,
      actor: null,
    })),
    ...recentComments.map((row) => ({
      kind: 'comment' as const,
      at: row.createdAt,
      feedbackId: row.feedback.id,
      feedbackTitle: row.feedback.title,
      actor: row.author.name,
    })),
    ...recentUpdates.map((row) => ({
      kind: 'update' as const,
      at: row.createdAt,
      feedbackId: row.feedback.id,
      feedbackTitle: row.feedback.title,
      actor: null,
    })),
  ]
    .sort((a, b) => b.at.getTime() - a.at.getTime() || a.kind.localeCompare(b.kind))
    .slice(0, RECENT_ACTIVITY);

  return {
    range: { days, from: dayKey(rangeStart), to: dayKey(today) },
    totals: {
      received,
      active: received - archived,
      archived,
      public: publicCount,
      votes,
      receivedLast7Days,
      receivedLast30Days,
    },
    byStatus: Object.fromEntries(STATUSES.map((s) => [s, statusCounts.get(s) ?? 0])) as Record<
      FeedbackStatus,
      number
    >,
    byType: Object.fromEntries(TYPES.map((t) => [t, typeCounts.get(t) ?? 0])) as Record<
      FeedbackType,
      number
    >,
    topVoted: topRows.map((row) => ({
      id: row.id,
      title: row.title,
      status: row.status,
      voteCount: row._count.votes,
    })),
    overTime,
    recentActivity,
  };
}
