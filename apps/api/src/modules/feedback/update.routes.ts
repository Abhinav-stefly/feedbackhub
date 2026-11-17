import { Router } from 'express';
import type { AppConfig } from '../../app.js';
import type { PrismaClient } from '../../generated/prisma/client.js';
import { parseId } from '../../lib/validate.js';
import { createRequireAuth, getUser } from '../../middleware/requireAuth.js';
import { requireTrustedOrigin } from '../../middleware/trustedOrigin.js';
import { assertCan } from '../workspaces/permissions.js';
import { assertProjectActive } from './feedback.service.js';
import { getUpdateAccess } from './update.access.js';
import { deleteUpdate } from './update.service.js';

/** Routes for ONE public update note: /api/updates/:updateId */
export function createUpdatesRouter({
  prisma,
  config,
}: {
  prisma: PrismaClient;
  config: AppConfig;
}) {
  const router = Router();
  router.use(requireTrustedOrigin(config.webOrigin));
  router.use(createRequireAuth(prisma));

  router.delete('/:updateId', async (req, res) => {
    const { update, role, projectArchived } = await getUpdateAccess(
      prisma,
      getUser(req).id,
      parseId(req.params.updateId),
    );
    assertCan(role, 'feedback:publicUpdate');
    assertProjectActive(projectArchived);
    await deleteUpdate(prisma, update.id);
    res.status(204).end();
  });

  return router;
}
