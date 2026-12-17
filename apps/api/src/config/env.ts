import { z } from 'zod';

/**
 * Environment variables arrive as untrusted strings. We validate them once at
 * startup so a typo fails loudly NOW instead of causing a strange bug later.
 */
const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(0).max(65535).default(4000),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
  // Normalised to just scheme://host:port, so a trailing slash can't break origin checks.
  WEB_ORIGIN: z.url().transform((value) => new URL(value).origin),
  DATABASE_URL: z.string().regex(/^postgres(ql)?:\/\//, 'must start with postgresql://'),

  // ---- production hosting (all optional) ----
  /** Folder with the built dashboard. When set, this server also serves the website. */
  WEB_DIST_DIR: z.string().min(1).optional(),
  /** Folder with the built widget. When set, this server serves /widget.js. */
  WIDGET_DIST_DIR: z.string().min(1).optional(),
  /** How many proxies sit between the internet and this server (hosting platforms usually add 1). */
  TRUST_PROXY_HOPS: z.coerce.number().int().min(0).max(5).default(1),
  /** Temporary diagnostic: log the client IP the server sees. IPs are personal data, so switch it off again. */
  LOG_CLIENT_IP: z
    .enum(['true', 'false'])
    .default('false')
    .transform((value) => value === 'true'),
});

export type Env = z.infer<typeof envSchema>;

export function loadEnv(source: NodeJS.ProcessEnv = process.env): Env {
  const result = envSchema.safeParse(source);
  if (!result.success) {
    // Print which variables are wrong, but never print their values (could be secrets).
    const problems = result.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`);
    throw new Error(`Invalid environment configuration:\n  ${problems.join('\n  ')}`);
  }
  return result.data;
}

export const env = loadEnv();
