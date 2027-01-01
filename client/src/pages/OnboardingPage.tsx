import { useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import {
  DOMAINS,
  profileCreateSchema,
  type DomainId,
  type Profile,
} from "@leap/shared";
import { DomainPicker } from "../components/DomainPicker.js";
import { useAuth } from "../auth/AuthContext.js";
import { apiRequestWithStatus } from "../lib/api.js";

export function OnboardingPage({
  onCreated,
}: {
  onCreated: (userId: string) => void;
}) {
  const { session, setProfile } = useAuth();
  const navigate = useNavigate();
  const [username, setUsername] = useState("");
  const [domain, setDomain] = useState<DomainId>(DOMAINS[0].id);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const parsed = profileCreateSchema.safeParse({ username, domain });
    if (!parsed.success) {
      setMessage(
        parsed.error.issues[0]?.message ?? "Check your profile details.",
      );
      return;
    }
    if (!session) return;

    setBusy(true);
    setMessage("");
    try {
      const { data: profile, status } = await apiRequestWithStatus<Profile>(
        "/profile",
        session.access_token,
        { method: "POST", body: JSON.stringify(parsed.data) },
      );
      if (!profile) throw new Error("Could not create your profile.");
      setProfile(profile);
      // The same endpoint returns 200 when another tab already set up the profile.
      if (status === 201 && profile.id === session.user.id)
        onCreated(profile.id);
      navigate("/", { replace: true });
    } catch (cause) {
      setMessage(
        cause instanceof Error
          ? cause.message
          : "Could not create your profile.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="mx-auto max-w-3xl">
      <p className="text-sm font-semibold uppercase tracking-[0.2em] text-cyan-300">
        Profile setup
      </p>
      <h1 className="mt-3 text-3xl font-bold text-white">
        Choose your username and domain
      </h1>
      <p className="mt-2 text-slate-400">
        Your domain helps others find people with similar interests. You can
        change it later.
      </p>
      <form
        className="mt-8 space-y-8"
        onSubmit={(event) => void handleSubmit(event)}
      >
        <label className="block max-w-md text-sm font-medium text-slate-300">
          Username
          <input
            autoComplete="username"
            className="mt-2 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-3 text-white outline-none focus:border-cyan-400"
            maxLength={16}
            minLength={3}
            onChange={(event) => setUsername(event.target.value)}
            required
            value={username}
          />
          <span className="mt-1 block text-xs text-slate-500">
            3-16 characters: letters, numbers, and underscores.
          </span>
        </label>
        <div>
          <h2 className="mb-3 text-sm font-medium text-slate-300">
            Choose a domain
          </h2>
          <DomainPicker value={domain} onChange={setDomain} />
        </div>
        {message && (
          <p className="rounded-lg bg-rose-950/70 px-4 py-3 text-sm text-rose-200">
            {message}
          </p>
        )}
        <button
          className="rounded-lg bg-cyan-400 px-6 py-3 font-bold text-slate-950 hover:bg-cyan-300 disabled:opacity-60"
          disabled={busy}
          type="submit"
        >
          {busy ? "Saving profile..." : "Continue"}
        </button>
      </form>
    </section>
  );
}
