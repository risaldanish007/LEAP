export function GeekCodeCard() {
  return (
    <div
      aria-disabled="true"
      className="arena-preview-card group relative h-[28rem] w-full overflow-hidden rounded-2xl border border-white/[0.08] bg-[#0e0e11] p-7 shadow-[0_20px_50px_-20px_rgba(0,0,0,0.85)] select-none transition-colors duration-300 hover:border-white/[0.15]"
    >
      <span className="arena-coming-soon">Coming soon</span>
      <div className="relative flex h-full flex-col items-center justify-center text-center">
        {/* Title row with framing braces and subtle centered slash */}
        <div className="relative flex items-center justify-center transition-transform duration-300 group-hover:-translate-y-1">
          {/* Subtle centered slash integrated behind the title */}
          <span
            aria-hidden="true"
            className="pointer-events-none absolute z-0 font-mono text-7xl leading-none font-light text-zinc-900 transition-all duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:-scale-x-100 group-hover:text-zinc-700"
          >
            /
          </span>

          {/* Left brace framing the title */}
          <span
            aria-hidden="true"
            className="relative z-10 mr-3 font-mono text-5xl leading-none font-light text-zinc-800 transition-all duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:-translate-x-2.5 group-hover:text-zinc-500"
          >
            &#123;
          </span>

          {/* Prominent foreground title */}
          <h3
            style={{
              textShadow:
                "0 2px 6px rgba(0, 0, 0, 0.9), 0 6px 18px rgba(0, 0, 0, 0.75)",
            }}
            className="relative z-10 whitespace-nowrap text-3xl font-bold tracking-tight text-zinc-100"
          >
            Code Battle
          </h3>

          {/* Right brace framing the title */}
          <span
            aria-hidden="true"
            className="relative z-10 ml-3 font-mono text-5xl leading-none font-light text-zinc-800 transition-all duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:translate-x-2.5 group-hover:text-zinc-500"
          >
            &#125;
          </span>
        </div>

        {/* Hover description */}
        <p
          style={{
            textShadow:
              "0 1px 4px rgba(0, 0, 0, 0.9), 0 4px 14px rgba(0, 0, 0, 0.75), 0 8px 24px rgba(0, 0, 0, 0.55)",
          }}
          className="relative z-10 mt-0 max-h-0 max-w-xs overflow-hidden text-sm leading-relaxed text-white opacity-0 transition-all duration-300 group-hover:mt-4 group-hover:max-h-24 group-hover:opacity-100"
        >
          Challenge your friends to solve classic coding problems.
        </p>
      </div>
    </div>
  );
}
