import { useState } from "react";
import { Link, NavLink, Route, Routes, useNavigate } from "react-router-dom";
import { AuthProvider, useAuth } from "./auth/AuthContext.jsx";
import ProtectedRoute from "./auth/ProtectedRoute.jsx";
import AccountPage from "./pages/AccountPage.jsx";
import AuthPage from "./pages/AuthPage.jsx";
import BrowsePage from "./pages/BrowsePage.jsx";
import ListingDetail from "./pages/ListingDetail.jsx";
import InformationPage from "./pages/InformationPage.jsx";
import ModeratorPage from "./pages/ModeratorPage.jsx";
import MyClaimsPage from "./pages/MyClaimsPage.jsx";

function AppFrame() {
  const { user, signOut } = useAuth();
  const navigate = useNavigate();
  const [signOutError, setSignOutError] = useState("");

  async function handleSignOut() {
    setSignOutError("");
    try {
      await signOut();
      navigate("/", { replace: true });
    } catch (error) {
      setSignOutError(error.message);
    }
  }

  return (
    <div className="app-shell">
      <header className="site-header">
        <Link aria-label="SharePlate home" className="brand" to="/">
          <span aria-hidden="true" className="brand-mark">S</span>
          <span>shareplate<span className="brand-period">.</span></span>
        </Link>
        <nav aria-label="Main navigation" className="site-nav">
          <NavLink end to="/">Browse food</NavLink>
          {user ? (
            <>
              <NavLink to="/my-claims">My claims</NavLink>
              {["moderator", "admin"].includes(user.role) && <NavLink to="/moderation">Moderation</NavLink>}
              <NavLink to="/account">Hi, {user.displayName}</NavLink>
              <button className="nav-button" onClick={handleSignOut} type="button">Sign out</button>
            </>
          ) : <NavLink to="/login">Sign in</NavLink>}
          <a className="nav-note" href="#community">Local food, shared with care</a>
        </nav>
      </header>
      {signOutError && <div className="global-error" role="alert">{signOutError}</div>}
      <main>
        <Routes>
          <Route element={<BrowsePage />} path="/" />
          <Route element={<ListingDetail />} path="/listings/:id" />
          <Route element={<InformationPage page="safety" />} path="/safety" />
          <Route element={<InformationPage page="privacy" />} path="/privacy" />
          <Route element={<InformationPage page="terms" />} path="/terms" />
          <Route element={<ProtectedRoute><MyClaimsPage /></ProtectedRoute>} path="/my-claims" />
          <Route element={<ProtectedRoute roles={["moderator", "admin"]}><ModeratorPage /></ProtectedRoute>} path="/moderation" />
          <Route element={<AuthPage mode="login" />} path="/login" />
          <Route element={<AuthPage mode="register" />} path="/register" />
          <Route element={<AuthPage mode="forgot" />} path="/forgot-password" />
          <Route element={<AuthPage mode="reset" />} path="/reset-password" />
          <Route element={<ProtectedRoute><AccountPage /></ProtectedRoute>} path="/account" />
          <Route element={<BrowsePage />} path="*" />
        </Routes>
      </main>
      <footer className="site-footer" id="community">
        <span>Good food deserves a good home.</span>
        <nav aria-label="Trust and safety" className="footer-links">
          <Link to="/safety">Safe food and pickup</Link>
          <Link to="/privacy">Privacy</Link>
          <Link to="/terms">Terms</Link>
        </nav>
      </footer>
    </div>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <AppFrame />
    </AuthProvider>
  );
}
