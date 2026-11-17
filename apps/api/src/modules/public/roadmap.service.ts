import type { FeedbackStatus, FeedbackType, PrismaClient } from '../../generated/prisma/client.js';
import { notFound } from '../../lib/httpError.js';
import { MAX_PUBLIC_UPDATES_PER_FEEDBACK } from '../feedback/update.service.js';

/** The roadmap shows what is coming and what is done. "Under review" and "Declined" stay off it. */
export const ROADMAP_STATUSES = [
  'PLANNED',
  'IN_PROGRESS',
  'COMPLETED',
] as const satisfies readonly FeedbackStatus[];

export const MAX_ITEMS_PER_COLUMN = 50;
const LATEST_UPDATES_ON_ROADMAP = 3;

export type PublicUpdate = { id: string; body: string; createdAt: Date };

export type RoadmapItem = {
  id: string;
  type: FeedbackType;
  title: string;
  description: string;
  status: FeedbackStatus;
  voteCount: number;
  createdAt: Date;
  updatedAt: Date;
  updates: PublicUpdate[];
};

/** Only these fields can ever reach customers. No comments, no authors, no emails, no internals. */
function itemSelect(updatesToTake: number) {
  return {
    id: true,
    type: true,
    title: true,
    description: true,
    status: true,
    createdAt: true,
    updatedAt: true,
    _count: { select: { votes: true } },
    roadmapUpdates: {
      orderBy: [{ createdAt: 'desc' as const }, { id: 'asc' as const }],
      take: updatesToTake,
      select: { id: true, body: true, createdAt: true },
    },
  };
}

type Row = {
  id: string;
  type: FeedbackType;
  title: string;
  description: string;
  status: FeedbackStatus;
  createdAt: Date;
  updatedAt: Date;
  _count: { votes: number };
  roadmapUpdates: PublicUpdate[];
};

function toRoadmapItem(row: Row): RoadmapItem {
  return {
    id: row.id,
    type: row.type,
    title: row.title,
    description: row.description,
    status: row.status,
    voteCount: row._count.votes,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    updates: row.roadmapUpdates,
  };
}

/** Items grouped into columns by status, built only from items the team marked public. */
export async function getRoadmap(prisma: PrismaClient, projectId: string) {
  const project = await prisma.project.findUniqueOrThrow({
    where: { id: projectId },
    select: { name: true },
  });

  const columns = await Promise.all(
    ROADMAP_STATUSES.map(async (status) => {
      const where = { projectId, isPublic: true, archivedAt: null, status };
      const [total, rows] = await prisma.$transaction([
        prisma.feedback.count({ where }),
        prisma.feedback.findMany({
          where,
          // Planned and in-progress: most wanted first. Completed: most recently touched first.
          orderBy:
            status === 'COMPLETED'
              ? [{ updatedAt: 'desc' as const }, { id: 'asc' as const }]
              : [
                  { votes: { _count: 'desc' as const } },
                  { createdAt: 'desc' as const },
                  { id: 'asc' as const },
                ],
          take: MAX_ITEMS_PER_COLUMN,
          select: itemSelect(LATEST_UPDATES_ON_ROADMAP),
        }),
      ]);
      return { status, total, hasMore: total > rows.length, items: rows.map(toRoadmapItem) };
    }),
  );

  return { project: { name: project.name }, columns };
}

/** One public item with ALL its updates: the page a roadmap card links to. */
export async function getPublicItem(
  prisma: PrismaClient,
  projectId: string,
  feedbackId: string,
  voterHash: string | undefined,
) {
  const row = await prisma.feedback.findFirst({
    where: { id: feedbackId, projectId, isPublic: true, archivedAt: null },
    select: itemSelect(MAX_PUBLIC_UPDATES_PER_FEEDBACK),
  });
  if (!row) throw notFound('Feedback not found');

  let hasVoted = false;
  if (voterHash) {
    const vote = await prisma.vote.findUnique({
      where: { feedbackId_voterKey: { feedbackId, voterKey: voterHash } },
      select: { id: true },
    });
    hasVoted = vote !== null;
  }
  return { ...toRoadmapItem(row), hasVoted };
}
