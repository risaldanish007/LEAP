import { Settings, Trophy, User } from "lucide-react";
import { Link } from "react-router-dom";

const heroLinks = [
  { label: "Profile", to: "/profile", Icon: User },
  { label: "Leaderboard", to: "/leaderboard", Icon: Trophy },
  { label: "Settings", to: "/settings", Icon: Settings },
];

export function Hero() {
  return (
    <section className="sticky top-0 z-0 isolate flex h-[100svh] items-center justify-center overflow-hidden bg-gradient-to-br from-slate-950 via-indigo-950 to-slate-900 px-4 text-center">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -left-24 top-[18%] size-[min(65vw,36rem)] rounded-full bg-cyan-500/25 blur-3xl"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -right-28 top-[28%] size-[min(60vw,34rem)] rounded-full bg-fuchsia-500/20 blur-3xl"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute bottom-[-18rem] left-[30%] size-[min(60vw,35rem)] rounded-full bg-violet-500/25 blur-3xl"
      />
      <div className="relative z-10 flex flex-col items-center">
        <h1 className="mb-7 text-[clamp(5rem,24vw,20rem)] font-black leading-none tracking-[-0.08em] text-white sm:mb-10">
          LEAP
        </h1>
        <nav aria-label="Quick links" className="flex items-start gap-6">
          {heroLinks.map(({ label, to, Icon }) => (
            <Link
              aria-label={label}
              className="glass-icon-link group flex flex-col items-center gap-2 rounded-3xl px-1 py-1 text-slate-100 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-cyan-200"
              key={label}
              to={to}
            >
              <span className="glass-icon-tile relative flex size-16 items-center justify-center overflow-hidden rounded-3xl border border-white/20 bg-white/10 shadow-xl backdrop-blur-xl sm:size-20">
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-x-3 top-0 h-px bg-gradient-to-r from-transparent via-white/70 to-transparent"
                />
                <Icon
                  aria-hidden="true"
                  className="size-7 sm:size-8"
                  strokeWidth={1.7}
                />
              </span>
              <span className="text-xs font-medium text-slate-200 sm:text-sm">
                {label}
              </span>
            </Link>
          ))}
        </nav>
      </div>
      <p className="absolute bottom-8 left-1/2 z-10 -translate-x-1/2 text-xs font-semibold uppercase tracking-[0.3em] text-slate-300">
        Scroll
      </p>
    </section>
  );
}
