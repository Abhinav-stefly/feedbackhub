import { existsSync } from 'node:fs';
import path from 'node:path';
import { createApp } from './app.js';
import { env } from './config/env.js';
import { logger } from './lib/logger.js';
import { checkDatabase, prisma } from './lib/prisma.js';

// A wrong folder name would otherwise only show up as a mysterious 404 later: say it loudly now.
for (const [name, dir, file] of [
  ['dashboard', env.WEB_DIST_DIR, 'index.html'],
  ['widget', env.WIDGET_DIST_DIR, 'widget.js'],
] as const) {
  if (dir && !existsSync(path.join(path.resolve(dir), file))) {
    logger.warn(`The ${name} files were not found in ${path.resolve(dir)}. Did the build run?`);
  }
}

const app = createApp({
  checkDatabase,
  prisma,
  config: {
    webOrigin: env.WEB_ORIGIN,
    secureCookies: env.NODE_ENV === 'production',
    staticDirs: { web: env.WEB_DIST_DIR, widget: env.WIDGET_DIST_DIR },
    trustProxyHops: env.TRUST_PROXY_HOPS,
    logClientIp: env.LOG_CLIENT_IP,
  },
});

const server = app.listen(env.PORT, () => {
  logger.info(`API listening on port ${env.PORT} (${env.NODE_ENV})`);
});

// Hosting platforms stop apps with SIGTERM. Finish in-flight requests,
// close the database connections politely, then exit.
function shutdown(signal: string) {
  logger.info(`${signal} received, shutting down`);
  server.close(() => {
    void prisma.$disconnect().finally(() => process.exit(0));
  });
}
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
