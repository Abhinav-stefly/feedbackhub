import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp, type AppConfig, type AppDependencies } from './app.js';

const root = mkdtempSync(path.join(tmpdir(), 'feedbackhub-static-'));
const webDir = path.join(root, 'web');
const widgetDir = path.join(root, 'widget');

beforeAll(() => {
  mkdirSync(path.join(webDir, 'assets'), { recursive: true });
  mkdirSync(widgetDir);
  writeFileSync(path.join(webDir, 'index.html'), '<!doctype html><div id="root"></div>');
  writeFileSync(path.join(webDir, 'assets', 'index-abc123.js'), 'console.log("app")');
  writeFileSync(path.join(widgetDir, 'widget.js'), 'var FeedbackHub={};');
});
afterAll(() => rmSync(root, { recursive: true, force: true }));

// These tests never touch the database.
const noDatabase = {} as AppDependencies['prisma'];

function build(config: Partial<AppConfig> = {}) {
  return createApp({
    checkDatabase: async () => {},
    prisma: noDatabase,
    config: {
      webOrigin: 'http://localhost:5173',
      secureCookies: false,
      staticDirs: { web: webDir, widget: widgetDir },
      ...config,
    },
  });
}

describe('serving the dashboard', () => {
  it('serves the home page and deep links with the single-page app', async () => {
    const app = build();
    for (const url of ['/', '/app/projects/123/feedback', '/roadmap/pk_something']) {
      const res = await request(app).get(url).set('Accept', 'text/html');
      expect(res.status, url).toBe(200);
      expect(res.headers['content-type']).toMatch(/text\/html/);
      expect(res.text).toContain('<div id="root">');
      expect(res.headers['cache-control']).toBe('no-cache');
    }
  });

  it('caches built asset files for a year, because their names change when their content does', async () => {
    const res = await request(build()).get('/assets/index-abc123.js');
    expect(res.status).toBe(200);
    expect(res.headers['cache-control']).toBe('public, max-age=31536000, immutable');
  });

  it('never lets the page fallback hide the API: unknown API paths are still a JSON 404', async () => {
    const app = build();
    const get = await request(app).get('/api/nope').set('Accept', 'text/html');
    expect(get.status).toBe(404);
    expect(get.body).toEqual({ error: { code: 'NOT_FOUND', message: 'Route not found' } });

    const post = await request(app).post('/some/page').send({});
    expect(post.status).toBe(404); // only GET requests get the page
    expect(post.body.error.code).toBe('NOT_FOUND');
  });

  it('keeps real API routes working', async () => {
    const res = await request(build()).get('/api/health');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: 'ok' });
  });

  it('cannot be tricked into reading files outside its folder', async () => {
    const res = await request(build())
      .get('/..%2f..%2f..%2fetc%2fpasswd')
      .set('Accept', 'text/html');
    expect(res.text).not.toContain('root:');
  });

  it('serves nothing when no folders are configured (local development)', async () => {
    const app = build({ staticDirs: {} });
    const res = await request(app).get('/').set('Accept', 'text/html');
    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe('NOT_FOUND');
  });
});

describe('serving the widget to other websites', () => {
  it('allows any site to load widget.js as a script', async () => {
    const res = await request(build()).get('/widget.js');
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toMatch(/javascript/);
    expect(res.headers['cross-origin-resource-policy']).toBe('cross-origin'); // not Helmet's "same-origin"
    expect(res.headers['access-control-allow-origin']).toBe('*');
    expect(res.text).toContain('FeedbackHub');
  });

  it('answers a missing widget file with a clean 404', async () => {
    const app = build({ staticDirs: { widget: path.join(root, 'does-not-exist') } });
    const res = await request(app).get('/widget.js');
    expect(res.status).toBe(404);
  });
});

describe('security headers', () => {
  it('sends a Content-Security-Policy that only allows our own scripts', async () => {
    const res = await request(build()).get('/api/health');
    const csp = res.headers['content-security-policy'] ?? '';
    expect(csp).toContain("default-src 'self'");
    expect(csp).toContain("script-src 'self'");
    expect(csp).not.toContain('unsafe-eval');
  });

  it('asks browsers to upgrade to HTTPS only in production mode', async () => {
    const dev = await request(build({ secureCookies: false })).get('/api/health');
    const prod = await request(build({ secureCookies: true })).get('/api/health');
    expect(dev.headers['content-security-policy']).not.toContain('upgrade-insecure-requests');
    expect(prod.headers['content-security-policy']).toContain('upgrade-insecure-requests');
  });
});
