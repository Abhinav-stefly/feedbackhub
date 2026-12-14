import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { LOGGED_OUT, PUBLIC_KEY, mockApi, renderApp } from './utils';

const item = {
  id: 'i1',
  type: 'FEATURE',
  title: 'Dark mode',
  description: 'A dark theme please',
  status: 'PLANNED',
  voteCount: 3,
  createdAt: '2026-01-01T00:00:00Z',
  updatedAt: '2026-01-02T00:00:00Z',
  updates: [{ id: 'u1', body: 'Shipping next week', createdAt: '2026-01-03T00:00:00Z' }],
};

const column = (status: string, items: unknown[]) => ({
  status,
  total: items.length,
  hasMore: false,
  items,
});

const ROADMAP = `/api/public/projects/${PUBLIC_KEY}/roadmap`;
const ITEM = `/api/public/projects/${PUBLIC_KEY}/feedback/i1`;

describe('public roadmap', () => {
  it('shows planned, in-progress and completed columns without any login', async () => {
    const calls = mockApi({
      ...LOGGED_OUT,
      [`GET ${ROADMAP}`]: {
        body: {
          project: { name: 'Acme Webshop' },
          columns: [column('PLANNED', [item]), column('IN_PROGRESS', []), column('COMPLETED', [])],
        },
      },
    });
    renderApp(`/roadmap/${PUBLIC_KEY}`);

    expect(await screen.findByRole('heading', { name: 'Acme Webshop' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /planned/i })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /in progress/i })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /completed/i })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /dark mode/i })).toHaveAttribute(
      'href',
      `/roadmap/${PUBLIC_KEY}/items/i1`,
    );
    expect(screen.getByText(/shipping next week/i)).toBeInTheDocument();
    expect(screen.getAllByText('Nothing here yet.')).toHaveLength(2);

    // Customers are anonymous: the team's login cookie must never be sent with this request.
    expect(calls.find((c) => c.path === ROADMAP)?.credentials).toBe('omit');
  });

  it('shows a friendly message when the roadmap is switched off', async () => {
    mockApi({
      ...LOGGED_OUT,
      [`GET ${ROADMAP}`]: {
        status: 404,
        body: { error: { code: 'NOT_FOUND', message: 'Project not found' } },
      },
    });
    renderApp(`/roadmap/${PUBLIC_KEY}`);
    expect(await screen.findByText(/isn't available/i)).toBeInTheDocument();
  });
});

describe('public item page', () => {
  it('shows the item with its updates, and lets a visitor vote', async () => {
    let voted = false;
    const calls = mockApi({
      ...LOGGED_OUT,
      [`GET ${ITEM}`]: () => ({
        body: { item: { ...item, voteCount: voted ? 4 : 3, hasVoted: voted } },
      }),
      [`PUT ${ITEM}/vote`]: () => {
        voted = true;
        return { body: { voted: true, voteCount: 4 } };
      },
    });
    renderApp(`/roadmap/${PUBLIC_KEY}/items/i1`);
    const user = userEvent.setup();

    expect(await screen.findByRole('heading', { name: 'Dark mode' })).toBeInTheDocument();
    expect(screen.getByText('Shipping next week')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Vote for this' }));
    expect(await screen.findByRole('button', { name: 'You voted' })).toBeInTheDocument();
    expect(screen.getByText('4 votes')).toBeInTheDocument();
    expect(calls.find((c) => c.method === 'PUT')?.credentials).toBe('omit');
  });
});
