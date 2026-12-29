import { ArrowLeft, CircleUserRound, Trophy } from "lucide-react";
import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { useSocket } from "../socket/SocketProvider.js";

export function RoomExitPage() {
  const { roomStore } = useSocket();
  const message =
    roomStore.kind === "ended"
      ? roomStore.message
      : "You are outside the room. Choose where to go next.";

  return (
    <main className="arena-page mx-auto flex min-h-screen max-w-3xl flex-col justify-center px-5 pb-12 pt-24 sm:px-10">
      <section className="arena-panel rounded-3xl border border-slate-800 bg-slate-900/80 p-7 shadow-2xl shadow-cyan-950/20 sm:p-10">
        <p className="arena-eyebrow text-sm font-semibold uppercase tracking-[0.2em] text-cyan-300">
          <span aria-hidden="true" className="arena-status-led" />
          Arena navigation
        </p>
        <h1 className="mt-4 text-3xl font-bold text-white sm:text-4xl">
          You have left the room
        </h1>
        <p aria-live="polite" className="mt-3 text-slate-400">
          {message}
        </p>

        <nav aria-label="Choose where to go next" className="mt-8 grid gap-3">
          <ExitLink to="/" label="Back to Arena" primary>
            <ArrowLeft aria-hidden="true" className="size-5" />
          </ExitLink>
          <ExitLink to="/leaderboard" label="Leaderboard">
            <Trophy aria-hidden="true" className="size-5" />
          </ExitLink>
          <ExitLink to="/profile" label="My Profile">
            <CircleUserRound aria-hidden="true" className="size-5" />
          </ExitLink>
        </nav>
      </section>
    </main>
  );
}

function ExitLink({
  children,
  label,
  primary = false,
  to,
}: {
  children: ReactNode;
  label: string;
  primary?: boolean;
  to: string;
}) {
  return (
    <Link
      className={`flex items-center gap-3 rounded-xl border px-5 py-4 font-semibold transition ${
        primary
          ? "arena-primary-button border-cyan-300 bg-cyan-300 text-slate-950 hover:bg-cyan-200"
          : "border-slate-700 bg-slate-950 text-slate-200 hover:border-cyan-500 hover:text-white"
      }`}
      to={to}
    >
      {children}
      {label}
    </Link>
  );
}
