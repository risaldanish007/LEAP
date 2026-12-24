import { useEffect, useState } from "react";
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
import { BADGES, AWARDABLE_BADGE_MODES } from "@leap/shared";

type BadgeResponse = {
  earned: { badgeId: string; earnedAt: string }[];
  stats: {
    bestWpm: number;
    winsByMode: { "type-battle": number; "cs-quiz": number };
  };
};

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
  const [badgeData, setBadgeData] = useState<BadgeResponse | null>(null);
  useEffect(() => {
    void apiRequest<BadgeResponse>("/badges/me", session?.access_token ?? "")
      .then(setBadgeData)
      .catch((error: unknown) =>
        console.error("Could not load badges.", error),
      );
  }, [session?.access_token]);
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
      <section className="mt-10 border-t border-slate-800 pt-8">
        <h2 className="text-xl font-bold text-white">Badges</h2>
        <p className="mt-1 text-sm text-slate-400">
          {badgeData?.earned.length ?? 0} / 36 earned
        </p>
        {["type-battle", "cs-quiz", "math-duel", "code-battle"].map((mode) => {
          const group = BADGES.filter((badge) => badge.mode === mode);
          return (
            <div className="mt-5" key={mode}>
              <h3 className="mb-3 font-semibold text-cyan-200">
                {mode === "type-battle"
                  ? "Type Battle"
                  : mode === "cs-quiz"
                    ? "CS Quiz"
                    : mode === "math-duel"
                      ? "Math Duel"
                      : "Code Battle"}
              </h3>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {group.map((badge) => {
                  const earned = badgeData?.earned.find(
                    (item) => item.badgeId === badge.id,
                  );
                  const count =
                    badge.requirementType === "best_wpm"
                      ? (badgeData?.stats.bestWpm ?? 0)
                      : badge.mode === "type-battle" || badge.mode === "cs-quiz"
                        ? (badgeData?.stats.winsByMode[badge.mode] ?? 0)
                        : 0;
                  const soon = !AWARDABLE_BADGE_MODES.includes(
                    badge.mode as "type-battle" | "cs-quiz",
                  );
                  return (
                    <article
                      className={`flex items-center gap-3 rounded-xl border border-slate-700 bg-slate-900/70 p-3 ${earned ? "" : "opacity-60 grayscale"}`}
                      key={badge.id}
                    >
                      <img
                        src={`/LEAP_ASSETS/badges/${badge.id}.png`}
                        alt={`${badge.name} badge`}
                        width="72"
                        height="72"
                        loading="lazy"
                        className="h-[72px] w-[72px] shrink-0 object-contain"
                      />
                      <div>
                        <p className="font-semibold text-white">{badge.name}</p>
                        {soon ? (
                          <p className="text-sm text-cyan-200">Coming soon</p>
                        ) : earned ? (
                          <p className="text-sm text-emerald-200">
                            Earned {dateLabel(earned.earnedAt)}
                          </p>
                        ) : (
                          <p className="text-sm text-slate-300">
                            {badge.requirementText} -{" "}
                            {badge.requirementType === "best_wpm"
                              ? `best ${count} / ${badge.threshold} WPM`
                              : `${count} / ${badge.threshold} wins`}
                          </p>
                        )}
                      </div>
                    </article>
                  );
                })}
              </div>
            </div>
          );
        })}
      </section>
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
