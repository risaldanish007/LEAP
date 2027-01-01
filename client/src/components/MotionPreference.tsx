import {
  createContext,
  useContext,
  useEffect,
  useLayoutEffect,
  useState,
  type ReactNode,
} from "react";

const key = "leap.reduceAnimations";
const query = "(prefers-reduced-motion: reduce)";
const MotionContext = createContext<{
  reduced: boolean;
  system: boolean;
  setReduced: (value: boolean) => void;
}>({
  reduced: false,
  system: false,
  setReduced: () => undefined,
});

function readPreference() {
  try {
    return localStorage.getItem(key) === "true";
  } catch {
    return false;
  }
}

export function MotionPreference({ children }: { children: ReactNode }) {
  const [local, setLocal] = useState(readPreference);
  const [system, setSystem] = useState(
    () => window.matchMedia?.(query).matches ?? false,
  );
  const reduced = system || local;

  useEffect(() => {
    const media = window.matchMedia?.(query);
    const update = () => setSystem(media?.matches ?? false);
    const sync = (event: StorageEvent) => {
      if (event.key === key || event.key === null) setLocal(readPreference());
    };
    media?.addEventListener("change", update);
    window.addEventListener("storage", sync);
    return () => {
      media?.removeEventListener("change", update);
      window.removeEventListener("storage", sync);
    };
  }, []);

  useLayoutEffect(() => {
    document.documentElement.toggleAttribute("data-reduce-motion", reduced);
    return () => document.documentElement.removeAttribute("data-reduce-motion");
  }, [reduced]);

  function setReduced(value: boolean) {
    setLocal(value);
    try {
      localStorage.setItem(key, String(value));
    } catch {
      // Storage can be disabled. Keep the choice for this visit.
    }
  }

  return (
    <MotionContext.Provider value={{ reduced, system, setReduced }}>
      {children}
    </MotionContext.Provider>
  );
}

export function useMotionPreference() {
  return useContext(MotionContext);
}
