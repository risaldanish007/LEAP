import { useState } from "react";
import {
  DOMAIN_CHANGE_COOLDOWN_DAYS,
  DOMAINS,
  type DomainId,
  type Profile,
  titleForLevel,
} from "@leap/shared";
import { useAuth } from "../auth/AuthContext.js";
import { DomainPicker } from "../components/DomainPicker.js";
import { apiRequest } from "../lib/api.js";
import { XpProgress } from "../components/XpProgress.js";

function dateLabel(date: string): string {
  return new Date(date).toLocaleDateString(undefined, {
    year: "numeric",
    month: "long",
    day: "numeric",
  });
}

export function ProfilePage() {
  const { profile, session, setProfile } = useAuth();
  const [domain, setDomain] = useState<DomainId | null>(
    profile?.domain ?? null,
  );
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  if (!profile || !session) return null;
  const activeProfile = profile;
  const activeSession = session;

  const nextAllowedAt = activeProfile.domain_changed_at
    ? new Date(
        new Date(activeProfile.domain_changed_at).getTime() +
          DOMAIN_CHANGE_COOLDOWN_DAYS * 86_400_000,
      )
    : null;
  async function saveDomain() {
    if (!domain || domain === activeProfile.domain) return;
    setBusy(true);
    setMessage("");
    try {
      const result = await apiRequest<{
        profile: Profile;
        nextAllowedAt: string;
      }>("/profile/domain", activeSession.access_token, {
        method: "PATCH",
        body: JSON.stringify({ domain }),
      });
      setProfile(result.profile);
      setDomain(result.profile.domain);
      setMessage(
        `Domain updated. You can change it again on ${dateLabel(result.nextAllowedAt)}.`,
      );
    } catch (cause) {
      setMessage(
        cause instanceof Error
          ? cause.message
          : "Could not update your domain.",
      );
    } finally {
      setBusy(false);
    }
  }

  const selectedDomain = DOMAINS.find(
    (item) => item.id === activeProfile.domain,
  );

  return (
    <section className="mx-auto max-w-3xl px-5 pb-12 pt-28 sm:px-10">
      <p className="text-sm font-semibold uppercase tracking-[0.2em] text-cyan-300">
        Your profile
      </p>
      <h1 className="mt-3 text-3xl font-bold text-white">
        {activeProfile.username}
      </h1>
      <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Info label="Title" value={titleForLevel(activeProfile.level)} />
        <Info
          label="Domain"
          value={selectedDomain?.name ?? activeProfile.domain}
        />
        <Info label="Level" value={String(activeProfile.level)} />
        <Info label="XP" value={activeProfile.xp.toLocaleString()} />
      </div>
      <XpProgress xp={activeProfile.xp} level={activeProfile.level} />
      <div className="mt-10 border-t border-slate-800 pt-8">
        <h2 className="text-xl font-bold text-white">Change your domain</h2>
        <p className="mt-2 text-sm text-slate-400">
          {nextAllowedAt
            ? `You can change your domain again on ${dateLabel(nextAllowedAt.toISOString())}.`
            : "Your first domain change is free."}
        </p>
        <div className="mt-5">
          <DomainPicker
            value={domain ?? activeProfile.domain}
            onChange={setDomain}
          />
        </div>
        <button
          className="mt-5 rounded-lg bg-cyan-400 px-5 py-3 font-bold text-slate-950 hover:bg-cyan-300 disabled:cursor-not-allowed disabled:opacity-50"
          disabled={!domain || domain === activeProfile.domain || busy}
          onClick={() => void saveDomain()}
          type="button"
        >
          {busy ? "Saving..." : "Save domain"}
        </button>
        {message && <p className="mt-4 text-sm text-amber-200">{message}</p>}
      </div>
    </section>
  );
}

function Info({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl border border-slate-800 bg-slate-900 p-5">
      <p className="text-sm text-slate-400">{label}</p>
      <p className="mt-2 font-bold text-white">{value}</p>
    </div>
  );
}
