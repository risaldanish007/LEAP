import { useRef, useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { normalizeEmail } from "@leap/shared";
import {
  authErrorLogDetails,
  LOGIN_FAILURE_MESSAGE,
  mapAuthError,
} from "../auth/authMessages.js";
import { supabase } from "../lib/supabase.js";
import { useAuth } from "../auth/AuthContext.js";

export function LoginPage() {
  const navigate = useNavigate();
  const { refreshSession } = useAuth();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [message, setMessage] = useState("");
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
    <main className="flex min-h-screen items-center justify-center bg-slate-950 px-6 text-slate-100">
      <section className="w-full max-w-md rounded-2xl border border-slate-800 bg-slate-900 p-8 shadow-2xl shadow-black/30">
        <Link
          className="text-sm font-black tracking-[0.25em] text-cyan-300"
          to="/"
        >
          LEAP
        </Link>
        <h1 className="mt-6 text-3xl font-bold">Welcome back</h1>
        <p className="mt-2 text-sm text-slate-400">
          Sign in to continue to your player profile.
        </p>
        <form
          className="mt-7 space-y-4"
          onSubmit={(event) => void submit(event)}
        >
          <label className="block text-sm font-medium text-slate-300">
            Email
            <input
              autoComplete="email"
              className="mt-2 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2.5 text-white"
              onChange={(event) => setEmail(event.target.value)}
              required
              type="email"
              value={email}
            />
          </label>
          <label className="block text-sm font-medium text-slate-300">
            Password
            <input
              autoComplete="current-password"
              className="mt-2 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2.5 text-white"
              onChange={(event) => setPassword(event.target.value)}
              required
              type={showPassword ? "text" : "password"}
              value={password}
            />
          </label>
          <label className="flex items-center gap-2 text-sm text-slate-400">
            <input
              checked={showPassword}
              onChange={(event) => setShowPassword(event.target.checked)}
              type="checkbox"
            />
            Show password
          </label>
          {message && (
            <p
              aria-live="polite"
              className="rounded-lg bg-slate-800 px-3 py-2 text-sm text-amber-200"
            >
              {message}
            </p>
          )}
          <button
            className="w-full rounded-lg bg-cyan-400 px-4 py-3 font-bold text-slate-950 disabled:opacity-60"
            disabled={busy}
            type="submit"
          >
            {busy ? "Please wait..." : "Sign in"}
          </button>
        </form>
        <p className="mt-6 text-center text-sm text-slate-400">
          New to LEAP?{" "}
          <Link className="text-cyan-300" to="/register">
            Create account
          </Link>
        </p>
      </section>
    </main>
  );
}
