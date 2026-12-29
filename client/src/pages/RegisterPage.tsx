import { useRef, useState, type FormEvent } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { Eye, EyeOff } from "lucide-react";
import {
  maskEmail,
  normalizeEmail,
  suggestEmailDomain,
  validateEmail,
  validatePassword,
} from "@leap/shared";
import { supabase } from "../lib/supabase.js";
import {
  authErrorLogDetails,
  mapAuthError,
  registrationEmailForBack,
  signupNeedsExistingAccountMessage,
} from "../auth/authMessages.js";
import { AuthShell } from "../components/AuthShell.js";

export function RegisterPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const [email, setEmail] = useState(
    registrationEmailForBack(
      window.sessionStorage.getItem("leap.registration.email") ?? "",
      (location.state as { email?: string } | null)?.email,
    ),
  );
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const suggestion = suggestEmailDomain(email);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busyRef.current) return;
    const emailError = validateEmail(email);
    if (emailError) {
      setMessage(emailError);
      return;
    }
    const rules = validatePassword(password, email);
    if (rules.length) {
      const details: Record<(typeof rules)[number], string> = {
        length: "use 8–72 characters",
        letter: "include a letter",
        number: "include a number",
        email: "avoid your email name",
        common: "avoid a common password",
      };
      setMessage(
        `Password must ${rules.map((rule) => details[rule]).join(" and ")}.`,
      );
      return;
    }
    if (password !== confirm) {
      setMessage("Passwords do not match.");
      return;
    }
    busyRef.current = true;
    setBusy(true);
    setMessage("");
    const { data, error } = await supabase.auth.signUp({
      email: normalizeEmail(email),
      password,
    });
    busyRef.current = false;
    setBusy(false);
    if (error) {
      console.warn("Registration request failed", authErrorLogDetails(error));
      setMessage(mapAuthError(error));
      return;
    }
    if (
      signupNeedsExistingAccountMessage(
        undefined,
        data.user?.identities?.length,
      )
    ) {
      const text =
        "This email already has an account. Log in or reset your password.";
      busyRef.current = false;
      setBusy(false);
      setMessage(text);
      return;
    }
    const pendingEmail = normalizeEmail(email);
    window.sessionStorage.setItem("leap.registration.email", pendingEmail);
    navigate("/verify", { state: { email: pendingEmail } });
  }

  return (
    <AuthShell>
      <header className="auth-heading-group">
        <h1 className="auth-heading">JOIN THE ARENA</h1>
        <p className="auth-description">
          Create your account and start competing.
        </p>
      </header>
      <form className="auth-form" onSubmit={(event) => void submit(event)}>
        <label className="auth-field">
          <span>Email address</span>
          <input
            autoComplete="email"
            className="auth-input"
            onChange={(event) => setEmail(event.target.value)}
            placeholder="you@example.com"
            required
            type="email"
            value={email}
          />
        </label>
        {suggestion && (
          <p className="auth-inline-note">
            Did you mean {suggestion.suggestion}?{" "}
            <button
              className="auth-link"
              onClick={() => setEmail(suggestion.fixValue)}
              type="button"
            >
              Use this address
            </button>
          </p>
        )}
        <label className="auth-field">
          <span>Password</span>
          <span className="auth-password-wrap">
            <input
              autoComplete="new-password"
              className="auth-input auth-password-input"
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
        <p className="auth-help">
          Use 8–72 characters, a letter and a number. Avoid common passwords or
          your email name. Leading or trailing spaces are kept.
        </p>
        {password !== password.trim() && (
          <p className="auth-inline-note">
            Your password starts or ends with a space; that space will be kept.
          </p>
        )}
        <label className="auth-field">
          <span>Confirm password</span>
          <span className="auth-password-wrap">
            <input
              autoComplete="new-password"
              className="auth-input auth-password-input"
              onChange={(event) => setConfirm(event.target.value)}
              required
              type={showPassword ? "text" : "password"}
              value={confirm}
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
        {message && (
          <p aria-live="polite" className="auth-message">
            {message}
          </p>
        )}
        <button className="auth-submit" disabled={busy} type="submit">
          {busy ? "Sending code..." : "CREATE ACCOUNT"}
        </button>
      </form>
      <p className="auth-switch">
        Already have an account?{" "}
        <Link className="auth-link" to="/login">
          Sign in
        </Link>
      </p>
      <p className="sr-only" aria-live="polite">
        {email ? `Code sent to ${maskEmail(email)}` : ""}
      </p>
    </AuthShell>
  );
}
