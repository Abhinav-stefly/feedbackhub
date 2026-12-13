import { ApiError } from './api';

/**
 * Calls the PUBLIC API: no login, so we send NO cookies. The optional voter id is the
 * anonymous per-browser identity used for votes.
 */
async function publicRequest<T>(method: string, path: string, voterId?: string): Promise<T> {
  let response: Response;
  try {
    response = await fetch(path, {
      method,
      credentials: 'omit',
      headers: voterId ? { 'X-Voter-Id': voterId } : undefined,
    });
  } catch {
    throw new ApiError(
      0,
      'NETWORK',
      "Can't reach the server. Check your connection and try again.",
    );
  }
  const data: unknown = await response.json().catch(() => undefined);
  if (!response.ok) {
    const error = (data as { error?: { code?: string; message?: string } } | undefined)?.error;
    throw new ApiError(
      response.status,
      error?.code ?? 'UNKNOWN',
      error?.message ?? 'Something went wrong. Please try again.',
    );
  }
  return data as T;
}

export const publicApi = {
  get: <T>(path: string, voterId?: string) => publicRequest<T>('GET', path, voterId),
  send: <T>(method: 'PUT' | 'DELETE', path: string, voterId: string) =>
    publicRequest<T>(method, path, voterId),
};
