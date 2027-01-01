import { useEffect, useState } from "react";
import { House } from "lucide-react";
import { Link, useParams } from "react-router-dom";
import {
  BADGES,
  DOMAIN_CHANGE_COOLDOWN_DAYS,
  DOMAINS,
  type DomainId,
  type Profile,
  type BadgeStats,
  titleForLevel,
} from "@leap/shared";
import { DomainPicker } from "../components/DomainPicker.js";
import { XpProgress } from "../components/XpProgress.js";
import { useAuth } from "../auth/AuthContext.js";
import { apiRequest } from "../lib/api.js";

type BadgeResponse = {
  earned: { badgeId: string; earnedAt: string }[];
  stats: BadgeStats;
};

type PublicProfile = Pick<
  Profile,
  "username" | "domain" | "level" | "best_wpm" | "featured_badges"
>;

function dateLabel(date: string): string {
  return new Date(date).toLocaleDateString(undefined, {
    year: "numeric",
    month: "long",
    day: "numeric",
  });
}

export function ProfilePage() {
  const { username } = useParams<{ username?: string }>();
  const { profile, session, setProfile, loading: authLoading } = useAuth();
  const isOwner = Boolean(
    profile &&
    (!username || profile.username.toLowerCase() === username.toLowerCase()),
  );
  const [publicProfile, setPublicProfile] = useState<PublicProfile | null>(
    null,
  );
  const [publicLoading, setPublicLoading] = useState(Boolean(username));
  const [publicError, setPublicError] = useState("");
  const [badgeData, setBadgeData] = useState<BadgeResponse | null>(null);
  const [badgeLoading, setBadgeLoading] = useState(true);
  const [badgeLoadError, setBadgeLoadError] = useState("");
  const [badgeRefresh, setBadgeRefresh] = useState(0);
  const [editing, setEditing] = useState(false);
  const [changingDomain, setChangingDomain] = useState(false);
  const [badgeSlot, setBadgeSlot] = useState<number | null>(null);
  const [domain, setDomain] = useState<DomainId>(
    profile?.domain ?? DOMAINS[0].id,
  );
  const [domainMessage, setDomainMessage] = useState("");
  const [badgeMessage, setBadgeMessage] = useState("");
  const [domainBusy, setDomainBusy] = useState(false);
  const [badgesBusy, setBadgesBusy] = useState(false);

  useEffect(() => {
    if (
      !username ||
      !profile ||
      username.toLowerCase() === profile.username.toLowerCase()
    ) {
      setPublicProfile(null);
      setPublicLoading(false);
      setPublicError("");
      return;
    }
    if (!session) return;

    let active = true;
    setPublicLoading(true);
    setPublicError("");
    void apiRequest<PublicProfile>(
      `/profile/public/${encodeURIComponent(username)}`,
      session.access_token,
    )
      .then((result) => {
        if (active) setPublicProfile(result);
      })
      .catch((error: unknown) => {
        if (active) {
          setPublicProfile(null);
          setPublicError(
            error instanceof Error
              ? error.message
              : "Could not load this profile.",
          );
        }
      })
      .finally(() => {
        if (active) setPublicLoading(false);
      });

    return () => {
      active = false;
    };
  }, [username, profile, session]);

  useEffect(() => {
    if (!isOwner || !session) {
      setBadgeData(null);
      setBadgeLoading(false);
      return;
    }
    let active = true;
    setBadgeLoading(true);
    setBadgeLoadError("");
    void apiRequest<BadgeResponse>("/badges/me", session.access_token)
      .then((result) => {
        if (active) setBadgeData(result);
      })
      .catch((error: unknown) => {
        if (active) {
          setBadgeLoadError(
            error instanceof Error ? error.message : "Could not load badges.",
          );
        }
      })
      .finally(() => {
        if (active) setBadgeLoading(false);
      });
    return () => {
      active = false;
    };
  }, [badgeRefresh, isOwner, session]);

  const targetProfile = isOwner ? profile : publicProfile;
  const selectedDomain = targetProfile
    ? DOMAINS.find((item) => item.id === targetProfile.domain)
    : undefined;
  const featuredIds = targetProfile?.featured_badges ?? [];
  const earnedIds = new Set(
    badgeData?.earned.map((item) => item.badgeId) ?? [],
  );
  const earnedBadges = BADGES.filter((badge) => earnedIds.has(badge.id));
  const publicProfileMatches = Boolean(
    username &&
    publicProfile?.username.toLowerCase() === username.toLowerCase(),
  );

  useEffect(() => {
    if (!targetProfile) return;
    setDomain(targetProfile.domain);
  }, [targetProfile]);

  useEffect(() => {
    if (!editing && badgeSlot === null) return;
    function closeOnEscape(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setEditing(false);
        setBadgeSlot(null);
      }
    }
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [editing, badgeSlot]);

  if (authLoading)
    return (
      <ProfilePageSkeleton
        isOwner={
          !username ||
          Boolean(
            profile &&
            profile.username.toLowerCase() === username.toLowerCase(),
          )
        }
      />
    );
  if (!profile || !session) return null;
  const activeSession = session;
  if (publicLoading && !isOwner && !publicProfileMatches)
    return <ProfilePageSkeleton isOwner={false} />;
  if (publicError || !targetProfile)
    return (
      <main className="profile-page mx-auto flex min-h-screen max-w-4xl flex-col items-start justify-center px-5 pb-12 pt-24 sm:px-10">
        <p className="profile-eyebrow">Player identity</p>
        <h1 className="mt-4 text-3xl font-bold text-white">
          Profile unavailable
        </h1>
        <p className="mt-2 text-slate-400">
          {publicError || "This player profile could not be found."}
        </p>
      </main>
    );

  const nextAllowedAt =
    isOwner && profile?.domain_changed_at
      ? new Date(
          new Date(profile.domain_changed_at).getTime() +
            DOMAIN_CHANGE_COOLDOWN_DAYS * 86_400_000,
        )
      : null;

  async function saveDomain() {
    if (!isOwner || !profile || !domain || domain === profile.domain) return;
    setDomainBusy(true);
    setDomainMessage("");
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
      setChangingDomain(false);
      setDomainMessage(
        `Domain updated. You can change it again on ${dateLabel(result.nextAllowedAt)}.`,
      );
    } catch (cause) {
      setDomainMessage(
        cause instanceof Error
          ? cause.message
          : "Could not update your domain.",
      );
    } finally {
      setDomainBusy(false);
    }
  }

  async function saveFeaturedBadge(slot: number, badgeId: string) {
    if (!isOwner || !profile) return;
    const next = Array.from({ length: 3 }, (_, index) =>
      index === slot ? badgeId : (profile.featured_badges[index] ?? ""),
    );
    if (next.some((id, index) => index !== slot && id === badgeId)) {
      setBadgeMessage("That badge is already featured in another slot.");
      return;
    }
    setBadgesBusy(true);
    setBadgeMessage("");
    try {
      const result = await apiRequest<{ featuredBadges: string[] }>(
        "/profile/featured-badges",
        activeSession.access_token,
        {
          method: "PATCH",
          body: JSON.stringify({ badgeIds: next }),
        },
      );
      setProfile({ ...profile, featured_badges: result.featuredBadges });
      setBadgeSlot(null);
    } catch (cause) {
      setBadgeMessage(
        cause instanceof Error
          ? cause.message
          : "Could not save featured badges.",
      );
    } finally {
      setBadgesBusy(false);
    }
  }

  return (
    <main className="profile-page mx-auto max-w-4xl px-5 pb-16 pt-28 sm:px-10">
      <Link className="profile-home-link mb-5" to="/">
        <House aria-hidden="true" size={16} strokeWidth={1.8} />
        Home
      </Link>
      <header className="profile-identity">
        <div aria-hidden="true" className="profile-avatar">
          {targetProfile.username.slice(0, 1).toUpperCase()}
        </div>
        <div className="min-w-0 flex-1">
          <p className="profile-eyebrow">Player identity</p>
          <h1 className="profile-username mt-2 truncate">
            {targetProfile.username}
          </h1>
          <p className="profile-domain mt-2">
            {selectedDomain?.name ?? targetProfile.domain}
          </p>
        </div>
        {isOwner && (
          <button
            className="profile-edit-button"
            onClick={() => {
              setDomain(profile.domain);
              setChangingDomain(false);
              setDomainMessage("");
              setBadgeMessage("");
              setEditing(true);
            }}
            type="button"
          >
            Edit profile
          </button>
        )}
      </header>

      <section
        aria-label="Player statistics"
        className={
          isOwner
            ? "profile-stats mt-8"
            : "profile-stats profile-stats-public mt-8"
        }
      >
        <ProfileStat label="Title" value={titleForLevel(targetProfile.level)} />
        <ProfileStat label="Level" value={String(targetProfile.level)} />
        {isOwner && profile && (
          <ProfileStat label="Total XP" value={profile.xp.toLocaleString()} />
        )}
        <ProfileStat label="Best WPM" value={String(targetProfile.best_wpm)} />
      </section>

      {isOwner && profile && (
        <XpProgress xp={profile.xp} level={profile.level} />
      )}

      <section
        aria-labelledby="featured-badges-heading"
        className="profile-featured mt-12"
      >
        <div className="profile-section-heading">
          <div>
            <p className="profile-eyebrow">Player showcase</p>
            <h2
              className="mt-2 text-xl font-bold text-white"
              id="featured-badges-heading"
            >
              Featured badges
            </h2>
          </div>
          {isOwner &&
            (badgeData ? (
              <p className="text-xs text-slate-500">
                {earnedBadges.length} unlocked
              </p>
            ) : badgeLoading ? (
              <span
                aria-label="Loading achievement count"
                className="profile-skeleton profile-skeleton-count"
                role="status"
              />
            ) : null)}
        </div>
        <div className="featured-badge-grid mt-5">
          {Array.from({ length: 3 }, (_, slot) => {
            const id = featuredIds[slot];
            const badge = id
              ? BADGES.find((item) => item.id === id)
              : undefined;
            return (
              <button
                aria-label={
                  isOwner
                    ? `Edit featured badge slot ${slot + 1}${badge ? `, ${badge.name}` : ", empty"}`
                    : (badge?.name ?? `Badge slot ${slot + 1}`)
                }
                className={`featured-badge-slot${isOwner ? " featured-badge-slot--editable" : ""}`}
                disabled={!isOwner}
                key={`featured-${slot}`}
                onClick={() => {
                  if (isOwner) setBadgeSlot(slot);
                }}
                type="button"
              >
                {badge ? (
                  <>
                    <div className="featured-badge-art">
                      <img
                        src={`/LEAP_ASSETS/badges/${badge.id}.png`}
                        alt={`${badge.name} badge`}
                        width="144"
                        height="144"
                        loading="lazy"
                      />
                    </div>
                    <p className="featured-badge-name">{badge.name}</p>
                  </>
                ) : (
                  <>
                    <div
                      aria-hidden="true"
                      className="featured-badge-art featured-badge-art--empty"
                    >
                      <span>{String(slot + 1).padStart(2, "0")}</span>
                    </div>
                    <p className="featured-badge-name featured-badge-name--empty">
                      Badge slot
                    </p>
                  </>
                )}
              </button>
            );
          })}
        </div>
      </section>

      {isOwner && badgeData && (
        <section className="mt-8" aria-label="Math Duel badges">
          <h2 className="text-lg font-semibold text-white">Math Duel badges</h2>
          <div className="mt-4 grid grid-cols-2 gap-4 lg:grid-cols-3">
            {BADGES.filter((badge) => badge.mode === "math-duel").map(
              (badge) => {
                const earned = earnedIds.has(badge.id);
                const wins = badgeData.stats.winsByMode["math-duel"] ?? 0;
                return (
                  <article
                    key={badge.id}
                    className="rounded-xl border border-white/10 p-4"
                  >
                    <img
                      src={`/LEAP_ASSETS/badges/${badge.id}.png`}
                      alt=""
                      width={64}
                      height={64}
                      className={earned ? "" : "grayscale opacity-40"}
                    />
                    <h3 className="mt-2 text-sm font-semibold">{badge.name}</h3>
                    <p className="text-xs text-zinc-400">
                      {earned
                        ? "Unlocked"
                        : `${Math.min(wins, badge.threshold)} / ${badge.threshold} wins`}
                    </p>
                    <progress
                      className="mt-2 h-1 w-full accent-lime-300"
                      aria-label={`${badge.name} wins`}
                      max={badge.threshold}
                      value={Math.min(wins, badge.threshold)}
                    />
                  </article>
                );
              },
            )}
          </div>
        </section>
      )}

      {editing && isOwner && (
        <div
          className="profile-editor-backdrop"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setEditing(false);
          }}
        >
          <section
            aria-labelledby="profile-editor-title"
            aria-modal="true"
            className="profile-editor"
            role="dialog"
          >
            <div className="profile-editor-header">
              <div>
                <p className="profile-eyebrow">Player identity</p>
                <h2
                  className="mt-2 text-xl font-bold text-white"
                  id="profile-editor-title"
                >
                  Edit profile
                </h2>
              </div>
              <button
                aria-label="Close profile editor"
                className="profile-editor-close"
                onClick={() => setEditing(false)}
                type="button"
              >
                ×
              </button>
            </div>

            <section className="profile-editor-section">
              <div className="profile-section-heading">
                <div>
                  <h3 className="font-semibold text-white">Selected domain</h3>
                  <p className="mt-1 text-sm text-slate-400">
                    {nextAllowedAt
                      ? `Next change available ${dateLabel(nextAllowedAt.toISOString())}.`
                      : "Your first domain change is free."}
                  </p>
                </div>
                {!changingDomain ? (
                  <button
                    className="profile-save-button"
                    onClick={() => setChangingDomain(true)}
                    type="button"
                  >
                    Change domain
                  </button>
                ) : (
                  <div className="profile-domain-actions">
                    <button
                      className="profile-save-button"
                      disabled={
                        !domain || domain === profile.domain || domainBusy
                      }
                      onClick={() => void saveDomain()}
                      type="button"
                    >
                      {domainBusy ? "Saving..." : "Save domain"}
                    </button>
                    <button
                      className="profile-cancel-button"
                      disabled={domainBusy}
                      onClick={() => {
                        setDomain(profile.domain);
                        setChangingDomain(false);
                        setDomainMessage("");
                      }}
                      type="button"
                    >
                      Cancel
                    </button>
                  </div>
                )}
              </div>
              <p className="mt-4 text-sm text-white">
                {DOMAINS.find((item) => item.id === domain)?.name ?? domain}
              </p>
              {changingDomain && (
                <div className="mt-4">
                  <DomainPicker value={domain} onChange={setDomain} />
                </div>
              )}
              {domainMessage && (
                <p aria-live="polite" className="profile-editor-message">
                  {domainMessage}
                </p>
              )}
            </section>
          </section>
        </div>
      )}

      {badgeSlot !== null && isOwner && (
        <div
          className="profile-editor-backdrop profile-badge-modal-backdrop"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setBadgeSlot(null);
          }}
        >
          <section
            aria-labelledby="badge-gallery-title"
            aria-modal="true"
            className="profile-editor profile-badge-modal"
            role="dialog"
          >
            <div className="profile-editor-header">
              <div>
                <p className="profile-eyebrow">Unlocked collection</p>
                <h2
                  className="mt-2 text-xl font-bold text-white"
                  id="badge-gallery-title"
                >
                  Choose a badge for slot {badgeSlot + 1}
                </h2>
                <p className="mt-1 text-sm text-slate-400">
                  Select one earned badge to feature in this slot.
                </p>
              </div>
              <button
                aria-label="Close badge collection"
                className="profile-editor-close"
                onClick={() => setBadgeSlot(null)}
                type="button"
              >
                ×
              </button>
            </div>
            {badgeLoading ? (
              <div
                aria-label="Loading unlocked badges"
                className="badge-gallery-grid badge-gallery-grid--loading"
                role="status"
              >
                {Array.from({ length: 8 }, (_, index) => (
                  <div
                    aria-hidden="true"
                    className="badge-gallery-card profile-skeleton-badge-card"
                    key={`badge-loading-${index}`}
                  >
                    <span className="profile-skeleton profile-skeleton-gallery-art" />
                    <span className="profile-skeleton profile-skeleton-gallery-name" />
                    <span className="profile-skeleton profile-skeleton-gallery-detail" />
                  </div>
                ))}
              </div>
            ) : badgeLoadError ? (
              <div className="py-8 text-center">
                <p aria-live="polite" className="text-sm text-slate-400">
                  {badgeLoadError}
                </p>
                <button
                  className="profile-save-button mt-4"
                  onClick={() => setBadgeRefresh((value) => value + 1)}
                  type="button"
                >
                  Try again
                </button>
              </div>
            ) : earnedBadges.length === 0 ? (
              <p className="py-8 text-center text-sm text-slate-400">
                No unlocked badges yet. Earn a badge in a match to feature it
                here.
              </p>
            ) : (
              <div className="badge-gallery-grid">
                {earnedBadges.map((badge) => {
                  const selected =
                    profile.featured_badges[badgeSlot] === badge.id;
                  const usedElsewhere = profile.featured_badges.some(
                    (id, index) => index !== badgeSlot && id === badge.id,
                  );
                  return (
                    <button
                      aria-pressed={selected}
                      className={`badge-gallery-card${selected ? " is-selected" : ""}`}
                      disabled={badgesBusy || usedElsewhere}
                      key={badge.id}
                      onClick={() =>
                        void saveFeaturedBadge(badgeSlot, badge.id)
                      }
                      type="button"
                    >
                      <span className="badge-gallery-art">
                        <img
                          src={`/LEAP_ASSETS/badges/${badge.id}.png`}
                          alt=""
                          width="120"
                          height="120"
                          loading="lazy"
                        />
                      </span>
                      <span className="badge-gallery-name">{badge.name}</span>
                      <span className="badge-gallery-detail">
                        {badge.requirementText}
                      </span>
                      {selected && (
                        <span className="badge-gallery-status">Selected</span>
                      )}
                      {usedElsewhere && (
                        <span className="badge-gallery-status">
                          In another slot
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            )}
            {badgesBusy && (
              <p aria-live="polite" className="profile-editor-message">
                Saving badge...
              </p>
            )}
            {badgeMessage && (
              <p aria-live="polite" className="profile-editor-message">
                {badgeMessage}
              </p>
            )}
          </section>
        </div>
      )}
    </main>
  );
}

export function ProfilePageSkeleton({ isOwner }: { isOwner: boolean }) {
  const statCount = isOwner ? 4 : 3;

  return (
    <main
      aria-busy="true"
      aria-label="Loading profile"
      className="profile-page profile-page--loading mx-auto min-h-screen max-w-4xl px-5 pb-16 pt-28 sm:px-10"
      role="status"
    >
      <span
        aria-hidden="true"
        className="profile-home-link profile-skeleton profile-skeleton-home"
      />
      <header className="profile-identity">
        <div
          aria-hidden="true"
          className="profile-avatar profile-skeleton profile-skeleton-avatar"
        />
        <div className="min-w-0 flex-1">
          <span className="profile-skeleton profile-skeleton-eyebrow" />
          <span className="profile-skeleton profile-skeleton-username" />
          <span className="profile-skeleton profile-skeleton-domain" />
        </div>
        {isOwner && (
          <span
            aria-hidden="true"
            className="profile-edit-button profile-skeleton profile-skeleton-edit"
          />
        )}
      </header>

      <section
        aria-hidden="true"
        aria-label="Player statistics"
        className={
          isOwner
            ? "profile-stats mt-8"
            : "profile-stats profile-stats-public mt-8"
        }
      >
        {Array.from({ length: statCount }, (_, index) => (
          <div className="profile-stat" key={`profile-stat-loading-${index}`}>
            <span className="profile-skeleton profile-skeleton-stat-label" />
            <span className="profile-skeleton profile-skeleton-stat-value" />
          </div>
        ))}
      </section>

      {isOwner && (
        <section
          aria-hidden="true"
          aria-label="XP progress to next level"
          className="profile-skeleton-xp"
        >
          <div className="profile-skeleton-xp-heading">
            <span className="profile-skeleton profile-skeleton-xp-title" />
            <span className="profile-skeleton profile-skeleton-xp-total" />
          </div>
          <span className="profile-skeleton profile-skeleton-xp-track" />
          <span className="profile-skeleton profile-skeleton-xp-caption" />
        </section>
      )}

      <section aria-hidden="true" className="profile-featured mt-12">
        <div className="profile-section-heading">
          <div>
            <span className="profile-skeleton profile-skeleton-eyebrow" />
            <span className="profile-skeleton profile-skeleton-section-title" />
          </div>
          {isOwner && (
            <span className="profile-skeleton profile-skeleton-count" />
          )}
        </div>
        <div className="featured-badge-grid mt-5">
          {Array.from({ length: 3 }, (_, index) => (
            <div
              className="featured-badge-slot profile-skeleton-badge-slot"
              key={`featured-badge-loading-${index}`}
            >
              <div className="featured-badge-art profile-skeleton profile-skeleton-featured-art" />
              <span className="profile-skeleton profile-skeleton-featured-name" />
            </div>
          ))}
        </div>
      </section>
    </main>
  );
}

function ProfileStat({ label, value }: { label: string; value: string }) {
  return (
    <div className="profile-stat">
      <p className="profile-eyebrow">{label}</p>
      <p className="mt-2 truncate font-semibold text-white">{value}</p>
    </div>
  );
}
