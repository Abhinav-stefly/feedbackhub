import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { vi } from 'vitest';
import { AppRoutes } from '../App';
import { AuthProvider } from '../auth/AuthContext';
import { ToastProvider } from '../components/Toast';

type Body = Record<string, unknown> | undefined;
type Reply = { status?: number; body?: unknown };
type Handler = Reply | ((body: Body) => Reply);

/** Everything the app asked the (fake) server for, so tests can check it. */
export type Call = {
  method: string;
  path: string;
  body: Body;
  credentials: RequestCredentials | undefined;
};

/**
 * Replaces fetch with a fake server. Keys look like "GET /api/workspaces".
 * A route without a query string also matches requests that have one.
 * Anything not listed answers 404, just like the real API would.
 */
export function mockApi(routes: Record<string, Handler>): Call[] {
  const calls: Call[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const path = String(input);
      const method = init?.method ?? 'GET';
      const body = init?.body
        ? (JSON.parse(String(init.body)) as Record<string, unknown>)
        : undefined;
      calls.push({ method, path, body, credentials: init?.credentials });

      const handler = routes[`${method} ${path}`] ?? routes[`${method} ${path.split('?')[0]}`];
      if (!handler) {
        return new Response(
          JSON.stringify({ error: { code: 'NOT_FOUND', message: 'Route not found' } }),
          { status: 404 },
        );
      }
      const reply = typeof handler === 'function' ? handler(body) : handler;
      const status = reply.status ?? 200;
      return new Response(status === 204 ? null : JSON.stringify(reply.body ?? {}), { status });
    }),
  );
  return calls;
}

export function renderApp(path: string) {
  // A fresh cache per test, with no automatic retries, so failures show up immediately.
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[path]}>
        <AuthProvider>
          <ToastProvider>
            <AppRoutes />
          </ToastProvider>
        </AuthProvider>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

// ---- reusable fake data ----
export const USER = {
  id: 'u1',
  email: 'alice@example.com',
  name: 'Alice',
  createdAt: '2026-01-01T00:00:00Z',
};
export const LOGGED_IN: Record<string, Handler> = { 'GET /api/auth/me': { body: { user: USER } } };
export const LOGGED_OUT: Record<string, Handler> = {
  'GET /api/auth/me': {
    status: 401,
    body: { error: { code: 'UNAUTHENTICATED', message: 'Authentication required' } },
  },
};

export const PUBLIC_KEY = 'pk_' + 'A'.repeat(22);

export function project(overrides: Record<string, unknown> = {}) {
  return {
    id: 'p1',
    workspaceId: 'w1',
    name: 'Acme',
    publicKey: PUBLIC_KEY,
    roadmapPublic: false,
    archivedAt: null,
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-01T00:00:00Z',
    ...overrides,
  };
}
