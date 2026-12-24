import { Navigate, useLocation } from "react-router-dom";
import { useAuth } from "./AuthContext.jsx";

export default function ProtectedRoute({ children, roles }) {
  const { user, loading } = useAuth();
  const location = useLocation();

  if (loading) {
    return <section className="page-container"><div className="info-message" role="status">Checking your account…</div></section>;
  }
  if (!user) {
    return <Navigate replace state={{ from: location }} to="/login" />;
  }
  if (roles && !roles.includes(user.role)) {
    return (
      <section className="page-container">
        <div className="error-message" role="alert">You do not have permission to view this page.</div>
      </section>
    );
  }
  return children;
}
