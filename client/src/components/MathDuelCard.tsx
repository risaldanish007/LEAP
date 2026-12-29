import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { CSSProperties, PointerEvent as ReactPointerEvent } from "react";

const MATH_ELEMENTS = [
  "x² + y²",
  "√16",
  "π × 2",
  "a² + b²",
  "∑ x",
  "12 ÷ 3",
  "5 × 8",
  "f(x)",
  "n!",
  "+",
  "−",
  "×",
  "÷",
  "=",
  "√",
  "π",
  "∑",
  "∞",
  "∫",
  "θ",
  "Δ",
  "²",
  "³",
  "%",
  "<",
  ">",
];

interface SymbolParticle {
  label: string;
  sx: number;
  sy: number;
  sRot: number;
  sSize: number;
  sOpacity: number;
  toneClass: string;
  delayMs: number;
  hasGlow: boolean;
  glowDuration: string;
  glowDelay: string;
}

const TONE_CLASSES = [
  "text-zinc-300",
  "text-zinc-400",
  "text-zinc-500",
  "text-zinc-200",
];

function seededRandom(seed: number): number {
  const x = Math.sin(seed * 12.9898 + 78.233) * 43758.5453;
  return x - Math.floor(x);
}

function buildParticles(): SymbolParticle[] {
  const total = 104;

  return Array.from({ length: total }, (_, i) => {
    const rx = seededRandom(i * 5 + 1);
    const ry = seededRandom(i * 5 + 2);
    const rr = seededRandom(i * 5 + 3);
    const rs = seededRandom(i * 5 + 4);
    const rg = seededRandom(i * 5 + 5);

    const sx = 0.04 + rx * 0.92;
    const sy = 0.04 + ry * 0.92;
    const label = MATH_ELEMENTS[i % MATH_ELEMENTS.length];
    const isExpression = label.length > 2;

    return {
      label,
      sx,
      sy,
      sRot: Math.round((rr - 0.5) * 44),
      sSize: isExpression ? 10 + Math.round(rs * 3) : 12 + Math.round(rs * 7),
      sOpacity: 0.3 + rs * 0.45,
      toneClass: TONE_CLASSES[i % TONE_CLASSES.length],
      delayMs: (i % 14) * 18,
      hasGlow: rg > 0.76,
      glowDuration: `${(3.2 + rs * 2.4).toFixed(1)}s`,
      glowDelay: `${(rr * 2.8).toFixed(1)}s`,
    };
  });
}

export function MathDuelCard() {
  const cardRef = useRef<HTMLDivElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const symbolsLayerRef = useRef<HTMLDivElement | null>(null);
  const textLayerRef = useRef<HTMLDivElement | null>(null);

  const [size, setSize] = useState({ width: 280, height: 448 });
  const particles = useMemo(() => buildParticles(), []);

  // Smooth 3D tilt & parallax interpolation state (no React re-renders)
  const targetRef = useRef({ nx: 0, ny: 0 });
  const currentRef = useRef({ nx: 0, ny: 0 });
  const rafRef = useRef<number | null>(null);
  const reducedMotionRef = useRef(false);

  useEffect(() => {
    reducedMotionRef.current = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;
  }, []);

  useEffect(() => {
    const el = cardRef.current;
    if (!el) return;

    const updateSize = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        setSize({ width: rect.width, height: rect.height });
      }
    };

    updateSize();
    const observer = new ResizeObserver(updateSize);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const tickTilt = useCallback(() => {
    const cur = currentRef.current;
    const tgt = targetRef.current;

    cur.nx += (tgt.nx - cur.nx) * 0.12;
    cur.ny += (tgt.ny - cur.ny) * 0.12;

    const stage = stageRef.current;
    const symbols = symbolsLayerRef.current;
    const text = textLayerRef.current;

    if (stage) {
      const rotX = (-cur.ny * 5).toFixed(2);
      const rotY = (cur.nx * 5).toFixed(2);
      stage.style.transform = `perspective(900px) rotateX(${rotX}deg) rotateY(${rotY}deg)`;
    }
    if (symbols) {
      symbols.style.transform = `translate3d(${(cur.nx * 10).toFixed(1)}px, ${(
        cur.ny * 10
      ).toFixed(1)}px, 0)`;
    }
    if (text) {
      text.style.transform = `translate3d(${(cur.nx * 4).toFixed(1)}px, ${(
        cur.ny * 4
      ).toFixed(1)}px, 0)`;
    }

    if (
      Math.abs(tgt.nx - cur.nx) > 0.002 ||
      Math.abs(tgt.ny - cur.ny) > 0.002
    ) {
      rafRef.current = requestAnimationFrame(tickTilt);
    } else {
      rafRef.current = null;
    }
  }, []);

  const startTiltLoop = useCallback(() => {
    if (reducedMotionRef.current) return;
    if (rafRef.current === null) {
      rafRef.current = requestAnimationFrame(tickTilt);
    }
  }, [tickTilt]);

  const updatePointer = useCallback(
    (e: ReactPointerEvent<HTMLDivElement>) => {
      const card = cardRef.current;
      if (!card) return;

      const rect = card.getBoundingClientRect();
      const x = e.clientX - rect.left;
      const y = e.clientY - rect.top;

      // Update spotlight coordinates
      card.style.setProperty("--cursor-x", `${x.toFixed(1)}px`);
      card.style.setProperty("--cursor-y", `${y.toFixed(1)}px`);

      // Normalized -1..1 for 3D tilt & parallax
      targetRef.current.nx = (x / rect.width) * 2 - 1;
      targetRef.current.ny = (y / rect.height) * 2 - 1;
      startTiltLoop();
    },
    [startTiltLoop],
  );

  const handlePointerLeave = useCallback(() => {
    targetRef.current.nx = 0;
    targetRef.current.ny = 0;
    startTiltLoop();
  }, [startTiltLoop]);

  useEffect(() => {
    return () => {
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
      }
    };
  }, []);

  const cxPx = size.width * 0.5;
  const cyPx = size.height * 0.5;

  // Exact spotlight settings matching the first card:
  // radius: 100px, feather: 100% (0% inner), ambient opacity: 5%, intensity: 50%
  const cardStyle = {
    "--spotlight-radius": "100px",
    "--feather-inner": "0%",
    "--base-text-opacity": 0.05,
    "--spotlight-intensity": 0.5,
  } as CSSProperties;

  return (
    <div
      ref={cardRef}
      style={cardStyle}
      onPointerEnter={updatePointer}
      onPointerMove={updatePointer}
      onPointerLeave={handlePointerLeave}
      className="flashlight-card group relative h-[28rem] w-full overflow-hidden rounded-2xl border border-white/[0.08] bg-[#0e0e11] p-7 shadow-[0_20px_50px_-20px_rgba(0,0,0,0.85)] select-none transition-colors duration-300 hover:border-white/[0.15]"
    >
      {/* Spotlight glow matching first card settings */}
      <div
        aria-hidden="true"
        className="flashlight-glow pointer-events-none absolute inset-0 z-0"
      />

      {/* 3D tilt stage scoped inside the card */}
      <div
        ref={stageRef}
        className="relative h-full w-full will-change-transform"
      >
        {/* Scattered mathematical symbols with subtle parallax */}
        <div
          ref={symbolsLayerRef}
          aria-hidden="true"
          className="pointer-events-none absolute -inset-7 z-0 will-change-transform"
        >
          {particles.map((p, idx) => {
            const sxPx = p.sx * size.width;
            const syPx = p.sy * size.height;

            return (
              <span
                key={idx}
                style={
                  {
                    "--cx": `${cxPx.toFixed(1)}px`,
                    "--cy": `${cyPx.toFixed(1)}px`,
                    "--sx": `${sxPx.toFixed(1)}px`,
                    "--sy": `${syPx.toFixed(1)}px`,
                    "--sr": `${p.sRot}deg`,
                    "--s-opacity": p.sOpacity,
                    "--glow-dur": p.glowDuration,
                    "--glow-delay": p.glowDelay,
                    fontSize: `${p.sSize}px`,
                    transitionDelay: `${p.delayMs}ms`,
                  } as CSSProperties
                }
                className={`math-particle absolute top-0 left-0 -translate-x-1/2 -translate-y-1/2 whitespace-nowrap font-mono leading-none font-medium will-change-transform ${p.toneClass} ${
                  p.hasGlow ? "math-particle--glow" : ""
                }`}
              >
                {p.label}
              </span>
            );
          })}
        </div>

        {/* Stationary title & hover-animated description with subtle parallax */}
        <div
          ref={textLayerRef}
          className="relative z-10 flex h-full flex-col items-center justify-center text-center will-change-transform"
        >
          <h3
            style={{
              textShadow:
                "0 2px 6px rgba(0, 0, 0, 0.95), 0 6px 18px rgba(0, 0, 0, 0.85), 0 12px 32px rgba(0, 0, 0, 0.7)",
            }}
            className="text-3xl font-bold tracking-tight text-zinc-100 transition-transform duration-300 group-hover:-translate-y-1"
          >
            MATH DUEL
          </h3>
          <p
            style={{
              textShadow:
                "0 1px 4px rgba(0, 0, 0, 0.95), 0 4px 14px rgba(0, 0, 0, 0.85), 0 8px 24px rgba(0, 0, 0, 0.65)",
            }}
            className="mt-0 max-h-0 max-w-xs overflow-hidden text-sm leading-relaxed text-white opacity-0 transition-all duration-300 group-hover:mt-3 group-hover:max-h-24 group-hover:opacity-100"
          >
            Test your quick thinking
          </p>
        </div>
      </div>
    </div>
  );
}
