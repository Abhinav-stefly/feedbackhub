import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext';
import { Spinner } from './ui';

/** Everything inside requires a logged-in user; otherwise: the login page, remembering where you were going. */
export function ProtectedRoute() {
  const { user } = useAuth();
  const location = useLocation();
  if (user === undefined) return <Spinner label="Checking your session" />;
  if (user === null)
    return <Navigate to="/login" replace state={{ from: location.pathname + location.search }} />;
  return <Outlet />;
}
