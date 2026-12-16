import { LogOut, Settings, Trophy, User } from "lucide-react";
import { Link } from "react-router-dom";
import { supabase } from "../lib/supabase.js";

const heroLinks = [
  { label: "Profile", to: "/profile", Icon: User },
  { label: "Leaderboard", to: "/leaderboard", Icon: Trophy },
  { label: "Settings", to: "/settings", Icon: Settings },
];

export function HeroActions() {
  return (
    <nav
      aria-label="Quick links"
      className="hero-actions pointer-events-none fixed inset-x-0 z-50 flex justify-center"
    >
      <div className="flex items-start gap-2">
        {heroLinks.map(({ label, to, Icon }) => (
          <Link
            aria-label={label}
            className="glass-icon-link pointer-events-auto group flex flex-col items-center gap-1 rounded-2xl text-slate-100 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-cyan-200"
            key={label}
            to={to}
          >
            <span className="glass-icon-tile relative flex size-11 items-center justify-center overflow-hidden rounded-2xl border border-white/40 bg-white/10 shadow-xl backdrop-blur-xl sm:size-12">
              <span
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-2 top-0 h-px bg-gradient-to-r from-transparent via-white/70 to-transparent"
              />
              <Icon aria-hidden="true" className="size-5" strokeWidth={1.8} />
            </span>
            <span className="text-[11px] font-medium leading-tight text-slate-200">
              {label}
            </span>
          </Link>
        ))}
        <button
          aria-label="Log out"
          className="glass-icon-link pointer-events-auto group flex flex-col items-center gap-1 rounded-2xl text-slate-100 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-cyan-200"
          onClick={() => void supabase.auth.signOut()}
          type="button"
        >
          <span className="glass-icon-tile relative flex size-11 items-center justify-center overflow-hidden rounded-2xl border border-white/40 bg-white/10 shadow-xl backdrop-blur-xl sm:size-12">
            <span
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-2 top-0 h-px bg-gradient-to-r from-transparent via-white/70 to-transparent"
            />
            <LogOut aria-hidden="true" className="size-5" strokeWidth={1.8} />
          </span>
          <span className="text-[11px] font-medium leading-tight text-slate-200">
            Log out
          </span>
        </button>
      </div>
    </nav>
  );
}
