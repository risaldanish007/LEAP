import { useRef, useState, type FormEvent } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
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
    <main className="flex min-h-screen items-center justify-center bg-slate-950 px-6 text-slate-100">
      <section className="w-full max-w-md rounded-2xl border border-slate-800 bg-slate-900 p-8 shadow-2xl shadow-black/30">
        <Link
          className="text-sm font-black tracking-[0.25em] text-cyan-300"
          to="/"
        >
          LEAP
        </Link>
        <h1 className="mt-6 text-3xl font-bold">Create your account</h1>
        <p className="mt-2 text-sm text-slate-400">
          We’ll email you a one-time verification code.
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
          {suggestion && (
            <p className="text-sm text-amber-200">
              Did you mean {suggestion.suggestion}?{" "}
              <button
                className="underline"
                onClick={() => setEmail(suggestion.fixValue)}
                type="button"
              >
                Use this address
              </button>
            </p>
          )}
          <label className="block text-sm font-medium text-slate-300">
            Password
            <input
              autoComplete="new-password"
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
          <p className="text-xs text-slate-400">
            Use 8–72 characters, a letter and a number. Avoid common passwords
            or your email name. Leading or trailing spaces are kept.
          </p>
          {password !== password.trim() && (
            <p className="text-xs text-amber-200">
              Your password starts or ends with a space; that space will be
              kept.
            </p>
          )}
          <label className="block text-sm font-medium text-slate-300">
            Confirm password
            <input
              autoComplete="new-password"
              className="mt-2 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2.5 text-white"
              onChange={(event) => setConfirm(event.target.value)}
              required
              type={showPassword ? "text" : "password"}
              value={confirm}
            />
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
            {busy ? "Sending code..." : "Create account"}
          </button>
        </form>
        <p className="mt-6 text-center text-sm text-slate-400">
          Already registered?{" "}
          <Link className="text-cyan-300" to="/login">
            Log in
          </Link>
        </p>
        <p className="sr-only" aria-live="polite">
          {email ? `Code sent to ${maskEmail(email)}` : ""}
        </p>
      </section>
    </main>
  );
}
