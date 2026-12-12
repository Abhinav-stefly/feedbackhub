import { Link, Outlet, useNavigate } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext';
import { Button } from './ui';

export function Layout() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  return (
    <div className="min-h-screen">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:absolute focus:left-2 focus:top-2 focus:rounded focus:bg-white focus:px-3 focus:py-2"
      >
        Skip to content
      </a>
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-4 px-4 py-3">
          <Link to="/app" className="text-lg font-bold text-indigo-700">
            FeedbackHub
          </Link>
          <nav aria-label="Main" className="flex items-center gap-4 text-sm">
            <Link to="/app" className="font-medium text-slate-700 hover:text-indigo-700">
              Workspaces
            </Link>
            <span className="hidden text-slate-600 sm:inline">{user?.name}</span>
            <Button
              variant="secondary"
              onClick={() => {
                void logout().then(() => navigate('/login'));
              }}
            >
              Sign out
            </Button>
          </nav>
        </div>
      </header>
      <main id="main" className="mx-auto max-w-5xl px-4 py-8">
        <Outlet />
      </main>
    </div>
  );
}
