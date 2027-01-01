import { useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Eye, EyeOff } from "lucide-react";
import {
  OTP_LENGTH,
  maskEmail,
  normalizeEmail,
  normalizeOtpCode,
  validateEmail,
  validatePassword,
} from "@leap/shared";
import { AuthShell } from "../components/AuthShell.js";
import { createRecoveryAuth, supabase } from "../lib/supabase.js";

type Step = "email" | "code" | "password";
type RecoveryAuth = ReturnType<typeof createRecoveryAuth>;
const passwordHelp =
  "Use 8–72 characters, a letter and a number. Avoid common passwords and your email name. Leading or trailing spaces are kept.";

async function discardSession(auth: RecoveryAuth) {
  try {
    const { error } = await auth.signOut({ scope: "local" });
    return !error;
  } catch {
    return false;
  } finally {
    await auth.dispose();
  }
}

export function ForgotPasswordPage({
  account,
}: {
  account?: { id: string; email: string; cancel: () => void };
}) {
  const navigate = useNavigate();
  const [step, setStep] = useState<Step>("email");
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const pending = useRef(false);
  const mounted = useRef(false);
  const verified = useRef<RecoveryAuth | null>(null);
  const address = normalizeEmail(account?.email ?? email);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      const auth = verified.current;
      verified.current = null;
      if (auth) void discardSession(auth).catch(() => undefined);
    };
  }, []);

  async function run(action: () => Promise<void>) {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    setMessage("");
    try {
      await action();
    } catch {
      setMessage("Connection failed. Please try again.");
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }

  async function send() {
    const problem = validateEmail(address);
    if (problem) return setMessage(problem);
    const { error } = await supabase.auth.resetPasswordForEmail(address);
    if (error?.status === 0)
      return setMessage("Check your connection and try again.");
    // Keep account-specific errors and throttling indistinguishable from success.
    setCode("");
    setStep("code");
    setMessage(
      "If the account exists, check your inbox and spam folder. Wait before requesting another code.",
    );
  }

  async function verify(token: string) {
    if (step !== "code" || token.length !== OTP_LENGTH) return;
    const auth = createRecoveryAuth();
    try {
      const { data, error } = await auth.verifyOtp({
        email: address,
        token,
        type: "recovery",
      });
      setCode("");
      if (
        error ||
        !data.session ||
        (account && data.session.user.id !== account.id) ||
        normalizeEmail(data.session.user.email ?? "") !== address
      ) {
        setMessage(
          error?.status === 429
            ? "Too many attempts. Wait before trying again."
            : "Invalid or expired code. Try again or request a new code.",
        );
        return;
      }
      if (!mounted.current) return;
      verified.current = auth;
      setStep("password");
    } finally {
      if (verified.current !== auth) await discardSession(auth);
    }
  }

  async function finish() {
    const auth = verified.current;
    if (!auth || step !== "password") return;
    if (validatePassword(password, address).length)
      return setMessage(passwordHelp);
    if (password !== confirm) return setMessage("Passwords do not match.");
    const { error } = await auth.updateUser({ password });
    if (error) {
      if (
        error.status === 401 ||
        error.status === 403 ||
        error.name === "AuthSessionMissingError"
      ) {
        verified.current = null;
        setPassword("");
        setConfirm("");
        setStep("email");
        setMessage("Recovery expired. Request a new code.");
        await discardSession(auth);
        return;
      }
      setMessage(
        error.code === "same_password"
          ? "Choose a different password."
          : error.code === "weak_password"
            ? passwordHelp
            : "Could not update your password. Try again.",
      );
      return;
    }
    if (!mounted.current) return;
    setPassword("");
    setConfirm("");
    verified.current = null;
    let signedOut = await discardSession(auth);
    if (!mounted.current) return;
    if (account) {
      // A password reset can invalidate the original login session.
      const { error } = await supabase.auth.signOut({ scope: "local" });
      signedOut = signedOut && !error;
    }
    navigate("/login", {
      replace: true,
      state: { passwordReset: signedOut ? true : "signout-unconfirmed" },
    });
  }

  const titles = {
    email: account ? "CHANGE PASSWORD" : "FORGOT PASSWORD?",
    code: "VERIFY YOUR EMAIL",
    password: "NEW PASSWORD",
  };
  const buttons = {
    email: "SEND CODE",
    code: "VERIFY CODE",
    password: "UPDATE PASSWORD",
  };
  return (
    <AuthShell>
      <header className="auth-heading-group">
        <h1 className="auth-heading">{titles[step]}</h1>
        {step === "email" && (
          <p className="auth-description">
            {account
              ? "Verify your email with a code. After changing your password, sign in again."
              : "Enter your account email to receive a recovery code."}
          </p>
        )}
        {step === "code" && (
          <p className="auth-description">
            Enter the {OTP_LENGTH}-digit code for {maskEmail(address)}.
          </p>
        )}
      </header>
      <form
        className="auth-form"
        onSubmit={(event) => {
          event.preventDefault();
          void run(
            step === "email"
              ? send
              : step === "code"
                ? () => verify(code)
                : finish,
          );
        }}
      >
        {step === "email" && (
          <label className="auth-field">
            <span>Email address</span>
            <input
              className="auth-input"
              autoComplete="email"
              placeholder="you@example.com"
              type="email"
              required
              disabled={busy}
              readOnly={Boolean(account)}
              value={account?.email ?? email}
              onChange={(event) => setEmail(event.target.value)}
            />
          </label>
        )}
        {step === "code" && (
          <label className="auth-field">
            <span>Verification code</span>
            <input
              className="auth-input auth-code-input"
              autoComplete="one-time-code"
              inputMode="numeric"
              required
              disabled={busy}
              value={code}
              onChange={(event) => {
                const digits = normalizeOtpCode(event.target.value);
                setCode(digits);
                if (digits.length === OTP_LENGTH)
                  void run(() => verify(digits));
              }}
            />
          </label>
        )}
        {step === "password" && (
          <>
            <PasswordField
              label="New password"
              value={password}
              change={setPassword}
              disabled={busy}
            />
            <p className="auth-help">{passwordHelp}</p>
            <PasswordField
              label="Confirm password"
              value={confirm}
              change={setConfirm}
              disabled={busy}
            />
          </>
        )}
        {message && (
          <p className="auth-message" role="status">
            {message}
          </p>
        )}
        <button
          className="auth-submit"
          type="submit"
          disabled={busy || (step === "code" && code.length !== OTP_LENGTH)}
        >
          {busy ? "Please wait..." : buttons[step]}
        </button>
      </form>
      {step === "code" && (
        <button
          className="auth-secondary-button"
          disabled={busy}
          type="button"
          onClick={() => void run(send)}
        >
          Resend code
        </button>
      )}
      <div className="auth-verify-links">
        {!account && step === "code" && (
          <button
            className="auth-link"
            type="button"
            disabled={busy}
            onClick={() => {
              setStep("email");
              setCode("");
              setMessage("");
            }}
          >
            Wrong email?
          </button>
        )}
        {account ? (
          <button
            type="button"
            className="auth-link"
            disabled={busy}
            onClick={account.cancel}
          >
            Back to settings
          </button>
        ) : (
          <Link className="auth-link" to="/login">
            Back to sign in
          </Link>
        )}
      </div>
    </AuthShell>
  );
}

function PasswordField({
  label,
  value,
  change,
  disabled,
}: {
  label: string;
  value: string;
  change: (value: string) => void;
  disabled: boolean;
}) {
  const [visible, setVisible] = useState(false);
  return (
    <label className="auth-field">
      <span>{label}</span>
      <span className="auth-password-wrap">
        <input
          aria-label={label}
          className="auth-input auth-password-input"
          autoComplete="new-password"
          required
          disabled={disabled}
          type={visible ? "text" : "password"}
          value={value}
          onChange={(event) => change(event.target.value)}
        />
        <button
          className="auth-password-toggle"
          type="button"
          aria-pressed={visible}
          aria-label={(visible ? "Hide " : "Show ") + label.toLowerCase()}
          onClick={() => setVisible(!visible)}
        >
          {visible ? <EyeOff aria-hidden="true" /> : <Eye aria-hidden="true" />}
        </button>
      </span>
    </label>
  );
}
