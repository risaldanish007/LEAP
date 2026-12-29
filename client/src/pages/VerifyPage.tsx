import { useEffect, useRef, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import {
  OTP_LENGTH,
  maskEmail,
  normalizeEmail,
  normalizeOtpCode,
} from "@leap/shared";
import { useAuth } from "../auth/AuthContext.js";
import {
  authErrorLogDetails,
  mapAuthError,
  VERIFIED_ON_ANOTHER_DEVICE_MESSAGE,
} from "../auth/authMessages.js";
import { supabase } from "../lib/supabase.js";
import { AuthShell } from "../components/AuthShell.js";

export function VerifyPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const { refreshSession } = useAuth();
  const navigationEmail = (location.state as { email?: string } | null)?.email;
  const [email] = useState(() =>
    normalizeEmail(
      navigationEmail ??
        window.sessionStorage.getItem("leap.registration.email") ??
        "",
    ),
  );
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const busyRef = useRef(false);

  useEffect(() => {
    if (!email) navigate("/register", { replace: true });
  }, [email, navigate]);

  async function verify(value: string) {
    if (busyRef.current || value.length !== OTP_LENGTH || !email) return;
    busyRef.current = true;
    setBusy(true);
    setMessage("");
    const { error } = await supabase.auth.verifyOtp({
      email,
      token: value,
      type: "signup",
    });
    busyRef.current = false;
    setBusy(false);
    if (error) {
      console.warn("Email verification failed", authErrorLogDetails(error));
      setMessage(mapAuthError(error));
      return;
    }
    window.sessionStorage.removeItem("leap.registration.email");
    await refreshSession();
    navigate("/onboarding", { replace: true });
  }

  async function resend() {
    if (busyRef.current || !email) return;
    busyRef.current = true;
    setBusy(true);
    setMessage("");
    const { error } = await supabase.auth.resend({ type: "signup", email });
    busyRef.current = false;
    setBusy(false);
    if (error) {
      console.warn("Verification resend failed", authErrorLogDetails(error));
      setMessage(mapAuthError(error));
      return;
    }
    setCode("");
    setMessage("A new verification code has been sent.");
  }

  if (!email) return null;

  return (
    <AuthShell>
      <header className="auth-heading-group">
        <h1 className="auth-heading">VERIFY YOUR EMAIL</h1>
        <p className="auth-description">
          Enter the {OTP_LENGTH}-digit code sent to {maskEmail(email)}. Check
          spam if it is slow.
        </p>
      </header>
      <label className="auth-field auth-verify-field">
        <span>Verification code</span>
        <input
          autoComplete="one-time-code"
          className="auth-input auth-code-input"
          inputMode="numeric"
          maxLength={OTP_LENGTH}
          onChange={(event) => {
            const digits = normalizeOtpCode(event.target.value);
            setCode(digits);
            if (digits.length === OTP_LENGTH) void verify(digits);
          }}
          value={code}
        />
      </label>
      <button
        className="auth-submit auth-verify-submit"
        disabled={busy || code.length !== OTP_LENGTH}
        onClick={() => void verify(code)}
        type="button"
      >
        {busy ? "Verifying..." : "VERIFY EMAIL"}
      </button>
      <button
        className="auth-secondary-button"
        disabled={busy}
        onClick={() => void resend()}
        type="button"
      >
        Resend code
      </button>
      {message && (
        <p aria-live="polite" className="auth-message auth-verify-message">
          {message}
        </p>
      )}
      <div className="auth-verify-links">
        <Link className="auth-link" state={{ email }} to="/register">
          Wrong email?
        </Link>
        <Link className="auth-link" to="/login">
          I already verified, sign in
        </Link>
      </div>
      <p className="auth-verify-note">
        {VERIFIED_ON_ANOTHER_DEVICE_MESSAGE}{" "}
        <Link className="auth-link" to="/login">
          Sign in
        </Link>
      </p>
    </AuthShell>
  );
}
