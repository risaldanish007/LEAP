import { useState } from "react";
import { Link } from "react-router-dom";
import { Hero } from "../components/Hero.js";
import { HeroActions } from "../components/HeroActions.js";
import { useAuth } from "../auth/AuthContext.js";
import { RevealCard } from "../components/RevealCard.js";
import { GeekCodeCard } from "../components/GeekCodeCard.js";
import { TypingArenaCard } from "../components/TypingArenaCard.js";
import { MathDuelCard } from "../components/MathDuelCard.js";
import "../components/game-cards.css";

export function HomePage() {
  const { profile } = useAuth();
  const [isScrolledPastHero, setIsScrolledPastHero] = useState(false);
  if (!profile) return null;

  return (
    <div className="relative isolate bg-black">
      <HeroActions isScrolled={isScrolledPastHero} />
      <Hero onScrolledPastHero={setIsScrolledPastHero} />
      <main className="home-main relative z-10 -mt-8 rounded-t-[2rem] border-t border-white/[0.04] bg-black px-5 pb-16 shadow-[0_-20px_70px_rgba(0,0,0,0.35)] sm:rounded-t-[3rem] sm:px-10">
        <div className="mx-auto max-w-6xl">
          <h2 className="text-3xl font-bold text-white sm:text-4xl">
            Up for today&apos;s challenge, {profile.username}?
          </h2>
          <div className="mt-7 flex flex-wrap gap-3">
            <Link
              className="rounded-xl bg-white px-5 py-3 font-semibold text-black transition hover:bg-zinc-200"
              to="/rooms/create"
            >
              Create room
            </Link>
            <Link
              className="rounded-xl border border-zinc-700 bg-zinc-950 px-5 py-3 font-semibold text-white transition hover:border-zinc-500"
              to="/rooms/join"
            >
              Join with code
            </Link>
          </div>
          <section
            aria-label="Choose a game mode"
            className="mt-14 grid gap-6 sm:grid-cols-2 lg:grid-cols-4"
          >
            <Link
              className="block min-w-0 rounded-2xl focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-white"
              to="/rooms/create?mode=cs-quiz"
              aria-label="Play CS Quiz"
            >
              <RevealCard
                title="CS Quiz"
                description="Challenge a friend to check your general knowledge in computer science."
                radius={100}
                featherIntensity={100}
                baseTextOpacity={0.05}
                spotlightIntensity={0.5}
              />
            </Link>
            <div className="min-w-0" aria-label="Geek Code, coming soon">
              <GeekCodeCard />
            </div>
            <Link
              className="block min-w-0 cursor-pointer rounded-2xl focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-white"
              to="/rooms/create?mode=type-battle"
              aria-label="Play Type Battle"
            >
              <TypingArenaCard />
            </Link>
            <div className="min-w-0" aria-label="Math Duel, coming soon">
              <MathDuelCard />
            </div>
          </section>
        </div>
      </main>
    </div>
  );
}
