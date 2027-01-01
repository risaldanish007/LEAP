import { useEffect, useRef } from "react";
import { DigitalEnvironment } from "./DigitalEnvironment.js";
import { LeapWordmark } from "./LeapWordmark.js";

export function Hero({
  onScrolledPastHero,
}: {
  onScrolledPastHero: (scrolled: boolean) => void;
}) {
  const heroRef = useRef<HTMLElement>(null);
  const environmentRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const hero = heroRef.current;
    const environment = environmentRef.current;
    if (!hero || !environment) return;

    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
    let frame = 0;
    let wasPastHero = false;
    const syncScrollState = () => {
      const isPastHero = window.scrollY >= hero.offsetHeight * 0.8;
      if (isPastHero !== wasPastHero) {
        wasPastHero = isPastHero;
        onScrolledPastHero(isPastHero);
      }
    };
    const updatePortal = () => {
      frame = 0;
      syncScrollState();
      if (reducedMotion.matches) return;
      const progress = Math.min(
        Math.max(window.scrollY / Math.max(hero.offsetHeight, 1), 0),
        1,
      );
      environment.style.setProperty(
        "--portal-scroll-scale",
        String(1 + progress * 0.22),
      );
      environment.style.setProperty(
        "--portal-scroll-opacity",
        String(1 - progress * 0.88),
      );
    };
    const onScroll = () => {
      if (!frame) frame = window.requestAnimationFrame(updatePortal);
    };
    const onMotionChange = () => {
      syncScrollState();
      if (reducedMotion.matches) {
        environment.style.setProperty("--portal-scroll-scale", "1");
        environment.style.setProperty("--portal-scroll-opacity", "1");
      } else {
        onScroll();
      }
    };

    onMotionChange();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll, { passive: true });
    reducedMotion.addEventListener("change", onMotionChange);
    return () => {
      window.cancelAnimationFrame(frame);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
      reducedMotion.removeEventListener("change", onMotionChange);
    };
  }, [onScrolledPastHero]);

  return (
    <section
      ref={heroRef}
      className="sticky top-0 z-0 isolate flex h-[100svh] items-center justify-center overflow-hidden bg-black px-4 text-center"
    >
      <div
        ref={environmentRef}
        className="portal-scroll-layer"
        aria-hidden="true"
      >
        <DigitalEnvironment />
      </div>
      <div
        aria-hidden="true"
        className="hero-scanlines pointer-events-none absolute inset-0 z-[2]"
      />
      <LeapWordmark />
      <div className="hero-scroll-indicator" aria-hidden="true">
        <span>Scroll</span>
        <span className="hero-scroll-chevrons">
          <i />
          <i />
        </span>
      </div>
    </section>
  );
}
