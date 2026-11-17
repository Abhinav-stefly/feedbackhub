import type { PrismaClient } from '../../generated/prisma/client.js';
import { HttpError, notFound } from '../../lib/httpError.js';
import { getFeedbackAccess } from './feedback.access.js';

/** A public update is reachable only through the feedback item it belongs to (membership rule). */
export async function getUpdateAccess(prisma: PrismaClient, userId: string, updateId: string) {
  const update = await prisma.roadmapUpdate.findUnique({
    where: { id: updateId },
    select: { id: true, feedbackId: true },
  });
  if (!update) throw notFound('Update not found');
  try {
    const access = await getFeedbackAccess(prisma, userId, update.feedbackId);
    return { update, role: access.role, projectArchived: access.projectArchived };
  } catch (err) {
    // Outsiders get the same 404 as "does not exist"; any OTHER failure stays a real error.
    if (err instanceof HttpError && err.status === 404) throw notFound('Update not found');
    throw err;
  }
}
