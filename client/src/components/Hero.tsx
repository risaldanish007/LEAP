export function Hero() {
  return (
    <section className="sticky top-0 z-0 isolate flex h-[100svh] items-center justify-center overflow-hidden bg-gradient-to-br from-slate-950 via-indigo-950 to-slate-900 px-4 text-center">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -left-24 top-[18%] size-[min(65vw,36rem)] rounded-full bg-cyan-500/25 blur-3xl"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -right-28 top-[28%] size-[min(60vw,34rem)] rounded-full bg-fuchsia-500/20 blur-3xl"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute bottom-[-18rem] left-[30%] size-[min(60vw,35rem)] rounded-full bg-violet-500/25 blur-3xl"
      />
      <div className="relative z-10 flex flex-col items-center">
        <h1 className="text-[clamp(5rem,24vw,20rem)] font-black leading-none tracking-[-0.08em] text-white">
          LEAP
        </h1>
      </div>
      <p className="absolute bottom-8 left-1/2 z-10 -translate-x-1/2 text-xs font-semibold uppercase tracking-[0.3em] text-slate-300">
        Scroll
      </p>
    </section>
  );
}
