// @vitest-environment jsdom
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from "@testing-library/react";
import { useRef } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { GlobalLoadingProvider, useGlobalLoading } from "./GlobalLoader.js";

vi.mock("lottie-react", () => ({
  LottieLight: ({ src }: { src: string }) => (
    <div data-src={src} data-testid="lottie-animation" />
  ),
}));

function LoadingActions() {
  const beginGlobalLoading = useGlobalLoading();
  const releases = useRef<Array<() => void>>([]);

  return (
    <>
      <button
        onClick={() => releases.current.push(beginGlobalLoading())}
        type="button"
      >
        Begin loading
      </button>
      <button onClick={() => releases.current.shift()?.()} type="button">
        Finish one
      </button>
      <button
        onClick={() => {
          while (releases.current.length > 0) releases.current.shift()?.();
        }}
        type="button"
      >
        Finish all
      </button>
    </>
  );
}

describe("GlobalLoadingProvider", () => {
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  it("shows the Lottie loader after the short threshold and waits for every operation", async () => {
    vi.useFakeTimers();
    render(
      <GlobalLoadingProvider>
        <LoadingActions />
      </GlobalLoadingProvider>,
    );

    fireEvent.click(screen.getByRole("button", { name: "Begin loading" }));
    fireEvent.click(screen.getByRole("button", { name: "Begin loading" }));
    act(() => vi.advanceTimersByTime(179));
    expect(screen.queryByRole("status")).toBeNull();
    act(() => vi.advanceTimersByTime(1));
    expect(screen.getByRole("status")).toBeTruthy();
    vi.useRealTimers();
    expect(
      (await screen.findByTestId("lottie-animation")).getAttribute("data-src"),
    ).toBe("/LEAP_ASSETS/loader/leaploaderv1.json");

    fireEvent.click(screen.getByRole("button", { name: "Finish one" }));
    expect(screen.getByRole("status")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Finish all" }));
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("does not flash for a short operation", () => {
    vi.useFakeTimers();
    render(
      <GlobalLoadingProvider>
        <LoadingActions />
      </GlobalLoadingProvider>,
    );

    fireEvent.click(screen.getByRole("button", { name: "Begin loading" }));
    fireEvent.click(screen.getByRole("button", { name: "Finish one" }));
    act(() => vi.advanceTimersByTime(200));
    expect(screen.queryByRole("status")).toBeNull();
  });
});
