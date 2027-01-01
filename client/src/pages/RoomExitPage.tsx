import "./RoomOutcome.css";
import { ArrowLeft, CircleUserRound, Trophy } from "lucide-react";
import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { useSocket } from "../socket/SocketProvider.js";

export function RoomExitPage() {
  const { roomStore } = useSocket();
  const message = roomStore.kind === "ended" ? roomStore.message : "";

  return (
    <main className="room-outcome">
      <section className="room-departure">
        <h1>You have left the room</h1>
        {message && message !== "You left the room." && (
          <p aria-live="polite" className="mt-4 text-zinc-300">
            {message}
          </p>
        )}
        <nav aria-label="Choose where to go next">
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
      className={primary ? "outcome-action is-primary" : "outcome-action"}
      to={to}
    >
      {children}
      {label}
    </Link>
  );
}
