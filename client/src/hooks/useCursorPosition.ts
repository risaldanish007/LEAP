import { useCallback, useEffect, useRef, useState } from "react";
import type { PointerEvent as ReactPointerEvent, RefObject } from "react";

interface UseCursorPositionReturn<T extends HTMLElement> {
  ref: RefObject<T | null>;
  isTouchRevealed: boolean;
  handlers: {
    onPointerEnter: (e: ReactPointerEvent<T>) => void;
    onPointerMove: (e: ReactPointerEvent<T>) => void;
    onPointerLeave: (e: ReactPointerEvent<T>) => void;
    onPointerDown: (e: ReactPointerEvent<T>) => void;
  };
}

/**
 * Tracks pointer coordinates relative to the target element and writes
 * `--cursor-x` and `--cursor-y` CSS custom properties directly to the DOM
 * to avoid React re-renders during pointer movement.
 */
export function useCursorPosition<
  T extends HTMLElement,
>(): UseCursorPositionReturn<T> {
  const ref = useRef<T | null>(null);
  const rafIdRef = useRef<number | null>(null);
  const [isTouchRevealed, setIsTouchRevealed] = useState(false);

  const updatePosition = useCallback((clientX: number, clientY: number) => {
    const el = ref.current;
    if (!el) return;

    const rect = el.getBoundingClientRect();
    const x = clientX - rect.left;
    const y = clientY - rect.top;

    el.style.setProperty("--cursor-x", `${x.toFixed(1)}px`);
    el.style.setProperty("--cursor-y", `${y.toFixed(1)}px`);
  }, []);

  const schedulePositionUpdate = useCallback(
    (clientX: number, clientY: number) => {
      if (rafIdRef.current !== null) {
        cancelAnimationFrame(rafIdRef.current);
      }
      rafIdRef.current = requestAnimationFrame(() => {
        updatePosition(clientX, clientY);
        rafIdRef.current = null;
      });
    },
    [updatePosition],
  );

  const onPointerEnter = useCallback(
    (e: ReactPointerEvent<T>) => {
      if (e.pointerType === "touch") return;
      // Set immediately on enter so the circle originates at the exact entry point
      updatePosition(e.clientX, e.clientY);
    },
    [updatePosition],
  );

  const onPointerMove = useCallback(
    (e: ReactPointerEvent<T>) => {
      if (e.pointerType === "touch") return;
      schedulePositionUpdate(e.clientX, e.clientY);
    },
    [schedulePositionUpdate],
  );

  const onPointerLeave = useCallback(
    (e: ReactPointerEvent<T>) => {
      if (e.pointerType === "touch") return;
      if (rafIdRef.current !== null) {
        cancelAnimationFrame(rafIdRef.current);
        rafIdRef.current = null;
      }
      // Update one last time at the exit edge so the circle collapses toward the exit point
      updatePosition(e.clientX, e.clientY);
    },
    [updatePosition],
  );

  const onPointerDown = useCallback(
    (e: ReactPointerEvent<T>) => {
      if (e.pointerType !== "touch") return;
      updatePosition(e.clientX, e.clientY);
      setIsTouchRevealed((prev) => !prev);
    },
    [updatePosition],
  );

  useEffect(() => {
    return () => {
      if (rafIdRef.current !== null) {
        cancelAnimationFrame(rafIdRef.current);
      }
    };
  }, []);

  return {
    ref,
    isTouchRevealed,
    handlers: {
      onPointerEnter,
      onPointerMove,
      onPointerLeave,
      onPointerDown,
    },
  };
}
