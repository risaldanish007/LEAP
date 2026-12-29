import {
  ChartNoAxesColumnIncreasing,
  LogOut,
  Settings2,
  UserRound,
} from "lucide-react";
import { Link } from "react-router-dom";
import { supabase } from "../lib/supabase.js";

const heroLinks = [
  { label: "Profile", to: "/profile", Icon: UserRound },
  {
    label: "Leaderboard",
    to: "/leaderboard",
    Icon: ChartNoAxesColumnIncreasing,
  },
  { label: "Settings", to: "/settings", Icon: Settings2 },
];

export function HeroActions({ isScrolled }: { isScrolled: boolean }) {
  return (
    <nav
      aria-label="Quick links"
      className={`hero-actions pointer-events-none fixed inset-x-0 z-50 flex justify-center ${isScrolled ? "hero-actions--compact" : ""}`}
    >
      <div className="hero-actions-items grid grid-cols-4 items-start gap-3">
        {heroLinks.map(({ label, to, Icon }) => (
          <Link
            aria-label={label}
            title={label}
            className="hero-action-item glass-icon-link pointer-events-auto group flex flex-col items-center gap-1 rounded-xl text-zinc-300 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-white"
            key={label}
            to={to}
          >
            <span className="glass-icon-tile relative flex size-11 items-center justify-center rounded-xl border sm:size-12">
              <Icon aria-hidden="true" className="size-5" strokeWidth={1.55} />
            </span>
            <span className="hero-action-label text-[11px] font-medium leading-tight text-slate-200">
              {label}
            </span>
          </Link>
        ))}
        <button
          aria-label="Log out"
          title="Log out"
          className="hero-action-item glass-icon-link pointer-events-auto group flex flex-col items-center gap-1 rounded-xl text-zinc-300 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-white"
          onClick={() => void supabase.auth.signOut()}
          type="button"
        >
          <span className="glass-icon-tile relative flex size-11 items-center justify-center rounded-xl border sm:size-12">
            <LogOut aria-hidden="true" className="size-5" strokeWidth={1.55} />
          </span>
          <span className="hero-action-label text-[11px] font-medium leading-tight text-slate-200">
            Log out
          </span>
        </button>
      </div>
    </nav>
  );
}
