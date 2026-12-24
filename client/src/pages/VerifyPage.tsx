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
    <main className="flex min-h-screen items-center justify-center bg-slate-950 px-6 text-slate-100">
      <section className="w-full max-w-md rounded-2xl border border-slate-800 bg-slate-900 p-8 shadow-2xl shadow-black/30">
        <h1 className="text-3xl font-bold">Verify your email</h1>
        <p className="mt-3 text-sm text-slate-400">
          Enter the {OTP_LENGTH}-digit code sent to {maskEmail(email)}. Check
          spam if it is slow.
        </p>
        <label className="mt-7 block text-sm font-medium text-slate-300">
          Verification code
          <input
            autoComplete="one-time-code"
            className="mt-2 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-3 text-center text-2xl tracking-[0.4em] text-white"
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
          className="mt-4 w-full rounded-lg bg-cyan-400 px-4 py-3 font-bold text-slate-950 disabled:opacity-60"
          disabled={busy || code.length !== OTP_LENGTH}
          onClick={() => void verify(code)}
          type="button"
        >
          {busy ? "Verifying..." : "Verify email"}
        </button>
        <button
          className="mt-4 w-full rounded-lg border border-slate-700 px-4 py-3 text-sm disabled:opacity-50"
          disabled={busy}
          onClick={() => void resend()}
          type="button"
        >
          Resend code
        </button>
        {message && (
          <p aria-live="polite" className="mt-4 text-sm text-amber-200">
            {message}
          </p>
        )}
        <div className="mt-6 flex justify-between text-sm">
          <Link className="text-cyan-300" state={{ email }} to="/register">
            Wrong email?
          </Link>
          <Link className="text-cyan-300" to="/login">
            I already verified, log in
          </Link>
        </div>
        <p className="mt-3 text-center text-sm text-slate-400">
          {VERIFIED_ON_ANOTHER_DEVICE_MESSAGE}{" "}
          <Link className="text-cyan-300 underline" to="/login">
            Log in
          </Link>
        </p>
      </section>
    </main>
  );
}
