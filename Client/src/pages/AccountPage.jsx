import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "../auth/AuthContext.jsx";

export default function AccountPage() {
  const { user, deleteAccount } = useAuth();
  const navigate = useNavigate();
  const [error, setError] = useState("");
  const [deleting, setDeleting] = useState(false);

  async function removeAccount() {
    if (!window.confirm("Permanently delete your SharePlate account? This cannot be undone.")) return;
    setDeleting(true);
    setError("");
    try {
      await deleteAccount();
      navigate("/", { replace: true });
    } catch (requestError) {
      setError(requestError.message);
      setDeleting(false);
    }
  }

  return (
    <section className="page-container">
      <span className="eyebrow">Your account</span>
      <h1 className="page-title">Account settings</h1>
      <div className="account-card">
        <p><strong>Name</strong><span>{user.displayName}</span></p>
        <p><strong>Email</strong><span>{user.email}</span></p>
        <p><strong>Email verification</strong><span>Not required yet; planned for a future update</span></p>
        {error && <div className="error-message" role="alert">{error}</div>}
        <button className="button button-danger" disabled={deleting} onClick={removeAccount} type="button">
          {deleting ? "Deleting…" : "Delete account"}
        </button>
      </div>
    </section>
  );
}
