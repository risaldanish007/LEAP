const LETTERS = [
  { char: "L", delay: "0ms" },
  { char: "E", delay: "90ms" },
  { char: "A", delay: "180ms" },
  { char: "P", delay: "270ms" },
] as const;

export function LeapWordmark() {
  return (
    <div className="group relative z-10 flex w-full max-w-[96vw] items-center justify-center px-4 sm:px-8">
      {/* Fine editorial cap-height & baseline hairlines */}
      <div className="relative w-fit max-w-full border-y border-white/[0.08] px-8 py-6 transition-colors duration-500 group-hover:border-white/[0.16] sm:px-14 sm:py-8">
        {/* Restrained electric-lime registration ticks */}
        <span
          aria-hidden="true"
          className="absolute -top-[2px] -left-[2px] h-1 w-1 bg-[#bef264]/60 transition-opacity duration-500 group-hover:bg-[#bef264]"
        />
        <span
          aria-hidden="true"
          className="absolute -top-[2px] -right-[2px] h-1 w-1 bg-[#bef264]/60 transition-opacity duration-500 group-hover:bg-[#bef264]"
        />
        <span
          aria-hidden="true"
          className="absolute -bottom-[2px] -left-[2px] h-1 w-1 bg-[#bef264]/60 transition-opacity duration-500 group-hover:bg-[#bef264]"
        />
        <span
          aria-hidden="true"
          className="absolute -right-[2px] -bottom-[2px] h-1 w-1 bg-[#bef264]/60 transition-opacity duration-500 group-hover:bg-[#bef264]"
        />

        <h1
          style={{
            fontFamily: '"Planet Kosmos", sans-serif',
            textShadow: "0 12px 40px rgba(0, 0, 0, 0.85)",
          }}
          className="flex select-none items-baseline justify-center gap-[0.14em] text-[clamp(3.25rem,14vw,11.5rem)] leading-[1.25] font-normal tracking-[0.04em] text-zinc-100 transition-all duration-700 ease-out group-hover:gap-[0.18em]"
        >
          {LETTERS.map(({ char, delay }) => (
            <span
              key={char}
              className="-mx-[0.25em] overflow-hidden px-[0.25em] py-[0.22em]"
            >
              <span
                style={{ animationDelay: delay }}
                className="leap-editorial-letter"
              >
                {char}
              </span>
            </span>
          ))}
        </h1>
      </div>
    </div>
  );
}
