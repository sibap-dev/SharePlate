import { useEffect, useState } from "react";
import { Link, useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { api } from "../api.js";
import { useAuth } from "../auth/AuthContext.jsx";

const PAGE_COPY = {
  login: { title: "Welcome back", description: "Sign in to share food with your community." },
  register: { title: "Join your community", description: "Create an account to share and claim surplus food." },
  forgot: { title: "Reset your password", description: "We’ll email instructions if your account can be recovered." },
  reset: { title: "Choose a new password", description: "Use at least 12 characters for your new password." },
};

export default function AuthPage({ mode }) {
  const [form, setForm] = useState({ email: "", password: "", displayName: "" });
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [searchParams] = useSearchParams();
  const [token, setToken] = useState(searchParams.get("token") || "");
  const navigate = useNavigate();
  const location = useLocation();
  const { signIn, clearUser } = useAuth();
  const copy = PAGE_COPY[mode];

  useEffect(() => {
    if (mode === "reset" && searchParams.has("token")) {
      navigate(location.pathname, { replace: true });
    }
  }, [location.pathname, mode, navigate, searchParams]);

  function update(event) {
    setForm((current) => ({ ...current, [event.target.name]: event.target.value }));
  }

  async function submit(event) {
    event.preventDefault();
    setSubmitting(true);
    setError("");
    setMessage("");

    try {
      if (mode === "register") {
        const result = await api.registerAccount({
          email: form.email,
          password: form.password,
          displayName: form.displayName,
        });
        setMessage(result.message);
      } else if (mode === "login") {
        await signIn({ email: form.email, password: form.password });
        navigate(location.state?.from?.pathname || "/", { replace: true });
      } else if (mode === "forgot") {
        const result = await api.requestPasswordReset(form.email);
        setMessage(result.message);
      } else if (mode === "reset") {
        const result = await api.resetPassword(token, form.password);
        clearUser();
        setMessage(result.message);
      }
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <section className="page-container auth-page">
      <div className="auth-card">
        <span className="eyebrow">SharePlate account</span>
        <h1 className="page-title">{copy.title}</h1>
        <p className="page-description">{copy.description}</p>
        {error && <div className="error-message auth-feedback" role="alert">{error}</div>}
        {message && <div className="info-message auth-feedback" role="status">{message}</div>}
        <form className="auth-form" onSubmit={submit}>
            {mode === "register" && (
              <div className="field-control">
                <label htmlFor="display-name">Name</label>
                <input autoComplete="name" className="input" id="display-name" maxLength="80" name="displayName" onChange={update} required value={form.displayName} />
              </div>
            )}
            {mode !== "reset" && (
              <div className="field-control">
                <label htmlFor="email">Email address</label>
                <input autoComplete="email" className="input" id="email" maxLength="254" name="email" onChange={update} required type="email" value={form.email} />
              </div>
            )}
            {(mode === "login" || mode === "register" || mode === "reset") && (
              <div className="field-control">
                <label htmlFor="password">{mode === "reset" ? "New password" : "Password"}</label>
                <input
                  autoComplete={mode === "login" ? "current-password" : "new-password"}
                  className="input"
                  id="password"
                  maxLength="128"
                  minLength={mode === "login" ? undefined : "12"}
                  name="password"
                  onChange={update}
                  required
                  type="password"
                  value={form.password}
                />
              </div>
            )}
            <button className="button auth-submit" disabled={submitting} type="submit">
              {submitting ? "Please wait…" : mode === "register" ? "Create account" : mode === "login" ? "Sign in" : mode === "reset" ? "Update password" : "Send instructions"}
            </button>
        </form>
        <div className="auth-links">
          {mode === "login" && <><Link to="/forgot-password">Forgot password?</Link><span>New here? <Link to="/register">Create an account</Link></span></>}
          {mode === "register" && <span>Already have an account? <Link to="/login">Sign in</Link></span>}
          {["forgot", "reset"].includes(mode) && <Link to="/login">Return to sign in</Link>}
        </div>
      </div>
    </section>
  );
}
