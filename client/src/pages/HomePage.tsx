import { useEffect, useRef, useState } from "react";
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
  const arenaSectionRef = useRef<HTMLElement>(null);
  const [arenasVisible, setArenasVisible] = useState(false);

  useEffect(() => {
    const section = arenaSectionRef.current;
    if (!section) return;
    if (!("IntersectionObserver" in window)) {
      setArenasVisible(true);
      return;
    }

    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          setArenasVisible(true);
          observer.disconnect();
        }
      },
      { threshold: 0.12 },
    );

    observer.observe(section);
    return () => observer.disconnect();
  }, []);

  if (!profile) return null;

  return (
    <div className="relative isolate bg-black">
      <HeroActions isScrolled={isScrolledPastHero} />
      <Hero onScrolledPastHero={setIsScrolledPastHero} />
      <main
        ref={arenaSectionRef}
        className="home-main home-arena-section relative z-10 -mt-8 rounded-t-[2rem] border-t border-white/[0.08] bg-[#0a0a0c] px-5 pb-16 shadow-[0_-24px_80px_rgba(0,0,0,0.72)] sm:rounded-t-[3rem] sm:px-10"
      >
        <div
          aria-hidden="true"
          className="home-grid-base pointer-events-none absolute inset-0"
        />
        <div
          aria-hidden="true"
          className="home-grid-wave pointer-events-none absolute inset-0"
        />
        <div
          className={`relative z-10 mx-auto max-w-7xl transition-all duration-700 ease-out ${
            arenasVisible
              ? "translate-y-0 opacity-100"
              : "translate-y-6 opacity-0"
          }`}
        >
          <header className="home-arena-heading mb-6 max-w-2xl">
            <h2 className="text-3xl font-semibold tracking-tight text-zinc-50 sm:text-4xl">
              Choose Your Arena
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-zinc-400 sm:text-base">
              Four challenges. One arena. How far can you go, {profile.username}
              ?
            </p>
          </header>
          <div className="home-arena-actions mb-7 flex flex-wrap items-center gap-3">
            <Link
              className="home-primary-action inline-flex min-h-12 min-w-[176px] items-center justify-center rounded-xl border px-6 py-3 font-mono text-xs font-semibold tracking-[0.18em] uppercase"
              to="/rooms/create"
            >
              <span>Create room</span>
            </Link>
            <Link
              className="home-secondary-action inline-flex min-h-12 min-w-[176px] items-center justify-center rounded-xl border border-white/[0.12] bg-transparent px-6 py-3 font-mono text-xs font-semibold tracking-[0.18em] text-zinc-100 uppercase"
              to="/rooms/join"
            >
              Join room
            </Link>
          </div>
          <section
            aria-label="Choose your arena"
            className="home-arena-grid grid gap-5 sm:grid-cols-2 lg:grid-cols-4"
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
            <div className="min-w-0" aria-label="Code Battle, coming soon">
              <GeekCodeCard />
            </div>
            <Link
              className="block min-w-0 cursor-pointer rounded-2xl focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-white"
              to="/rooms/create?mode=type-battle"
              aria-label="Play Type Battle"
            >
              <TypingArenaCard />
            </Link>
            <Link
              className="block min-w-0 rounded-2xl focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-white"
              to="/rooms/create?mode=math-duel"
              aria-label="Play Math Duel"
            >
              <MathDuelCard />
            </Link>
          </section>
        </div>
      </main>
    </div>
  );
}
