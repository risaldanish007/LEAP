import { useEffect, useState } from "react";
import { DOMAINS, titleForLevel } from "@leap/shared";
import { Hero } from "../components/Hero.js";
import { useAuth } from "../auth/AuthContext.js";
import { HeroActions } from "../components/HeroActions.js";
import { Link } from "react-router-dom";
import { XpProgress } from "../components/XpProgress.js";
import { getLeaderboard } from "../lib/api.js";

const gameModes = ["Type Battle", "CS Quiz", "Math Duel", "Code Battle"];

export function HomePage() {
  const { profile, session } = useAuth();
  const [yourRank, setYourRank] = useState<string>("Loading...");

  useEffect(() => {
    if (!session) return;
    let active = true;
    void getLeaderboard(session.access_token)
      .then(({ me }) => {
        if (!active) return;
        setYourRank(me?.rank ? `#${me.rank}` : "Unranked");
      })
      .catch(() => {
        if (active) setYourRank("Unavailable");
      });
    return () => {
      active = false;
    };
  }, [session]);

  if (!profile) return null;
  const domain = DOMAINS.find((item) => item.id === profile.domain);

  return (
    <div className="relative isolate bg-slate-950">
      <HeroActions />
      <Hero />
      <main className="home-main relative z-10 -mt-px rounded-t-[2rem] bg-slate-950 px-5 pb-16 shadow-[0_-20px_70px_rgba(0,0,0,0.35)] sm:rounded-t-[3rem] sm:px-10">
        <div className="mx-auto max-w-6xl">
          <section aria-labelledby="welcome-heading">
            <p className="text-sm font-semibold uppercase tracking-[0.2em] text-cyan-300">
              Player home
            </p>
            <h2
              className="mt-3 text-3xl font-bold text-white sm:text-4xl"
              id="welcome-heading"
            >
              Welcome, {profile.username}
            </h2>
            <p className="mt-2 text-slate-400">
              Your profile is ready. More arena features will appear here.
            </p>
            <div className="mt-8 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <Stat label="Title" value={titleForLevel(profile.level)} />
              <Stat label="Domain" value={domain?.name ?? profile.domain} />
              <Stat label="Level" value={String(profile.level)} />
              <Stat label="XP" value={profile.xp.toLocaleString()} />
            </div>
            <XpProgress xp={profile.xp} level={profile.level} />
            <p className="mt-3 text-sm text-slate-400">
              Your rank:{" "}
              <Link
                className="font-semibold text-cyan-300 hover:text-cyan-200"
                to="/leaderboard"
              >
                {yourRank}
              </Link>
              {profile.xp === 0 && (
                <span className="ml-2">Play a match to get ranked.</span>
              )}
            </p>
            <div className="mt-7 flex flex-wrap gap-3">
              <Link
                className="rounded-xl bg-cyan-300 px-5 py-3 font-semibold text-slate-950 transition hover:bg-cyan-200"
                to="/rooms/create"
              >
                Create room
              </Link>
              <Link
                className="rounded-xl border border-slate-700 bg-slate-900 px-5 py-3 font-semibold text-white transition hover:border-slate-500"
                to="/rooms/join"
              >
                Join with code
              </Link>
            </div>
          </section>

          <section aria-labelledby="modes-heading" className="mt-14 sm:mt-20">
            <div className="mb-5">
              <p className="text-sm font-semibold uppercase tracking-[0.2em] text-cyan-300">
                Choose your mode
              </p>
              <h2
                className="mt-2 text-2xl font-bold text-white"
                id="modes-heading"
              >
                The arena
              </h2>
            </div>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {gameModes.map((mode) =>
                mode === "CS Quiz" ? (
                  <Link
                    className="flex min-h-36 flex-col items-start justify-between rounded-2xl border border-cyan-500/40 bg-slate-900 p-5 text-left transition hover:border-cyan-300"
                    key={mode}
                    to="/rooms/create?mode=cs-quiz"
                  >
                    <span className="text-lg font-semibold text-white">
                      {mode}
                    </span>
                    <span className="rounded-full border border-cyan-400/50 px-3 py-1 text-xs font-semibold uppercase tracking-wider text-cyan-200">
                      Play now
                    </span>
                  </Link>
                ) : (
                  <button
                    className="flex min-h-36 cursor-not-allowed flex-col items-start justify-between rounded-2xl border border-slate-800 bg-slate-900 p-5 text-left opacity-70"
                    disabled
                    key={mode}
                    type="button"
                  >
                    <span className="text-lg font-semibold text-white">
                      {mode}
                    </span>
                    <span className="rounded-full border border-slate-700 px-3 py-1 text-xs font-semibold uppercase tracking-wider text-slate-400">
                      Coming soon
                    </span>
                  </button>
                ),
              )}
            </div>
          </section>
        </div>
      </main>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl border border-slate-800 bg-slate-900 p-4 sm:p-5">
      <p className="text-sm text-slate-400">{label}</p>
      <p className="mt-2 break-words text-lg font-bold text-white sm:text-xl">
        {value}
      </p>
    </div>
  );
}
