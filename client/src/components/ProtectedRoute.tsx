import { Navigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

type Role = 'manager' | 'executive' | 'creator';

interface Props {
  children: React.ReactNode;
  role?: Role;
  roles?: Role[];
}

export default function ProtectedRoute({ children, role, roles }: Props) {
  const { user, loading } = useAuth();

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="animate-spin h-8 w-8 border-4 border-accent-light border-t-transparent rounded-full" />
      </div>
    );
  }

  if (!user) return <Navigate to="/login" replace />;

  const allowed = roles ?? (role ? [role] : null);
  // A creator is also a leader of their own teams.
  const hasAccess =
    !allowed ||
    allowed.includes(user.role) ||
    (allowed.includes('manager') && user.role === 'creator');

  if (!hasAccess) {
    if (user.role === 'executive') return <Navigate to="/company" replace />;
    if (user.role === 'creator') return <Navigate to="/creator-dashboard" replace />;
    return <Navigate to="/dashboard" replace />;
  }

  return <>{children}</>;
}
