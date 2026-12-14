import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { LOGGED_IN, PUBLIC_KEY, mockApi, project, renderApp } from './utils';

const settingsRoutes = (role: string, overrides: Record<string, unknown> = {}) => ({
  ...LOGGED_IN,
  'GET /api/projects/p1': { body: { project: project(overrides), role } },
});

describe('project settings', () => {
  it('shows the public key for copying', async () => {
    mockApi(settingsRoutes('OWNER'));
    renderApp('/app/projects/p1/settings');
    expect(await screen.findByTestId('public-key')).toHaveTextContent(PUBLIC_KEY);
  });

  it('lets a plain member look but not change anything', async () => {
    mockApi(settingsRoutes('MEMBER'));
    renderApp('/app/projects/p1/settings');

    expect(await screen.findByRole('heading', { name: 'Acme settings' })).toBeInTheDocument();
    expect(screen.getByLabelText('Project name')).toBeDisabled();
    expect(
      screen.getByRole('checkbox', { name: /make the public roadmap visible/i }),
    ).toBeDisabled();
    expect(screen.queryByRole('button', { name: 'Archive project' })).not.toBeInTheDocument();
    expect(screen.getByText('Only the workspace owner can change this.')).toBeInTheDocument();
  });

  it('lets an admin rename and archive, but only the owner switch the roadmap', async () => {
    mockApi(settingsRoutes('ADMIN'));
    renderApp('/app/projects/p1/settings');

    expect(await screen.findByLabelText('Project name')).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Archive project' })).toBeInTheDocument();
    expect(
      screen.getByRole('checkbox', { name: /make the public roadmap visible/i }),
    ).toBeDisabled();
  });

  it('lets the owner switch the public roadmap on', async () => {
    const calls = mockApi({
      ...settingsRoutes('OWNER'),
      'PATCH /api/projects/p1': {
        body: { project: project({ roadmapPublic: true }), role: 'OWNER' },
      },
    });
    renderApp('/app/projects/p1/settings');
    const user = userEvent.setup();

    await user.click(
      await screen.findByRole('checkbox', { name: /make the public roadmap visible/i }),
    );

    await waitFor(() => {
      expect(calls.some((c) => c.method === 'PATCH' && c.body?.roadmapPublic === true)).toBe(true);
    });
  });

  it('asks for confirmation before archiving, and does nothing if you cancel', async () => {
    const calls = mockApi({
      ...settingsRoutes('OWNER'),
      'POST /api/projects/p1/archive': {
        body: { project: project({ archivedAt: '2026-02-01T00:00:00Z' }), role: 'OWNER' },
      },
    });
    renderApp('/app/projects/p1/settings');
    const user = userEvent.setup();

    await user.click(await screen.findByRole('button', { name: 'Archive project' }));
    const dialog = document.querySelector('dialog') as HTMLDialogElement;
    expect(dialog).toHaveAttribute('open');
    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    expect(calls.some((c) => c.method === 'POST')).toBe(false); // cancelled: nothing was sent

    await user.click(screen.getByRole('button', { name: 'Archive project' }));
    await user.click(within(dialog).getByRole('button', { name: 'Archive' }));
    await waitFor(() => {
      expect(calls.some((c) => c.method === 'POST' && c.path === '/api/projects/p1/archive')).toBe(
        true,
      );
    });
  });

  it('explains that an archived project is frozen', async () => {
    mockApi(settingsRoutes('OWNER', { archivedAt: '2026-02-01T00:00:00Z' }));
    renderApp('/app/projects/p1/settings');

    expect(await screen.findByText(/this project is archived/i)).toBeInTheDocument();
    expect(screen.getByLabelText('Project name')).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Restore project' })).toBeInTheDocument();
  });

  it('builds the install snippet with the real key', async () => {
    mockApi(settingsRoutes('MEMBER'));
    renderApp('/app/projects/p1/install');
    expect(await screen.findByLabelText('Widget install snippet')).toHaveTextContent(
      `data-project-key="${PUBLIC_KEY}"`,
    );
  });

  it('shows a friendly message for a project you cannot see', async () => {
    mockApi({
      ...LOGGED_IN,
      'GET /api/projects/p1': {
        status: 404,
        body: { error: { code: 'NOT_FOUND', message: 'Project not found' } },
      },
    });
    renderApp('/app/projects/p1/settings');
    expect(await screen.findByText('Project not found')).toBeInTheDocument();
  });
});
