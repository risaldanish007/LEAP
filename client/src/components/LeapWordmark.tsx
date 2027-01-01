export function LeapWordmark() {
  return (
    <div className="relative z-10 flex w-full max-w-[96vw] items-center justify-center px-4 sm:px-8">
      {/* Fine editorial cap-height & baseline hairlines */}
      <div className="relative w-fit max-w-full border-y border-white/[0.08] px-8 py-6 sm:px-14 sm:py-8">
        {/* Restrained electric-lime registration ticks */}
        <span
          aria-hidden="true"
          className="absolute -top-[2px] -left-[2px] h-1 w-1 bg-[#bef264]/60"
        />
        <span
          aria-hidden="true"
          className="absolute -top-[2px] -right-[2px] h-1 w-1 bg-[#bef264]/60"
        />
        <span
          aria-hidden="true"
          className="absolute -bottom-[2px] -left-[2px] h-1 w-1 bg-[#bef264]/60"
        />
        <span
          aria-hidden="true"
          className="absolute -right-[2px] -bottom-[2px] h-1 w-1 bg-[#bef264]/60"
        />

        <h1
          style={{
            fontFamily: '"Planet Kosmos", sans-serif',
            textShadow: "0 12px 40px rgba(0, 0, 0, 0.85)",
          }}
          className="flex select-none items-baseline justify-center gap-[0.14em] text-[clamp(3.25rem,14vw,11.5rem)] leading-[1.25] font-normal tracking-[0.04em] text-zinc-100"
        >
          {Array.from("LEAP").map((char) => (
            <span
              key={char}
              className="home-wordmark-letter -mx-[0.25em] px-[0.25em] py-[0.22em]"
            >
              <span className="inline-block">{char}</span>
            </span>
          ))}
        </h1>
      </div>
    </div>
  );
}
