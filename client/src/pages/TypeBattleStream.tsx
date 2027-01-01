import { memo, useCallback, useLayoutEffect, useRef } from "react";

interface StreamProps {
  text: string;
  typed: number;
  wrong: boolean;
}

// The arena clock renders frequently. Only update the text when its inputs change.
export const TypeBattleStream = memo(function TypeBattleStream({
  text,
  typed,
  wrong,
}: StreamProps) {
  const track = useRef<HTMLDivElement>(null);
  const previousTyped = useRef(typed);
  const previousOffset = useRef(0);

  const measure = useCallback((animate: boolean) => {
    const lines = track.current;
    if (!lines) return;
    const viewport = lines.parentElement!;
    const first = lines.querySelector(".type-battle-character");
    const cursor = lines.querySelector(".type-battle-caret")?.parentElement;
    if (!first || !cursor) return;
    // Both rects include the same transform, even during a transition.
    const distance =
      cursor.getBoundingClientRect().top - first.getBoundingClientRect().top;
    const lineHeight = viewport.getBoundingClientRect().height / 3;
    if (!lineHeight) return;
    // Keep the first two lines still, then anchor the cursor on line two.
    const offset = Math.max(0, distance - lineHeight);
    const delta = offset - previousOffset.current;
    if (Math.abs(delta) > 0.5) {
      lines.toggleAttribute(
        "data-shifting",
        animate && Math.abs(delta - lineHeight) < 0.5,
      );
      lines.style.transform = `translateY(${-offset}px)`;
      previousOffset.current = offset;
    }
  }, []);

  useLayoutEffect(() => {
    measure(typed === previousTyped.current + 1);
    previousTyped.current = typed;
  }, [measure, text, typed]);

  useLayoutEffect(() => {
    const lines = track.current!;
    const reflow = () => measure(false);
    const observer =
      typeof ResizeObserver !== "undefined" ? new ResizeObserver(reflow) : null;
    observer?.observe(lines);
    observer?.observe(lines.parentElement!);
    window.addEventListener("resize", reflow);
    document.fonts?.addEventListener("loadingdone", reflow);
    return () => {
      observer?.disconnect();
      window.removeEventListener("resize", reflow);
      document.fonts?.removeEventListener("loadingdone", reflow);
    };
  }, [measure]);

  return (
    <div ref={track} className="type-battle-lines">
      {Array.from(text.matchAll(/\S+\s*|\s+/g), (match) => (
        <span className="type-battle-word" key={match.index}>
          {match[0].split("").map((character, index) => {
            const position = match.index + index;
            const current = position === typed;
            const atEnd = typed >= text.length && position === text.length - 1;
            return (
              <span
                className={`type-battle-character ${position < typed ? "is-correct" : ""} ${current ? `is-current ${wrong ? "is-wrong" : ""}` : ""}`}
                key={index}
              >
                {current && (
                  <span aria-hidden="true" className="type-battle-caret" />
                )}
                {character}
                {atEnd && (
                  <span
                    aria-hidden="true"
                    className="type-battle-caret is-trailing"
                  />
                )}
              </span>
            );
          })}
        </span>
      ))}
    </div>
  );
});
