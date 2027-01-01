import { useRef, useState, type FormEvent } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { Eye, EyeOff } from "lucide-react";
import { normalizeEmail } from "@leap/shared";
import {
  authErrorLogDetails,
  LOGIN_FAILURE_MESSAGE,
  mapAuthError,
} from "../auth/authMessages.js";
import { supabase } from "../lib/supabase.js";
import { useAuth } from "../auth/AuthContext.js";
import { AuthShell } from "../components/AuthShell.js";

export function LoginPage() {
  const navigate = useNavigate();
  const { refreshSession } = useAuth();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const location = useLocation();
  const [message, setMessage] = useState(
    location.state?.passwordReset === "signout-unconfirmed"
      ? "Password updated. This browser cleared recovery, but could not confirm server sign-out."
      : location.state?.passwordReset === true
        ? "Password updated. Sign in with your new password."
        : "",
  );
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setMessage("");
    const normalized = normalizeEmail(email);
    const { error } = await supabase.auth.signInWithPassword({
      email: normalized,
      password,
    });
    if (!error) {
      await refreshSession();
      busyRef.current = false;
      setBusy(false);
      navigate("/", { replace: true });
      return;
    }
    if (error.code === "email_not_confirmed") {
      const { error: resendError } = await supabase.auth.resend({
        type: "signup",
        email: normalized,
      });
      if (resendError) {
        console.warn(
          "Unverified account resend failed",
          authErrorLogDetails(resendError),
        );
        setMessage(mapAuthError(resendError));
        busyRef.current = false;
        setBusy(false);
        return;
      }
      busyRef.current = false;
      setBusy(false);
      window.sessionStorage.setItem("leap.registration.email", normalized);
      navigate("/verify", { replace: true, state: { email: normalized } });
      return;
    }
    console.warn("Login failed", authErrorLogDetails(error));
    busyRef.current = false;
    setBusy(false);
    setMessage(LOGIN_FAILURE_MESSAGE);
  }

  return (
    <AuthShell>
      <header className="auth-heading-group">
        <h1 className="auth-heading">WELCOME BACK</h1>
        <p className="auth-description">Enter the arena again.</p>
      </header>
      <form className="auth-form" onSubmit={(event) => void submit(event)}>
        <label className="auth-field">
          <span>Email address</span>
          <input
            className="auth-input"
            autoComplete="email"
            onChange={(event) => setEmail(event.target.value)}
            placeholder="you@example.com"
            required
            type="email"
            value={email}
          />
        </label>
        <label className="auth-field">
          <span>Password</span>
          <span className="auth-password-wrap">
            <input
              className="auth-input auth-password-input"
              autoComplete="current-password"
              onChange={(event) => setPassword(event.target.value)}
              required
              type={showPassword ? "text" : "password"}
              value={password}
            />
            <button
              aria-label={showPassword ? "Hide password" : "Show password"}
              aria-pressed={showPassword}
              className="auth-password-toggle"
              onClick={() => setShowPassword((current) => !current)}
              type="button"
            >
              {showPassword ? (
                <EyeOff aria-hidden="true" />
              ) : (
                <Eye aria-hidden="true" />
              )}
            </button>
          </span>
        </label>
        <Link className="auth-link self-end" to="/forgot-password">
          Forgot password?
        </Link>
        {message && (
          <p aria-live="polite" className="auth-message">
            {message}
          </p>
        )}
        <button className="auth-submit" disabled={busy} type="submit">
          {busy ? "Please wait..." : "SIGN IN"}
        </button>
      </form>
      <p className="auth-switch">
        New to LEAP?{" "}
        <Link className="auth-link" to="/register">
          Create account
        </Link>
      </p>
    </AuthShell>
  );
}
