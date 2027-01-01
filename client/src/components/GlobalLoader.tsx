import {
  createContext,
  lazy,
  Suspense,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import "./GlobalLoader.css";

const Lottie = lazy(() =>
  import("lottie-react").then((module) => ({ default: module.LottieLight })),
);

const LOADER_ASSET = "/LEAP_ASSETS/loader/leaploaderv1.json";
const SHOW_DELAY_MS = 180;
const noopBeginGlobalLoading = () => () => undefined;

const GlobalLoadingContext = createContext<(() => () => void) | null>(null);

export function GlobalLoadingProvider({ children }: { children: ReactNode }) {
  const activeOperations = useRef(new Set<symbol>());
  const [operationCount, setOperationCount] = useState(0);
  const [visible, setVisible] = useState(false);

  const beginGlobalLoading = useCallback(() => {
    const operation = Symbol("global-loading");
    activeOperations.current.add(operation);
    setOperationCount(activeOperations.current.size);

    let released = false;
    return () => {
      if (released) return;
      released = true;
      activeOperations.current.delete(operation);
      setOperationCount(activeOperations.current.size);
    };
  }, []);

  useEffect(() => {
    if (operationCount === 0) {
      setVisible(false);
      return;
    }

    const timeout = window.setTimeout(() => setVisible(true), SHOW_DELAY_MS);
    return () => window.clearTimeout(timeout);
  }, [operationCount]);

  return (
    <GlobalLoadingContext.Provider value={beginGlobalLoading}>
      {children}
      {visible && <GlobalLoader />}
    </GlobalLoadingContext.Provider>
  );
}

export function useGlobalLoading() {
  const beginGlobalLoading = useContext(GlobalLoadingContext);
  return beginGlobalLoading ?? noopBeginGlobalLoading;
}

export function GlobalLoader({ label = "Loading LEAP" }: { label?: string }) {
  const [animationFailed, setAnimationFailed] = useState(false);

  return (
    <main aria-busy="true" className="global-loader" role="status">
      {!animationFailed ? (
        <Suspense
          fallback={
            <div aria-hidden="true" className="global-loader-animation" />
          }
        >
          <Lottie
            aria-hidden="true"
            autoplay
            className="global-loader-animation"
            loop
            renderer="svg"
            src={LOADER_ASSET}
            subscriptions={{ error: () => setAnimationFailed(true) }}
          />
        </Suspense>
      ) : (
        <div aria-hidden="true" className="global-loader-animation" />
      )}
      <span className="global-loader-label">{label}</span>
    </main>
  );
}
