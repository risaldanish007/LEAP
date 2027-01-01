import { useRef, useState } from "react";
import {
  ArrowLeft,
  BookOpen,
  ChevronRight,
  KeyRound,
  LogOut,
  Mail,
  Sparkles,
} from "lucide-react";
import { Link } from "react-router-dom";
import { useAuth } from "../auth/AuthContext.js";
import { ArenaGuide } from "../components/ArenaGuide.js";
import { useMotionPreference } from "../components/MotionPreference.js";
import { supabase } from "../lib/supabase.js";
import { ForgotPasswordPage } from "./ForgotPasswordPage.js";
import "./SettingsPage.css";

export function SettingsPage() {
  const { session } = useAuth();
  const { reduced, system, setReduced } = useMotionPreference();
  const [changing, setChanging] = useState(false);
  const [guideOpen, setGuideOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const dialog = useRef<HTMLDialogElement>(null);
  const user = session?.user;
  if (!user) return null;
  if (changing && user.email)
    return (
      <ForgotPasswordPage
        key={user.id + user.email}
        account={{
          id: user.id,
          email: user.email,
          cancel: () => setChanging(false),
        }}
      />
    );

  async function signOut() {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const { error } = await supabase.auth.signOut({ scope: "global" });
      if (error) throw error;
      dialog.current?.close();
    } catch {
      setError(
        "Could not sign out on all devices. Check your connection and try again.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="settings-page min-h-svh px-5 py-8 text-zinc-100 sm:px-10">
      <div className="mx-auto max-w-3xl">
        <header className="flex items-center justify-between">
          <Link
            className="flex items-center gap-2 font-mono text-xs uppercase tracking-widest text-zinc-400 hover:text-[#bef264]"
            to="/"
          >
            <ArrowLeft size={16} />
            Back home
          </Link>
          <span
            className="text-3xl tracking-wide"
            style={{ fontFamily: '"Planet Kosmos", sans-serif' }}
          >
            LEAP
          </span>
        </header>
        <h1 className="mt-[clamp(2rem,7vh,5rem)] text-4xl font-semibold tracking-tight sm:text-5xl">
          Settings
        </h1>
        <section aria-labelledby="account-title">
          <h2 id="account-title">Account</h2>
          <div className="settings-row">
            <Mail />
            <span>Email address</span>
            <span className="settings-email">
              {user.email ?? "Unavailable"}
            </span>
          </div>
          <button
            type="button"
            className="settings-row"
            disabled={!user.email}
            onClick={() => setChanging(true)}
          >
            <KeyRound />
            Change Password
            <ChevronRight className="ml-auto" />
          </button>
          <button
            type="button"
            className="settings-row"
            onClick={() => {
              setError("");
              dialog.current?.showModal();
            }}
          >
            <LogOut />
            Log Out From All Devices
            <ChevronRight className="ml-auto" />
          </button>
        </section>
        <section aria-labelledby="preferences-title">
          <h2 id="preferences-title">Preferences</h2>
          <button
            className="settings-row"
            type="button"
            role="switch"
            aria-label="Reduce Animations"
            aria-checked={reduced}
            aria-describedby="motion-description"
            disabled={system}
            onClick={() => setReduced(!reduced)}
          >
            <Sparkles />
            <span>
              Reduce Animations
              <span
                className="mt-1 block text-xs leading-relaxed text-zinc-400"
                id="motion-description"
              >
                {system
                  ? "Enabled by your device’s reduced motion setting."
                  : "Limit background movement and decorative effects on this device."}
              </span>
            </span>
            <span className="settings-switch" aria-hidden="true" />
          </button>
          <button
            className="settings-row"
            type="button"
            aria-haspopup="dialog"
            onClick={() => setGuideOpen(true)}
          >
            <BookOpen />
            How to Play
            <ChevronRight className="ml-auto" />
          </button>
        </section>
      </div>
      {guideOpen && <ArenaGuide onDismiss={() => setGuideOpen(false)} />}
      <dialog
        ref={dialog}
        aria-labelledby="logout-title"
        aria-describedby="logout-description"
        onCancel={(event) => {
          if (busy) event.preventDefault();
        }}
        className="m-auto w-[min(26rem,90vw)] rounded-2xl border border-white/10 bg-[#101012] p-7 text-zinc-100 backdrop:bg-black/75"
      >
        <h3 id="logout-title" className="text-xl font-semibold">
          Log out from all devices?
        </h3>
        <p
          id="logout-description"
          className="mt-3 text-sm leading-relaxed text-zinc-400"
        >
          You’ll need to sign in again on this device and your other devices.
        </p>
        {error && (
          <p role="alert" className="mt-3 text-sm text-red-300">
            {error}
          </p>
        )}
        <div className="mt-7 flex justify-end gap-5 text-sm">
          <button
            type="button"
            disabled={busy}
            onClick={() => dialog.current?.close()}
          >
            Cancel
          </button>
          <button
            type="button"
            className="rounded-lg bg-[#bef264] px-5 py-3 font-semibold text-black"
            disabled={busy}
            onClick={() => void signOut()}
          >
            {busy ? "Logging out…" : "Log out"}
          </button>
        </div>
      </dialog>
    </main>
  );
}
