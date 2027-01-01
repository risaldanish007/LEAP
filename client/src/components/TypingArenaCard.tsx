import { useCallback, useEffect, useRef, useState } from "react";
import { useMotionPreference } from "./MotionPreference.js";
import type { PointerEvent as ReactPointerEvent } from "react";

const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz";
const COLS = 14;
const ROWS = 18;
const TOTAL_CHARS = COLS * ROWS;

const SIZE_CLASSES = ["text-[11px]", "text-xs", "text-[13px]"];
const TONE_CLASSES = [
  "text-zinc-800/75",
  "text-zinc-700/50",
  "text-zinc-800/50",
  "text-zinc-700/35",
];
const OFFSET_CLASSES = [
  "translate-y-0",
  "-translate-y-px",
  "translate-y-px",
  "-translate-x-px",
  "translate-x-px",
];

interface CharNode {
  char: string;
  sizeClass: string;
  toneClass: string;
  offsetClass: string;
}

function createInitialChars(): CharNode[] {
  return Array.from({ length: TOTAL_CHARS }, (_, i) => ({
    char: ALPHABET[(i * 11 + (i % 7) * 5) % ALPHABET.length],
    sizeClass: SIZE_CLASSES[(i * 5 + 1) % SIZE_CLASSES.length],
    toneClass: TONE_CLASSES[(i * 3 + 1) % TONE_CLASSES.length],
    offsetClass: OFFSET_CLASSES[(i * 7 + 2) % OFFSET_CLASSES.length],
  }));
}

export function TypingArenaCard() {
  const { reduced } = useMotionPreference();
  const [isHovered, setIsHovered] = useState(false);
  const [chars, setChars] = useState<CharNode[]>(createInitialChars);

  const cardRef = useRef<HTMLDivElement | null>(null);
  const rippleRef = useRef<HTMLDivElement | null>(null);
  const lastRippleRef = useRef<{ x: number; y: number; time: number }>({
    x: -999,
    y: -999,
    time: 0,
  });

  const triggerRipple = useCallback(
    (clientX: number, clientY: number) => {
      const card = cardRef.current;
      const ripple = rippleRef.current;
      if (!card || !ripple) return;

      const rect = card.getBoundingClientRect();
      const x = clientX - rect.left;
      const y = clientY - rect.top;

      ripple.style.setProperty("--ripple-x", `${x.toFixed(1)}px`);
      ripple.style.setProperty("--ripple-y", `${y.toFixed(1)}px`);

      if (reduced) return;

      ripple.animate(
        [
          { "--ripple-r": "0px", opacity: 1 },
          { "--ripple-r": "230px", opacity: 0.95, offset: 0.5 },
          { "--ripple-r": "380px", opacity: 0.5, offset: 0.8 },
          { "--ripple-r": "480px", opacity: 0 },
        ] as Keyframe[],
        {
          duration: 3000,
          easing: "cubic-bezier(0.22, 1, 0.36, 1)",
          fill: "forwards",
        },
      );

      lastRippleRef.current = { x, y, time: performance.now() };
    },
    [reduced],
  );

  const handlePointerEnter = useCallback(
    (e: ReactPointerEvent<HTMLDivElement>) => {
      setIsHovered(true);
      triggerRipple(e.clientX, e.clientY);
    },
    [triggerRipple],
  );

  const handlePointerMove = useCallback(
    (e: ReactPointerEvent<HTMLDivElement>) => {
      const card = cardRef.current;
      if (!card) return;
      const rect = card.getBoundingClientRect();
      const x = e.clientX - rect.left;
      const y = e.clientY - rect.top;
      const dx = x - lastRippleRef.current.x;
      const dy = y - lastRippleRef.current.y;
      const dist = Math.hypot(dx, dy);
      const elapsed = performance.now() - lastRippleRef.current.time;

      if (dist > 75 && elapsed > 800) {
        triggerRipple(e.clientX, e.clientY);
      }
    },
    [triggerRipple],
  );

  useEffect(() => {
    if (!isHovered) return;
    if (reduced) return;

    const interval = window.setInterval(() => {
      setChars((prev) =>
        prev.map((node) => {
          if (Math.random() < 0.12) {
            return {
              ...node,
              char: ALPHABET[Math.floor(Math.random() * ALPHABET.length)],
            };
          }
          return node;
        }),
      );
    }, 90);

    return () => window.clearInterval(interval);
  }, [isHovered, reduced]);

  return (
    <div
      ref={cardRef}
      onPointerEnter={handlePointerEnter}
      onPointerMove={handlePointerMove}
      onPointerLeave={() => setIsHovered(false)}
      className="group relative h-[28rem] w-full overflow-hidden rounded-2xl border border-white/[0.08] bg-[#0e0e11] p-7 shadow-[0_20px_50px_-20px_rgba(0,0,0,0.85)] select-none transition-colors duration-300 hover:border-white/[0.15]"
    >
      {/* Base muted alphabetic grid with subtle ambient breathing on hover */}
      <div
        aria-hidden="true"
        className="typing-ambient-grid pointer-events-none absolute inset-0 z-0 grid grid-cols-14 grid-rows-[repeat(18,minmax(0,1fr))] p-2 font-mono opacity-75 transition-all duration-700 ease-out"
      >
        {chars.map((node, idx) => (
          <span
            key={idx}
            className={`flex items-center justify-center transition-colors duration-300 ${node.sizeClass} ${node.toneClass} ${node.offsetClass}`}
          >
            {node.char}
          </span>
        ))}
      </div>

      {/* Circular ripple highlight layer */}
      <div
        ref={rippleRef}
        aria-hidden="true"
        className="typing-ripple-layer pointer-events-none absolute inset-0 z-[1] grid grid-cols-14 grid-rows-[repeat(18,minmax(0,1fr))] p-2 font-mono"
      >
        {chars.map((node, idx) => (
          <span
            key={idx}
            className={`flex items-center justify-center font-semibold text-white ${node.sizeClass} ${node.offsetClass}`}
          >
            {node.char}
          </span>
        ))}
      </div>

      {/* Prominent foreground heading & hover description */}
      <div className="relative z-10 flex h-full flex-col items-center justify-center text-center">
        <h3
          style={{
            textShadow:
              "0 2px 6px rgba(0, 0, 0, 0.95), 0 6px 18px rgba(0, 0, 0, 0.85), 0 12px 32px rgba(0, 0, 0, 0.7)",
          }}
          className="text-3xl font-bold tracking-tight text-zinc-100 transition-transform duration-300 group-hover:-translate-y-1"
        >
          TYPING ARENA
        </h3>
        <p
          style={{
            textShadow:
              "0 1px 4px rgba(0, 0, 0, 0.95), 0 4px 14px rgba(0, 0, 0, 0.85), 0 8px 24px rgba(0, 0, 0, 0.65)",
          }}
          className="mt-0 max-h-0 max-w-xs overflow-hidden text-sm leading-relaxed text-white opacity-0 transition-all duration-300 group-hover:mt-3 group-hover:max-h-24 group-hover:opacity-100"
        >
          Challenge your friend on a WPM battle
        </p>
      </div>
    </div>
  );
}
