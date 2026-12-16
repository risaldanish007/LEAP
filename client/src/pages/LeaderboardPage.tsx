import { Link } from "react-router-dom";

export function LeaderboardPage() {
  return (
    <main className="mx-auto flex min-h-screen max-w-3xl flex-col items-start justify-center px-5 pb-12 pt-24 sm:px-10">
      <p className="text-sm font-semibold uppercase tracking-[0.2em] text-cyan-300">
        Leaderboard
      </p>
      <h1 className="mt-3 text-3xl font-bold text-white">Coming soon</h1>
      <Link
        className="mt-6 text-sm font-semibold text-cyan-300 hover:text-cyan-200"
        to="/"
      >
        Back home
      </Link>
    </main>
  );
}
