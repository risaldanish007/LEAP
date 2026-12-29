import type { CSSProperties } from "react";
import { useCursorPosition } from "../hooks/useCursorPosition";

export interface RevealCardProps {
  title: string;
  description: string;
  radius: number;
  featherIntensity: number;
  baseTextOpacity: number;
  spotlightIntensity: number;
}

const CS_TERMS = [
  "Python",
  "JavaScript",
  "Algorithms",
  "Data Structures",
  "Operating Systems",
  "Database",
  "Networking",
  "HTTP",
  "APIs",
  "Binary",
  "Compiler",
  "Memory Management",
  "Artificial Intelligence",
  "Machine Learning",
  "Recursion",
  "Stack",
  "Queue",
  "Linked List",
  "Hashing",
  "Encryption",
  "Cloud Computing",
  "Linux",
  "Git",
  "Distributed Systems",
  "REST API",
  "SQL",
  "React",
  "Django",
];

const ROW_COUNT = 26;

function buildDenseRow(rowIndex: number): string {
  const offset = (rowIndex * 5) % CS_TERMS.length;
  const rotated = [...CS_TERMS.slice(offset), ...CS_TERMS.slice(0, offset)];
  return rotated.join(" · ");
}

export function RevealCard({
  title,
  description,
  radius,
  featherIntensity,
  baseTextOpacity,
  spotlightIntensity,
}: RevealCardProps) {
  const { ref, isTouchRevealed, handlers } =
    useCursorPosition<HTMLDivElement>();

  // Higher featherIntensity -> smaller solid inner core (more gradual falloff)
  const featherInner = Math.max(0, Math.round(55 - featherIntensity * 0.55));

  const cardStyle = {
    "--spotlight-radius": `${radius}px`,
    "--feather-inner": `${featherInner}%`,
    "--base-text-opacity": baseTextOpacity,
    "--spotlight-intensity": spotlightIntensity,
  } as CSSProperties;

  const renderTypographyGrid = (className: string) => (
    <div
      aria-hidden="true"
      className={`pointer-events-none absolute inset-0 flex flex-col justify-between overflow-hidden px-3 py-2 font-mono text-[10px] leading-[1.15] font-medium tracking-[0.06em] uppercase select-none ${className}`}
    >
      {Array.from({ length: ROW_COUNT }).map((_, idx) => (
        <div
          key={idx}
          className="whitespace-nowrap"
          style={{
            transform: `translateX(${idx % 2 === 0 ? "0px" : "-18px"})`,
          }}
        >
          {buildDenseRow(idx)}
        </div>
      ))}
    </div>
  );

  return (
    <div
      ref={ref}
      style={cardStyle}
      data-revealed={isTouchRevealed ? "true" : "false"}
      {...handlers}
      className="flashlight-card group relative h-[28rem] w-full overflow-hidden rounded-2xl border border-white/[0.08] bg-[#0e0e11] p-7 shadow-[0_20px_50px_-20px_rgba(0,0,0,0.85)] select-none transition-colors duration-300 hover:border-white/[0.15]"
    >
      {/* Ambient spotlight glow on card surface */}
      <div
        aria-hidden="true"
        className="flashlight-glow pointer-events-none absolute inset-0 z-0"
      />

      {/* Base repeated typography (nearly invisible) */}
      {renderTypographyGrid("flashlight-base-text z-0 text-zinc-400")}

      {/* Illuminated repeated typography (feathered radial-gradient mask) */}
      {renderTypographyGrid("flashlight-beam-text z-0 text-zinc-100")}

      {/* Stationary, centered foreground card content */}
      <div className="relative z-10 flex h-full flex-col items-center justify-center text-center">
        <h3
          style={{
            textShadow:
              "0 2px 6px rgba(0, 0, 0, 0.9), 0 6px 18px rgba(0, 0, 0, 0.75), 0 12px 32px rgba(0, 0, 0, 0.6)",
          }}
          className="text-3xl font-bold tracking-tight text-zinc-100 transition-transform duration-300 group-hover:-translate-y-1"
        >
          {title}
        </h3>
        <p
          style={{
            textShadow:
              "0 1px 4px rgba(0, 0, 0, 0.9), 0 4px 14px rgba(0, 0, 0, 0.75), 0 8px 24px rgba(0, 0, 0, 0.55)",
          }}
          className="mt-0 max-h-0 max-w-xs overflow-hidden text-sm leading-relaxed text-white opacity-0 transition-all duration-300 group-hover:mt-3 group-hover:max-h-24 group-hover:opacity-100"
        >
          {description}
        </p>
      </div>
    </div>
  );
}
