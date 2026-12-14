import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { LOGGED_OUT, USER, mockApi, renderApp } from './utils';

describe('authentication', () => {
  it('sends a logged-out visitor from a private page to the login page', async () => {
    mockApi(LOGGED_OUT);
    renderApp('/app');
    expect(await screen.findByRole('heading', { name: 'Sign in' })).toBeInTheDocument();
  });

  it('shows the server message for a wrong password, and keeps what was typed', async () => {
    const calls = mockApi({
      ...LOGGED_OUT,
      'POST /api/auth/login': {
        status: 401,
        body: { error: { code: 'INVALID_CREDENTIALS', message: 'Invalid email or password' } },
      },
    });
    renderApp('/login');
    const user = userEvent.setup();

    await user.type(await screen.findByLabelText('Email'), 'ada@example.com');
    await user.type(screen.getByLabelText('Password'), 'wrong-password-1');
    await user.click(screen.getByRole('button', { name: 'Sign in' }));

    expect(await screen.findByText('Invalid email or password')).toBeInTheDocument();
    expect(screen.getByLabelText('Email')).toHaveValue('ada@example.com');
    const login = calls.find((c) => c.method === 'POST');
    expect(login?.body).toEqual({ email: 'ada@example.com', password: 'wrong-password-1' });
  });

  it('logs in and lands on the workspaces page', async () => {
    let loggedIn = false;
    mockApi({
      'GET /api/auth/me': () =>
        loggedIn
          ? { body: { user: USER } }
          : {
              status: 401,
              body: { error: { code: 'UNAUTHENTICATED', message: 'Authentication required' } },
            },
      'POST /api/auth/login': () => {
        loggedIn = true;
        return { body: { user: USER } };
      },
      'GET /api/workspaces': { body: { workspaces: [] } },
    });
    renderApp('/login');
    const user = userEvent.setup();

    await user.type(await screen.findByLabelText('Email'), 'alice@example.com');
    await user.type(screen.getByLabelText('Password'), 'a-long-password-123');
    await user.click(screen.getByRole('button', { name: 'Sign in' }));

    expect(await screen.findByRole('heading', { name: 'Your workspaces' })).toBeInTheDocument();
  });

  it('marks the fields the server rejected on registration', async () => {
    mockApi({
      ...LOGGED_OUT,
      'POST /api/auth/register': {
        status: 400,
        body: {
          error: {
            code: 'VALIDATION_ERROR',
            message: 'Some fields are invalid',
            details: [
              { field: 'password', message: 'Too small: expected string to have >=10 characters' },
            ],
          },
        },
      },
    });
    renderApp('/register');
    const user = userEvent.setup();

    await user.type(await screen.findByLabelText('Your name'), 'Ada');
    await user.type(screen.getByLabelText('Email'), 'ada@example.com');
    await user.type(screen.getByLabelText('Password'), 'short');
    await user.click(screen.getByRole('button', { name: 'Create account' }));

    expect(
      await screen.findByText('Too small: expected string to have >=10 characters'),
    ).toBeInTheDocument();
    expect(screen.getByText('Please fix the highlighted fields.')).toBeInTheDocument();
    expect(screen.getByLabelText('Password')).toHaveAttribute('aria-invalid', 'true');
  });
});
