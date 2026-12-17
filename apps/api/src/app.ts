import path from 'node:path';
import cookieParser from 'cookie-parser';
import cors from 'cors';
import express, { type Express, type Request } from 'express';
import helmet from 'helmet';
import { pinoHttp } from 'pino-http';
import type { PrismaClient } from './generated/prisma/client.js';
import { HttpError } from './lib/httpError.js';
import { logger } from './lib/logger.js';
import { errorHandler, notFoundHandler } from './middleware/errorHandler.js';
import { createAuthRouter } from './modules/auth/auth.routes.js';
import { createCommentsRouter } from './modules/feedback/comment.routes.js';
import { createFeedbackRouter } from './modules/feedback/feedback.routes.js';
import { createUpdatesRouter } from './modules/feedback/update.routes.js';
import { createProjectsRouter } from './modules/projects/project.routes.js';
import { createPublicRouter } from './modules/public/public.routes.js';
import { createWorkspacesRouter } from './modules/workspaces/workspaces.routes.js';

export interface PublicLimits {
  submit: { windowMs: number; limit: number };
  vote: { windowMs: number; limit: number };
  read: { windowMs: number; limit: number };
  /** Most feedback items one project accepts in 24 hours, from everyone combined. */
  dailySubmissionCapPerProject: number;
}

export interface StaticDirs {
  /** Folder of the built dashboard (contains index.html). */
  web?: string | undefined;
  /** Folder of the built widget (contains widget.js). */
  widget?: string | undefined;
}

export interface AppConfig {
  /** The one website allowed to use cookie-authenticated routes, e.g. http://localhost:5173 */
  webOrigin: string;
  /** Mark cookies HTTPS-only. True in production. */
  secureCookies: boolean;
  /** Override the login/register rate limit (tests use this). */
  authRateLimit?: { windowMs: number; limit: number };
  /** Override the public widget API limits (tests use this). */
  publicLimits?: Partial<PublicLimits>;
  /** Built files this server should ALSO serve (production: the dashboard and the widget). */
  staticDirs?: StaticDirs;
  /** How many proxies are in front of this server. Decides which IP the rate limits see. */
  trustProxyHops?: number;
  /** Temporary diagnostic: add the client IP the server sees to each log line. */
  logClientIp?: boolean;
}

/**
 * Things the app needs from the outside world. We PASS THEM IN instead of importing
 * them, so tests can supply fakes or a differently-configured copy.
 */
export interface AppDependencies {
  checkDatabase: () => Promise<void>;
  prisma: PrismaClient;
  config: AppConfig;
}

/**
 * In production this one server also hosts the website: the widget file, the dashboard's files,
 * and (for deep links like /app/projects/123) the dashboard's index.html. Registered AFTER every
 * API route, so API paths always win, and unknown /api/... paths still get a JSON 404.
 */
function mountStaticSites(app: Express, dirs: StaticDirs | undefined): void {
  if (dirs?.widget) {
    const widgetDir = path.resolve(dirs.widget);
    for (const file of ['widget.js', 'widget.js.map']) {
      app.get(`/${file}`, (_req, res, next) => {
        // The widget is loaded by OTHER people's websites. Helmet normally forbids that
        // ("same-origin"), so this one file opts out of the protection.
        res.set({
          'Cross-Origin-Resource-Policy': 'cross-origin',
          'Access-Control-Allow-Origin': '*',
          'Cache-Control': 'public, max-age=300',
        });
        res.sendFile(path.join(widgetDir, file), (error) => {
          if (error && !res.headersSent) next();
        });
      });
    }
  }

  if (dirs?.web) {
    const webDir = path.resolve(dirs.web);
    app.use(
      express.static(webDir, {
        index: false, // index.html is served by the fallback below, with its own cache rule
        setHeaders(res, filePath) {
          // Built files in /assets have a content hash in their name, so they can be cached forever.
          if (filePath.includes(`${path.sep}assets${path.sep}`)) {
            res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
          }
        },
      }),
    );
    app.use((req, res, next) => {
      if (req.method !== 'GET' || req.path.startsWith('/api/') || !req.accepts('html')) {
        next();
        return;
      }
      res.set('Cache-Control', 'no-cache'); // always re-check, so a new deploy shows up immediately
      res.sendFile(path.join(webDir, 'index.html'), (error) => {
        if (error && !res.headersSent) next();
      });
    });
  }
}

/**
 * Builds the Express app WITHOUT starting a server. Keeping "build" separate
 * from "listen" lets tests call the app directly (no real network port needed).
 */
export function createApp(deps: AppDependencies) {
  const { prisma, config } = deps;
  const app = express();

  // Hosting platforms put a proxy in front of us. This tells Express how many to trust,
  // so req.ip (used by the rate limits) is the visitor's address, not the proxy's.
  app.set('trust proxy', config.trustProxyHops ?? 1);
  app.disable('x-powered-by');

  app.use(
    pinoHttp({
      logger,
      ...(config.logClientIp
        ? { customProps: (req: unknown) => ({ clientIp: (req as Request).ip }) }
        : {}),
    }),
  );
  app.use(
    helmet({
      contentSecurityPolicy: {
        useDefaults: true,
        directives: {
          // The dashboard sets a few inline style attributes (like chart bar widths).
          'style-src': ["'self'", "'unsafe-inline'"],
          // Only meaningful (and safe) on HTTPS, which is what production uses.
          'upgrade-insecure-requests': config.secureCookies ? [] : null,
        },
      },
    }),
  );

  // PUBLIC routes come BEFORE the cookie and JSON middleware below: they have their own
  // tiny body limit and must never touch cookies.
  app.use('/api/public', createPublicRouter({ prisma, config }));

  app.use(express.json({ limit: '100kb' })); // reject oversized bodies early
  app.use(cookieParser());

  // Liveness: "is the process running?" Never touches the database.
  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok' });
  });

  // Readiness: "can it actually serve requests?" Includes the database.
  app.get('/api/health/ready', async (req, res) => {
    try {
      await deps.checkDatabase();
    } catch (err) {
      req.log.warn({ err }, 'Readiness check failed');
      throw new HttpError(503, 'DATABASE_UNAVAILABLE', 'Database is unavailable');
    }
    res.json({ status: 'ok', database: 'up' });
  });

  // Cookie-based routes: only our own web app may call these from a browser.
  const dashboardCors = cors({ origin: config.webOrigin, credentials: true });
  app.use('/api/auth', dashboardCors, createAuthRouter({ prisma, config }));
  app.use('/api/workspaces', dashboardCors, createWorkspacesRouter({ prisma, config }));
  app.use('/api/projects', dashboardCors, createProjectsRouter({ prisma, config }));
  app.use('/api/feedback', dashboardCors, createFeedbackRouter({ prisma, config }));
  app.use('/api/comments', dashboardCors, createCommentsRouter({ prisma, config }));
  app.use('/api/updates', dashboardCors, createUpdatesRouter({ prisma, config }));

  mountStaticSites(app, config.staticDirs);

  app.use(notFoundHandler);
  app.use(errorHandler); // must be registered LAST

  return app;
}
