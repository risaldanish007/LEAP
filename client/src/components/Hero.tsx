import { useEffect, useRef } from "react";
import { DigitalPortal } from "./DigitalPortal.js";

export function Hero({
  onScrolledPastHero,
}: {
  onScrolledPastHero: (scrolled: boolean) => void;
}) {
  const heroRef = useRef<HTMLElement>(null);
  const portalRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const hero = heroRef.current;
    const portal = portalRef.current;
    if (!hero || !portal) return;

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
      portal.style.setProperty(
        "--portal-scroll-scale",
        String(1 + progress * 0.22),
      );
      portal.style.setProperty(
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
        portal.style.setProperty("--portal-scroll-scale", "1");
        portal.style.setProperty("--portal-scroll-opacity", "1");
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
      <div ref={portalRef} className="portal-scroll-layer" aria-hidden="true">
        <DigitalPortal />
      </div>
      <div className="hero-title-shade pointer-events-none absolute inset-0 z-[2]" />
      <div className="relative z-10 flex flex-col items-center">
        <h1 className="hero-wordmark text-[clamp(5rem,24vw,20rem)] font-extrabold leading-none text-white">
          LEAP
        </h1>
      </div>
      <div className="absolute bottom-7 left-1/2 z-20 flex -translate-x-1/2 flex-col items-center gap-1.5 text-xs font-semibold uppercase tracking-[0.3em] text-zinc-300">
        <span>Scroll</span>
        <span className="hero-scroll-chevrons" aria-hidden="true">
          <i />
          <i />
        </span>
      </div>
    </section>
  );
}
