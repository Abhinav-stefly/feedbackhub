import type { PrismaClient } from '../../generated/prisma/client.js';
import { HttpError } from '../../lib/httpError.js';

/** A cap per item keeps the public page (and the database) bounded. */
export const MAX_PUBLIC_UPDATES_PER_FEEDBACK = 50;

export type UpdateView = { id: string; body: string; createdAt: Date };

const updateSelect = { id: true, body: true, createdAt: true } as const;

/** Newest first. */
export function listUpdates(prisma: PrismaClient, feedbackId: string): Promise<UpdateView[]> {
  return prisma.roadmapUpdate.findMany({
    where: { feedbackId },
    select: updateSelect,
    orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
  });
}

export async function addUpdate(
  prisma: PrismaClient,
  feedbackId: string,
  body: string,
): Promise<UpdateView> {
  const count = await prisma.roadmapUpdate.count({ where: { feedbackId } });
  if (count >= MAX_PUBLIC_UPDATES_PER_FEEDBACK) {
    throw new HttpError(
      409,
      'LIMIT_REACHED',
      `An item can have at most ${MAX_PUBLIC_UPDATES_PER_FEEDBACK} public updates`,
    );
  }
  return prisma.roadmapUpdate.create({ data: { feedbackId, body }, select: updateSelect });
}

export async function deleteUpdate(prisma: PrismaClient, updateId: string): Promise<void> {
  await prisma.roadmapUpdate.deleteMany({ where: { id: updateId } });
}
